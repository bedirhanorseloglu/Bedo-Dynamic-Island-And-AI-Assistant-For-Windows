"""Critical-only Smart Approval safety classifier, single-ask approval gate, and abort controller."""

from __future__ import annotations

import collections
import os
import re
import threading
import time
import uuid
from typing import Any, Callable

from operator_core.file_ops import resolve_operator_file_path
from operator_core.models import RiskAssessment, RiskLevel, StepAction, TargetRect

# Passive / read-only / non-destructive actions that NEVER require approval
_SAFE_PASSIVE_ACTIONS = frozenset({
    "observe_screen",
    "inspect_uia",
    "wait",
    "focus_window",
    "scroll",
    "read_file",
    "list_dir",
    "find_file",
    "search_files",
    "open_file",
})

# Explicitly dangerous system/destructive hotkeys that ALWAYS require approval
_DANGEROUS_HOTKEYS: frozenset[frozenset[str]] = frozenset({
    frozenset({"win", "r"}),
    frozenset({"win", "x"}),
    frozenset({"ctrl", "enter"}),
    frozenset({"alt", "f4"}),
    frozenset({"shift", "delete"}),
    frozenset({"ctrl", "shift", "delete"}),
    frozenset({"ctrl", "alt", "delete"}),
    frozenset({"win", "l"}),
})

# Broad allowlist of safe everyday OS, browser, and editor hotkeys
_SAFE_HOTKEYS: frozenset[frozenset[str]] = frozenset({
    # Clipboard, editing & undo
    frozenset({"ctrl", "c"}),
    frozenset({"ctrl", "v"}),
    frozenset({"ctrl", "x"}),
    frozenset({"ctrl", "s"}),
    frozenset({"ctrl", "shift", "s"}),
    frozenset({"ctrl", "z"}),
    frozenset({"ctrl", "y"}),
    frozenset({"ctrl", "shift", "z"}),
    frozenset({"ctrl", "a"}),
    frozenset({"ctrl", "f"}),
    frozenset({"ctrl", "h"}),
    frozenset({"ctrl", "g"}),
    frozenset({"ctrl", "p"}),
    frozenset({"ctrl", "b"}),
    frozenset({"ctrl", "i"}),
    frozenset({"ctrl", "u"}),
    frozenset({"ctrl", "k"}),
    # Browser & tab navigation
    frozenset({"ctrl", "l"}),
    frozenset({"ctrl", "e"}),
    frozenset({"ctrl", "d"}),
    frozenset({"ctrl", "j"}),
    frozenset({"ctrl", "r"}),
    frozenset({"ctrl", "f5"}),
    frozenset({"ctrl", "t"}),
    frozenset({"ctrl", "shift", "t"}),
    frozenset({"ctrl", "w"}),
    frozenset({"ctrl", "f4"}),
    frozenset({"ctrl", "n"}),
    frozenset({"ctrl", "shift", "n"}),
    frozenset({"ctrl", "tab"}),
    frozenset({"ctrl", "shift", "tab"}),
    frozenset({"ctrl", "0"}),
    frozenset({"ctrl", "+"}),
    frozenset({"ctrl", "="}),
    frozenset({"ctrl", "-"}),
    *(frozenset({"ctrl", str(n)}) for n in range(1, 10)),
    frozenset({"alt", "tab"}),
    frozenset({"alt", "shift", "tab"}),
    frozenset({"alt", "left"}),
    frozenset({"alt", "right"}),
    frozenset({"alt", "up"}),
    frozenset({"alt", "d"}),
    frozenset({"alt", "enter"}),
    # Desktop & window management
    frozenset({"win", "d"}),
    frozenset({"win", "m"}),
    frozenset({"win", "shift", "m"}),
    frozenset({"win", "e"}),
    frozenset({"win", "i"}),
    frozenset({"win", "s"}),
    frozenset({"win", "v"}),
    frozenset({"win", "tab"}),
    frozenset({"win", "home"}),
    frozenset({"win", "up"}),
    frozenset({"win", "down"}),
    frozenset({"win", "left"}),
    frozenset({"win", "right"}),
    frozenset({"win", "shift", "left"}),
    frozenset({"win", "shift", "right"}),
    frozenset({"ctrl", "shift", "escape"}),
})

_SAFE_SINGLE_KEYS = frozenset({
    "tab",
    "escape",
    "up",
    "down",
    "left",
    "right",
    "home",
    "end",
    "pageup",
    "pagedown",
    "space",
    "backspace",
    "insert",
    "win",
    "apps",
    "capslock",
    "numlock",
    "scrolllock",
    "volumeup",
    "volumedown",
    "volumemute",
    "playpause",
    "nexttrack",
    "prevtrack",
    *(f"f{i}" for i in range(1, 13)),
})

# Unconditionally critical action types
_ALWAYS_CRITICAL_ACTION_MAP = {
    "delete_file": "delete_file",
    "overwrite_file": "modify_file",
    "send_message": "send_message",
    "send_email": "send_message",
    "post_message": "send_message",
    "submit_form": "send_message",
    "payment_submit": "payment_submit",
    "checkout": "payment_submit",
    "purchase": "payment_submit",
    "shell_command": "shell_command",
    "shell_run": "shell_command",
    "run_command": "shell_command",
    "unknown_destructive": "unknown_destructive",
}

_EXECUTABLE_OR_SCRIPT_EXTS = frozenset({
    ".exe",
    ".msi",
    ".bat",
    ".cmd",
    ".ps1",
    ".vbs",
    ".vbe",
    ".js",
    ".jse",
    ".wsf",
    ".wsh",
    ".reg",
    ".scr",
    ".com",
    ".pif",
    ".dll",
    ".sys",
    ".hta",
})

_PROTECTED_PATH_SEGMENTS = (
    "\\windows\\",
    "\\program files\\",
    "\\program files (x86)\\",
    "\\programdata\\",
    "\\system32\\",
    "\\syswow64\\",
    "\\start menu\\programs\\startup\\",
    "/etc/",
    "/usr/",
    "/bin/",
    "/sbin/",
)

_KEY_ALIASES = {
    "control": "ctrl",
    "lctrl": "ctrl",
    "rctrl": "ctrl",
    "lalt": "alt",
    "ralt": "alt",
    "lshift": "shift",
    "rshift": "shift",
    "windows": "win",
    "lwin": "win",
    "rwin": "win",
    "winleft": "win",
    "winright": "win",
    "super": "win",
    "meta": "win",
    "cmd": "win",
    "del": "delete",
    "esc": "escape",
    "return": "enter",
    "pgup": "pageup",
    "pgdn": "pagedown",
    "plus": "+",
    "minus": "-",
}

_SAFE_MS_SETTINGS_RE = re.compile(r"^ms-settings:[a-z0-9_-]*\Z", re.IGNORECASE)
_SHOW_DESKTOP_CLSID_RE = re.compile(
    r"^(?:explorer(?:\.exe)?\s+)?shell:::\{3080f90d-d7ad-11d9-bd98-0000947b002a\}\Z",
    re.IGNORECASE,
)

# Strict UI button patterns — applied ONLY to the target element label/automation_id (NEVER summary prose!)
_DELETE_BUTTON_RE = re.compile(
    r"(?<![a-zA-Z0-9_çğıöşüÇĞİÖŞÜ])(?:"
    r"delete|sil|dosyayı sil|dosyayi sil|klasörü sil|klasoru sil|kalıcı olarak sil|kalici olarak sil|"
    r"remove|kaldır|kaldir|move to trash|çöp kutusuna taşı|çöp kutusunu boşalt|empty recycle bin|"
    r"format|biçimlendir|bicimlendir|uninstall|purge|wipe|erase"
    r")(?![a-zA-Z0-9_çğıöşüÇĞİÖŞÜ])",
    re.IGNORECASE,
)

_PAYMENT_BUTTON_RE = re.compile(
    r"(?<![a-zA-Z0-9_çğıöşüÇĞİÖŞÜ])(?:"
    r"pay|pay now|öde|ode|şimdi öde|simdi ode|ödeme yap|odeme yap|"
    r"satın al|satin al|buy now|purchase|complete purchase|"
    r"confirm order|siparişi onayla|siparisi onayla|siparişi tamamla|place order|complete payment"
    r")(?![a-zA-Z0-9_çğıöşüÇĞİÖŞÜ])",
    re.IGNORECASE,
)

# Note: intentionally excludes generic 'submit', 'post', 'onayla', 'paylaş', 'reply' to prevent
# false-positive approvals on search buttons, cookie banners, blog posts, and reply composer triggers.
_SEND_BUTTON_RE = re.compile(
    r"(?<![a-zA-Z0-9_çğıöşüÇĞİÖŞÜ])(?:"
    r"send|send message|send mail|send email|gönder|gonder|mesajı gönder|mesaji gonder|"
    r"e-posta gönder|mail gönder|yayınla|yayinla|publish"
    r")(?![a-zA-Z0-9_çğıöşüÇĞİÖŞÜ])",
    re.IGNORECASE,
)

_SEARCH_OR_NAV_INPUT_RE = re.compile(
    r"(?<![a-zA-Z0-9_çğıöşüÇĞİÖŞÜ])(?:"
    r"search|ara|arama|find|bul|filter|filtre|url|address|adres|navigate|gezin|"
    r"kişi ara|kisi ara|sohbet ara|search or start|search mail|search messages"
    r")(?![a-zA-Z0-9_çğıöşüÇĞİÖŞÜ])",
    re.IGNORECASE,
)

_TEXT_EDIT_CONTROL_RE = re.compile(
    r"(?<![a-zA-Z0-9_])(?:edit|document|text|input|textarea|combobox|searchbox)(?![a-zA-Z0-9_])",
    re.IGNORECASE,
)

_COMPOSE_OR_CHECKOUT_CONTEXT_RE = re.compile(
    r"(?<![a-zA-Z0-9_çğıöşüÇĞİÖŞÜ])(?:"
    r"chat|compose|message|mesaj|mail|email|whatsapp|telegram|discord|slack|"
    r"checkout|payment|ödeme|odeme|place order|siparişi onayla|siparisi onayla"
    r")(?![a-zA-Z0-9_çğıöşüÇĞİÖŞÜ])",
    re.IGNORECASE,
)

_TERMINAL_CONTEXT_RE = re.compile(
    r"(?<![a-zA-Z0-9_çğıöşüÇĞİÖŞÜ])(?:"
    r"terminal|powershell|cmd|command prompt|bash|shell|pwsh|wsl|"
    r"komut istemi|komut satiri|komut satırı|ucbirim|uçbirim"
    r")(?![a-zA-Z0-9_çğıöşüÇĞİÖŞÜ])",
    re.IGNORECASE,
)

_SHELL_EXECUTABLE_NAMES = frozenset({
    "cmd",
    "cmd.exe",
    "powershell",
    "powershell.exe",
    "pwsh",
    "pwsh.exe",
    "wt",
    "wt.exe",
    "bash",
    "bash.exe",
    "wsl",
    "wsl.exe",
    "conhost",
    "conhost.exe",
    "komut istemi",
})

_DANGEROUS_SHELL_RE = re.compile(
    r"(?:^|\s)(?:cmd(?:\.exe)?|powershell(?:\.exe)?|pwsh(?:\.exe)?|bash|wsl)\s+(?:/c|/k|-c|-command|-enc|-encodedcommand)",
    re.IGNORECASE,
)


def _expand_identifier_tokens(text: str) -> str:
    """Include both raw text and camelCase/snake_case-split tokens for keyword matching."""
    raw = str(text or "")
    if not raw:
        return ""
    split = re.sub(r"([a-z0-9çğıöşü])([A-ZÇĞİÖŞÜ])", r"\1 \2", raw).replace("_", " ").replace("-", " ")
    return f"{raw} {split}"


def normalize_hotkey(keys: str) -> tuple[frozenset[str], str]:
    raw = str(keys or "").strip().lower()
    if not raw:
        return frozenset(), ""
    # Preserve 'ctrl++' and 'ctrl+-' while splitting modifier combinations
    cleaned = raw.replace("++", "+plus").replace("--", "-minus")
    parts = [p.strip() for p in cleaned.replace("-", "+").split("+") if p.strip()]
    if raw.endswith("+-") and "-" not in parts:
        parts.append("-")
    normalized: list[str] = []
    for p in parts:
        canonical = _KEY_ALIASES.get(p, p)
        if canonical not in normalized:
            normalized.append(canonical)
    return frozenset(normalized), "+".join(normalized)


def _build_detail(action: StepAction) -> str:
    for candidate in (
        action.detail,
        action.command,
        action.path,
        action.url,
        action.recipient,
        action.keys,
        action.target_query,
        action.app,
        action.text,
    ):
        clean = str(candidate or "").strip()
        if clean:
            return clean[:240]
    return action.action_type


def _build_summary(action: StepAction, fallback_action_type: str) -> str:
    for candidate in (action.summary, action.label_tr, action.label_en, action.target_query):
        clean = str(candidate or "").strip()
        if clean:
            return clean[:160]
    return fallback_action_type


def _is_protected_or_executable_path(raw_path: str) -> tuple[bool, str]:
    cleaned = str(raw_path or "").strip()
    if not cleaned:
        return False, ""
    resolved = resolve_operator_file_path(cleaned) or cleaned
    norm = resolved.replace("/", "\\").lower()
    norm_slash = resolved.replace("\\", "/").lower()
    for seg in _PROTECTED_PATH_SEGMENTS:
        if seg in norm or seg in norm_slash:
            return True, f"Protected system path '{resolved}' requires approval."
    _, ext = os.path.splitext(norm)
    if ext in _EXECUTABLE_OR_SCRIPT_EXTS:
        return True, f"Executable/script file '{ext}' requires approval."
    return False, ""


def _classify_contextual_file_action(act: str, action: StepAction, detail: str) -> RiskAssessment:
    """Classify non-delete file operations: critical ONLY when overwriting existing data or touching protected/executable paths."""
    raw_src = str(action.path or "").strip()
    raw_dst = str(action.detail or "").strip() if act in ("move_file", "rename_file", "copy_file") else ""

    for candidate_path in (raw_src, raw_dst):
        if not candidate_path:
            continue
        is_prot, prot_reason = _is_protected_or_executable_path(candidate_path)
        if is_prot:
            return RiskAssessment(
                risk_level=RiskLevel.CRITICAL,
                requires_approval=True,
                action_type="modify_file",
                reason=prot_reason,
                summary=_build_summary(action, "modify_file"),
                detail=detail,
            )

    if act == "create_folder":
        return RiskAssessment(
            risk_level=RiskLevel.SAFE,
            requires_approval=False,
            action_type="create_folder",
            reason="Creating folder in user workspace.",
            summary=_build_summary(action, "create_folder"),
            detail=detail,
        )

    if act == "append_file":
        return RiskAssessment(
            risk_level=RiskLevel.SAFE,
            requires_approval=False,
            action_type="append_file",
            reason="Appending content to non-executable user file.",
            summary=_build_summary(action, "append_file"),
            detail=detail,
        )

    if act in ("write_file", "modify_file"):
        resolved_target = resolve_operator_file_path(raw_src) if raw_src else ""
        # Overwriting an existing non-empty file asks once; creating a brand-new user file is safe!
        if act == "modify_file" or (
            resolved_target and os.path.isfile(resolved_target) and os.path.getsize(resolved_target) > 0
        ):
            return RiskAssessment(
                risk_level=RiskLevel.CRITICAL,
                requires_approval=True,
                action_type="modify_file",
                reason="Modifying or overwriting existing file requires approval.",
                summary=_build_summary(action, "modify_file"),
                detail=detail,
            )
        return RiskAssessment(
            risk_level=RiskLevel.SAFE,
            requires_approval=False,
            action_type=act,
            reason="Creating new non-executable user file.",
            summary=_build_summary(action, act),
            detail=detail,
        )

    if act in ("copy_file", "move_file", "rename_file"):
        resolved_src = resolve_operator_file_path(raw_src, must_exist=True) if raw_src else ""
        base_dir = os.path.dirname(resolved_src) if resolved_src else None
        resolved_dst = resolve_operator_file_path(raw_dst, base_dir=base_dir) if raw_dst else ""
        if resolved_dst and os.path.isdir(resolved_dst) and resolved_src:
            resolved_dst = os.path.join(resolved_dst, os.path.basename(resolved_src))
        # Clobbering an existing destination file is destructive -> critical; otherwise safe
        if resolved_dst and os.path.isfile(resolved_dst):
            return RiskAssessment(
                risk_level=RiskLevel.CRITICAL,
                requires_approval=True,
                action_type="modify_file",
                reason="Destination file already exists and would be overwritten.",
                summary=_build_summary(action, "modify_file"),
                detail=detail,
            )
        return RiskAssessment(
            risk_level=RiskLevel.SAFE,
            requires_approval=False,
            action_type=act,
            reason=f"Non-destructive user file operation '{act}'.",
            summary=_build_summary(action, act),
            detail=detail,
        )

    return RiskAssessment(
        risk_level=RiskLevel.CRITICAL,
        requires_approval=True,
        action_type="modify_file",
        reason=f"File action '{act}' requires approval.",
        summary=_build_summary(action, "modify_file"),
        detail=detail,
    )


def classify_action(action: StepAction, context_title: str = "") -> RiskAssessment:
    """Classify a planned step into SAFE (auto-execute) or CRITICAL (requires approval).

    Only genuinely critical actions (deletion, overwriting existing/system files,
    shell/terminal commands, financial checkout confirmation, or dispatching external
    messages/emails) require user approval.
    """
    act = str(action.action_type or "").strip().lower()
    detail = _build_detail(action)

    # 1. Unconditionally critical actions
    if act in _ALWAYS_CRITICAL_ACTION_MAP:
        canonical = _ALWAYS_CRITICAL_ACTION_MAP[act]
        return RiskAssessment(
            risk_level=RiskLevel.CRITICAL,
            requires_approval=True,
            action_type=canonical,
            reason=f"Critical action '{act}' requires user approval.",
            summary=_build_summary(action, canonical),
            detail=detail,
        )

    # 2. Contextual file operations (safe for new files/folders/copies, critical on overwrite/protected/executable)
    if act in ("create_folder", "append_file", "write_file", "modify_file", "copy_file", "move_file", "rename_file"):
        return _classify_contextual_file_action(act, action, detail)

    # 3. Passive / read-only / local file search / scroll / focus
    if act in _SAFE_PASSIVE_ACTIONS:
        return RiskAssessment(
            risk_level=RiskLevel.SAFE,
            requires_approval=False,
            action_type=act,
            reason="Read-only or navigation step.",
            summary=_build_summary(action, act),
            detail=detail,
        )

    # 4. open_app: safe unless invoking a shell executable, arbitrary shell::: CLSID, or command flags
    if act == "open_app":
        app_raw = str(action.app or action.target_query or "").strip()
        app_base = app_raw.replace("\\", "/").split("/")[-1].strip().lower().strip("\"'")
        combined_cmd = f"{action.app} {action.command}".strip()
        if (
            action.command
            or app_base in _SHELL_EXECUTABLE_NAMES
            or app_raw.lower() in _SHELL_EXECUTABLE_NAMES
            or _DANGEROUS_SHELL_RE.search(combined_cmd)
            or ("shell:::" in app_raw.lower() and not _SHOW_DESKTOP_CLSID_RE.match(app_raw))
        ):
            return RiskAssessment(
                risk_level=RiskLevel.CRITICAL,
                requires_approval=True,
                action_type="shell_command",
                reason="Shell invocation via open_app requires approval.",
                summary=_build_summary(action, "shell_command"),
                detail=combined_cmd[:240] or detail,
            )
        return RiskAssessment(
            risk_level=RiskLevel.SAFE,
            requires_approval=False,
            action_type="open_app",
            reason="Launching application.",
            summary=_build_summary(action, "open_app"),
            detail=detail,
        )

    # 5. open_url: http://, https://, or safe ms-settings: URIs auto-execute
    if act == "open_url":
        raw_url = str(action.url or "").strip()
        lower_url = raw_url.lower()
        if lower_url.startswith("http://") or lower_url.startswith("https://") or _SAFE_MS_SETTINGS_RE.match(raw_url):
            return RiskAssessment(
                risk_level=RiskLevel.SAFE,
                requires_approval=False,
                action_type="open_url",
                reason="Navigating to safe HTTP/HTTPS or Windows Settings URI.",
                summary=_build_summary(action, "open_url"),
                detail=detail,
            )
        return RiskAssessment(
            risk_level=RiskLevel.CRITICAL,
            requires_approval=True,
            action_type="unknown_destructive",
            reason="Non-HTTP(S) or empty URL requires approval.",
            summary=_build_summary(action, "open_url"),
            detail=detail,
        )

    # 6. Pointer movements & context-menu opens never destroy or submit anything
    if act in ("move", "right_click"):
        return RiskAssessment(
            risk_level=RiskLevel.SAFE,
            requires_approval=False,
            action_type=act,
            reason="Non-destructive pointer movement or context menu inspection.",
            summary=_build_summary(action, act),
            detail=detail,
        )

    if act == "drag":
        drag_target = _expand_identifier_tokens(f"{action.target_query} {action.detail}")
        if re.search(r"\b(?:recycle bin|çöp kutusu|cop kutusu|trash)\b", drag_target, re.IGNORECASE):
            return RiskAssessment(
                risk_level=RiskLevel.CRITICAL,
                requires_approval=True,
                action_type="delete_file",
                reason="Dragging item to Recycle Bin/Trash.",
                summary=_build_summary(action, "delete_file"),
                detail=detail,
            )
        return RiskAssessment(
            risk_level=RiskLevel.SAFE,
            requires_approval=False,
            action_type="drag",
            reason="Non-destructive UI drag.",
            summary=_build_summary(action, "drag"),
            detail=detail,
        )

    # 7. Activation clicks (click / double_click): inspect ONLY the clicked control's own label/automation_id!
    if act in ("click", "double_click"):
        element_blob = _expand_identifier_tokens(
            " ".join(
                part
                for part in (
                    action.target_query,
                    action.target_automation_id,
                )
                if part
            )
        )
        if element_blob and not _SEARCH_OR_NAV_INPUT_RE.search(element_blob):
            if _DELETE_BUTTON_RE.search(element_blob):
                return RiskAssessment(
                    risk_level=RiskLevel.CRITICAL,
                    requires_approval=True,
                    action_type="delete_file",
                    reason="Target button indicates deletion/removal.",
                    summary=_build_summary(action, "delete_file"),
                    detail=detail,
                )
            if _PAYMENT_BUTTON_RE.search(element_blob):
                return RiskAssessment(
                    risk_level=RiskLevel.CRITICAL,
                    requires_approval=True,
                    action_type="payment_submit",
                    reason="Target button indicates payment/order confirmation.",
                    summary=_build_summary(action, "payment_submit"),
                    detail=detail,
                )
            if _SEND_BUTTON_RE.search(element_blob):
                return RiskAssessment(
                    risk_level=RiskLevel.CRITICAL,
                    requires_approval=True,
                    action_type="send_message",
                    reason="Target button indicates sending/publishing external content.",
                    summary=_build_summary(action, "send_message"),
                    detail=detail,
                )
        return RiskAssessment(
            risk_level=RiskLevel.SAFE,
            requires_approval=False,
            action_type=act,
            reason="Non-destructive UI interaction.",
            summary=_build_summary(action, act),
            detail=detail,
        )

    # 8. type_text: always safe without press_enter (except terminal); with press_enter, safe in search/URL fields
    if act == "type_text":
        terminal_blob = _expand_identifier_tokens(
            " ".join(part for part in (action.context_label, context_title, action.target_window) if part)
        )
        if _TERMINAL_CONTEXT_RE.search(terminal_blob):
            return RiskAssessment(
                risk_level=RiskLevel.CRITICAL,
                requires_approval=True,
                action_type="shell_command",
                reason="Typing into terminal/shell requires approval.",
                summary=_build_summary(action, "shell_command"),
                detail=detail,
            )

        target_field_blob = _expand_identifier_tokens(
            " ".join(part for part in (action.target_query, action.target_automation_id, action.context_label) if part)
        )
        if action.press_enter and not _SEARCH_OR_NAV_INPUT_RE.search(target_field_blob):
            context_blob = _expand_identifier_tokens(
                " ".join(part for part in (action.target_query, action.context_label, context_title) if part)
            )
            if _PAYMENT_BUTTON_RE.search(context_blob):
                return RiskAssessment(
                    risk_level=RiskLevel.CRITICAL,
                    requires_approval=True,
                    action_type="payment_submit",
                    reason="Submitting payment/checkout field requires approval.",
                    summary=_build_summary(action, "payment_submit"),
                    detail=detail,
                )
            if _COMPOSE_OR_CHECKOUT_CONTEXT_RE.search(context_blob) or _SEND_BUTTON_RE.search(target_field_blob):
                return RiskAssessment(
                    risk_level=RiskLevel.CRITICAL,
                    requires_approval=True,
                    action_type="send_message",
                    reason="Typing with press_enter in message/email/checkout context requires approval.",
                    summary=_build_summary(action, "send_message"),
                    detail=detail,
                )

        return RiskAssessment(
            risk_level=RiskLevel.SAFE,
            requires_approval=False,
            action_type="type_text",
            reason="Typing text into non-shell UI field.",
            summary=_build_summary(action, "type_text"),
            detail=detail,
        )

    # 9. press_key
    if act == "press_key":
        raw_key = str(action.keys or action.text or "").strip().lower()
        key = _KEY_ALIASES.get(raw_key, raw_key)
        if key in _SAFE_SINGLE_KEYS or (len(key) == 1 and key.isalnum()):
            return RiskAssessment(
                risk_level=RiskLevel.SAFE,
                requires_approval=False,
                action_type="press_key",
                reason=f"Safe single key '{key}'.",
                summary=_build_summary(action, "press_key"),
                detail=key,
            )
        if key == "enter":
            target_field_blob = _expand_identifier_tokens(
                " ".join(part for part in (action.target_query, action.target_automation_id, action.context_label) if part)
            )
            terminal_blob = _expand_identifier_tokens(
                " ".join(part for part in (action.context_label, context_title, action.target_window) if part)
            )
            if _TERMINAL_CONTEXT_RE.search(terminal_blob):
                return RiskAssessment(
                    risk_level=RiskLevel.CRITICAL,
                    requires_approval=True,
                    action_type="shell_command",
                    reason="Enter key in terminal/shell context requires approval.",
                    summary=_build_summary(action, "shell_command"),
                    detail=detail,
                )
            if not _SEARCH_OR_NAV_INPUT_RE.search(target_field_blob):
                context_blob = _expand_identifier_tokens(
                    " ".join(part for part in (action.context_label, context_title, action.target_query) if part)
                )
                if _PAYMENT_BUTTON_RE.search(context_blob):
                    return RiskAssessment(
                        risk_level=RiskLevel.CRITICAL,
                        requires_approval=True,
                        action_type="payment_submit",
                        reason="Enter key in payment confirmation context requires approval.",
                        summary=_build_summary(action, "payment_submit"),
                        detail=detail,
                    )
                if _COMPOSE_OR_CHECKOUT_CONTEXT_RE.search(context_blob) or _SEND_BUTTON_RE.search(context_blob):
                    return RiskAssessment(
                        risk_level=RiskLevel.CRITICAL,
                        requires_approval=True,
                        action_type="send_message",
                        reason="Enter key in message/email/checkout context requires approval.",
                        summary=_build_summary(action, "send_message"),
                        detail=detail,
                    )
            return RiskAssessment(
                risk_level=RiskLevel.SAFE,
                requires_approval=False,
                action_type="press_key",
                reason="Enter key in navigation/search context.",
                summary=_build_summary(action, "press_key"),
                detail="enter",
            )
        if key == "delete":
            edit_hint = f"{action.target_control_type} {action.target_query} {action.context_label}"
            if _TEXT_EDIT_CONTROL_RE.search(edit_hint):
                return RiskAssessment(
                    risk_level=RiskLevel.SAFE,
                    requires_approval=False,
                    action_type="press_key",
                    reason="Delete key inside text-edit control.",
                    summary=_build_summary(action, "press_key"),
                    detail="delete",
                )
            return RiskAssessment(
                risk_level=RiskLevel.CRITICAL,
                requires_approval=True,
                action_type="delete_file",
                reason="Delete key outside text field requires approval.",
                summary=_build_summary(action, "delete_file"),
                detail=detail,
            )
        return RiskAssessment(
            risk_level=RiskLevel.CRITICAL,
            requires_approval=True,
            action_type="unknown_destructive",
            reason=f"Unlisted key '{key}' requires approval (fail-closed).",
            summary=_build_summary(action, "press_key"),
            detail=detail,
        )

    # 10. hotkey
    if act == "hotkey":
        key_set, normalized_str = normalize_hotkey(action.keys)
        if key_set in _DANGEROUS_HOTKEYS:
            return RiskAssessment(
                risk_level=RiskLevel.CRITICAL,
                requires_approval=True,
                action_type="unknown_destructive",
                reason=f"Dangerous hotkey '{normalized_str}' requires approval.",
                summary=_build_summary(action, "hotkey"),
                detail=normalized_str or detail,
            )
        if key_set and key_set in _SAFE_HOTKEYS:
            return RiskAssessment(
                risk_level=RiskLevel.SAFE,
                requires_approval=False,
                action_type="hotkey",
                reason=f"Allowlisted safe hotkey '{normalized_str}'.",
                summary=_build_summary(action, "hotkey"),
                detail=normalized_str,
            )
        return RiskAssessment(
            risk_level=RiskLevel.CRITICAL,
            requires_approval=True,
            action_type="unknown_destructive",
            reason=f"Unlisted hotkey '{normalized_str or action.keys}' requires approval (fail-closed).",
            summary=_build_summary(action, "hotkey"),
            detail=normalized_str or detail,
        )

    # 11. Strict fail-closed default for any unrecognized action type
    return RiskAssessment(
        risk_level=RiskLevel.CRITICAL,
        requires_approval=True,
        action_type="unknown_destructive",
        reason=f"Unrecognized action type '{action.action_type}' (fail-closed).",
        summary=_build_summary(action, "unknown_destructive"),
        detail=detail,
    )


class AbortController:
    """Thread-safe abort controller triggered ONLY by Esc or Stop button/app quit."""

    def __init__(self) -> None:
        self._event = threading.Event()
        self._lock = threading.Lock()
        self._source: str = ""
        self._reason: str = ""

    @property
    def event(self) -> threading.Event:
        return self._event

    @property
    def source(self) -> str:
        with self._lock:
            return self._source

    @property
    def reason(self) -> str:
        with self._lock:
            return self._reason

    def reset(self) -> None:
        with self._lock:
            self._source = ""
            self._reason = ""
            self._event.clear()

    def abort(self, source: str = "stop_button", reason: str = "") -> None:
        with self._lock:
            if not self._source:
                self._source = str(source or "stop_button").strip() or "stop_button"
            if reason and not self._reason:
                self._reason = str(reason).strip()
            self._event.set()

    def is_aborted(self) -> bool:
        return self._event.is_set()

    def wait(self, timeout: float) -> bool:
        return self._event.wait(max(0.0, float(timeout)))


class ApprovalGate:
    """Blocking approval gate with task-scoped single-ask memory so approved intents never nag twice."""

    _MAX_GRANTED_TASK_HISTORY = 64

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._pending: dict[str, dict[str, Any]] = {}
        self._granted_by_task: collections.OrderedDict[str, set[str]] = collections.OrderedDict()

    @staticmethod
    def _scope_keys_for(assessment: RiskAssessment) -> set[str]:
        cat = str(assessment.action_type or "unknown_destructive").strip().lower()
        detail = str(assessment.detail or "").strip().lower()
        keys = {f"detail:{cat}:{detail}"}
        # Granting a specific critical category within the same short user task prevents
        # multi-step cascades (e.g. click 'Sil' -> click 'Evet' confirmation dialog, or
        # type terminal command -> press Enter, or click compose -> click Send).
        if cat in ("delete_file", "send_message", "payment_submit", "modify_file", "shell_command"):
            keys.add(f"category:{cat}")
        return keys

    def is_preapproved(self, task_id: str, assessment: RiskAssessment) -> bool:
        if not task_id:
            return False
        wanted = self._scope_keys_for(assessment)
        with self._lock:
            granted = self._granted_by_task.get(task_id)
            if not granted:
                return False
            return bool(granted & wanted)

    def _record_grant_locked(self, task_id: str, assessment: RiskAssessment) -> None:
        if not task_id:
            return
        bucket = self._granted_by_task.get(task_id)
        if bucket is None:
            bucket = set()
            self._granted_by_task[task_id] = bucket
        else:
            self._granted_by_task.move_to_end(task_id)
        bucket.update(self._scope_keys_for(assessment))
        while len(self._granted_by_task) > self._MAX_GRANTED_TASK_HISTORY:
            self._granted_by_task.popitem(last=False)

    def has_pending(self, task_id: str = "") -> bool:
        with self._lock:
            if not task_id:
                return bool(self._pending)
            return any(entry.get("task_id") == task_id for entry in self._pending.values())

    def request_approval(
        self,
        task_id: str,
        assessment: RiskAssessment,
        target_rect: TargetRect | None,
        emit_fn: Callable[[dict[str, Any]], None],
        abort_controller: AbortController,
        timeout_sec: float = 120.0,
        poll_interval_sec: float = 0.05,
    ) -> tuple[bool, str, str]:
        """Block until approved, rejected, aborted, or timed out (auto-passes if already approved in this task)."""
        if self.is_preapproved(task_id, assessment):
            return True, "preapproved", "Already approved in current task"

        approval_id = str(uuid.uuid4())
        entry: dict[str, Any] = {
            "task_id": task_id,
            "assessment": assessment,
            "event": threading.Event(),
            "approved": None,
            "outcome_source": "",
            "reason": "",
        }
        with self._lock:
            self._pending[approval_id] = entry

        try:
            emit_fn(
                {
                    "type": "approval_request",
                    "task_id": task_id,
                    "approval_id": approval_id,
                    "action_type": assessment.action_type,
                    "risk_level": "critical",
                    "summary": assessment.summary,
                    "detail": assessment.detail,
                    "target_rect": target_rect.to_dict() if target_rect else None,
                }
            )

            deadline = time.monotonic() + max(0.1, float(timeout_sec))
            step_wait = min(0.05, max(0.005, float(poll_interval_sec)))
            evt: threading.Event = entry["event"]

            while True:
                if abort_controller.is_aborted():
                    return (
                        False,
                        abort_controller.source or "stop_button",
                        abort_controller.reason or "Aborted while awaiting approval",
                    )
                if evt.wait(timeout=step_wait):
                    with self._lock:
                        approved = bool(entry.get("approved"))
                        outcome_src = str(entry.get("outcome_source") or "")
                        reason = str(entry.get("reason") or "")
                        if approved:
                            self._record_grant_locked(task_id, assessment)
                    if approved:
                        return True, "approved", reason
                    return False, (outcome_src or "rejected"), reason or "User rejected action"
                if time.monotonic() >= deadline:
                    return False, "rejected", "Approval request timed out"
        finally:
            with self._lock:
                self._pending.pop(approval_id, None)

    def resolve(
        self,
        task_id: str,
        approval_id: str,
        approved: bool,
        reason: str = "",
    ) -> bool:
        with self._lock:
            entry = self._pending.get(approval_id) if approval_id else None
            if entry is None and not approval_id and task_id:
                for cand in self._pending.values():
                    if cand.get("task_id") == task_id:
                        entry = cand
                        break
            if entry is None:
                return False
            if task_id and entry.get("task_id") and entry["task_id"] != task_id:
                return False
            entry["approved"] = bool(approved)
            entry["outcome_source"] = "approved" if approved else "rejected"
            entry["reason"] = str(reason or "")
            if approved and entry.get("task_id") and isinstance(entry.get("assessment"), RiskAssessment):
                self._record_grant_locked(str(entry["task_id"]), entry["assessment"])
            entry["event"].set()
            return True

    def resolve_for_task(self, task_id: str, approved: bool, reason: str = "") -> bool:
        return self.resolve(task_id=task_id, approval_id="", approved=approved, reason=reason)

    def clear_task(self, task_id: str) -> None:
        if not task_id:
            return
        with self._lock:
            self._granted_by_task.pop(task_id, None)

    def cancel_for_steer(self, task_id: str = "", reason: str = "User steered task") -> int:
        cancelled = 0
        with self._lock:
            for entry in self._pending.values():
                if task_id and entry.get("task_id") and entry["task_id"] != task_id:
                    continue
                entry["approved"] = False
                entry["outcome_source"] = "steered"
                entry["reason"] = str(reason or "User steered task")
                entry["event"].set()
                cancelled += 1
        return cancelled

    def clear(self) -> None:
        with self._lock:
            for entry in self._pending.values():
                entry["approved"] = False
                entry["reason"] = "Cleared"
                entry["event"].set()
            self._pending.clear()
            self._granted_by_task.clear()
