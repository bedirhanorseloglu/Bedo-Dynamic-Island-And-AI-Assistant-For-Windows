"""Hybrid Smart Approval safety classifier, approval gate, and abort controller."""

from __future__ import annotations

import re
import threading
import time
import uuid
from typing import Any, Callable

from operator_core.models import RiskAssessment, RiskLevel, StepAction, TargetRect

# Safe auto-execute read/nav/focus actions
_SAFE_PASSIVE_ACTIONS = frozenset({
    "observe_screen",
    "inspect_uia",
    "wait",
    "focus_window",
    "scroll",
    "read_file",
    "list_dir",
})

# Safe hotkeys allowlist (exact normalized key sets)
_SAFE_HOTKEYS: frozenset[frozenset[str]] = frozenset({
    frozenset({"ctrl", "c"}),
    frozenset({"ctrl", "f"}),
    frozenset({"ctrl", "l"}),
    frozenset({"ctrl", "t"}),
    frozenset({"ctrl", "a"}),
    frozenset({"alt", "tab"}),
    # Desktop & Window management
    frozenset({"win", "d"}),
    frozenset({"win", "m"}),
    frozenset({"win", "shift", "m"}),
    frozenset({"win", "e"}),
    frozenset({"win", "i"}),
    frozenset({"win", "s"}),
    frozenset({"win", "tab"}),
    frozenset({"win", "home"}),
    frozenset({"win", "up"}),
    frozenset({"win", "down"}),
    frozenset({"win", "left"}),
    frozenset({"win", "right"}),
    frozenset({"win", "shift", "left"}),
    frozenset({"win", "shift", "right"}),
    # Browser & App navigation
    frozenset({"ctrl", "tab"}),
    frozenset({"ctrl", "shift", "tab"}),
    frozenset({"ctrl", "shift", "t"}),
    frozenset({"ctrl", "n"}),
    frozenset({"ctrl", "shift", "n"}),
    frozenset({"alt", "left"}),
    frozenset({"alt", "right"}),
    frozenset({"alt", "up"}),
    frozenset({"ctrl", "0"}),
})

# Explicitly recognized dangerous hotkeys
_DANGEROUS_HOTKEYS: frozenset[frozenset[str]] = frozenset({
    frozenset({"win", "r"}),
    frozenset({"ctrl", "enter"}),
    frozenset({"alt", "f4"}),
    frozenset({"shift", "delete"}),
    frozenset({"ctrl", "shift", "delete"}),
    frozenset({"ctrl", "shift", "escape"}),
    frozenset({"win", "x"}),
    frozenset({"ctrl", "w"}),
    frozenset({"ctrl", "alt", "delete"}),
    frozenset({"win", "l"}),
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
    "win",
    "f5",
    "f11",
})

_CRITICAL_ACTION_MAP = {
    "delete_file": "delete_file",
    "modify_file": "modify_file",
    "write_file": "modify_file",
    "append_file": "modify_file",
    "create_folder": "modify_file",
    "move_file": "modify_file",
    "rename_file": "modify_file",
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
}

_SAFE_MS_SETTINGS_RE = re.compile(r"^ms-settings:[a-z0-9_-]*\Z", re.IGNORECASE)
_SHOW_DESKTOP_CLSID_RE = re.compile(
    r"^(?:explorer(?:\.exe)?\s+)?shell:::\{3080f90d-d7ad-11d9-bd98-0000947b002a\}\Z",
    re.IGNORECASE,
)

# Word-boundary patterns (Unicode-aware) so e.g. 'display' does not match 'pay'
_DELETE_RE = re.compile(
    r"(?<![a-zA-Z0-9_çğıöşüÇĞİÖŞÜ])(?:"
    r"delete|sil|remove|kaldır|kaldir|trash|recycle|çöp|cop|format|"
    r"biçimlendir|bicimlendir|uninstall|purge|wipe|erase|rm|del|remove-item"
    r")(?![a-zA-Z0-9_çğıöşüÇĞİÖŞÜ])",
    re.IGNORECASE,
)

_PAYMENT_RE = re.compile(
    r"(?<![a-zA-Z0-9_çğıöşüÇĞİÖŞÜ])(?:"
    r"pay|öde|ode|ödeme|odeme|satın al|satin al|buy|purchase|checkout|"
    r"confirm order|siparişi onayla|siparisi onayla|place order|complete payment"
    r")(?![a-zA-Z0-9_çğıöşüÇĞİÖŞÜ])",
    re.IGNORECASE,
)

_SEND_RE = re.compile(
    r"(?<![a-zA-Z0-9_çğıöşüÇĞİÖŞÜ])(?:"
    r"send|gönder|gonder|reply|yanıtla|yanitla|post|paylaş|paylas|"
    r"yayınla|yayinla|publish|submit|onayla"
    r")(?![a-zA-Z0-9_çğıöşüÇĞİÖŞÜ])",
    re.IGNORECASE,
)

_MODIFY_RE = re.compile(
    r"(?<![a-zA-Z0-9_çğıöşüÇĞİÖŞÜ])(?:"
    r"overwrite|üzerine yaz|uzerine yaz|rename|yeniden adlandır|yeniden adlandir|"
    r"move file|dosya taşı|dosya tasi|dosya sil|kaydet ve değiştir"
    r")(?![a-zA-Z0-9_çğıöşüÇĞİÖŞÜ])",
    re.IGNORECASE,
)

_COMMIT_CONTEXT_RE = re.compile(
    r"(?<![a-zA-Z0-9_çğıöşüÇĞİÖŞÜ])(?:"
    r"chat|compose|message|mesaj|mail|email|whatsapp|telegram|discord|slack|"
    r"checkout|payment|ödeme|odeme|order|sipariş|siparis|form|submit|"
    r"terminal|powershell|cmd|shell|bash|komut istemi|komut satiri|komut satırı|ucbirim|uçbirim|delete|sil"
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
    parts = [p.strip() for p in raw.replace("-", "+").split("+") if p.strip()]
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


def classify_action(action: StepAction, context_title: str = "") -> RiskAssessment:
    """Classify a planned step into SAFE (auto-execute) or CRITICAL (requires approval).

    Strictly fail-closed: unknown action types or ambiguous destructive labels
    always classify as RiskLevel.CRITICAL with requires_approval=True.
    """
    act = str(action.action_type or "").strip().lower()
    detail = _build_detail(action)

    # 1. Explicit critical actions
    if act in _CRITICAL_ACTION_MAP:
        canonical = _CRITICAL_ACTION_MAP[act]
        return RiskAssessment(
            risk_level=RiskLevel.CRITICAL,
            requires_approval=True,
            action_type=canonical,
            reason=f"Critical action '{act}' requires user approval.",
            summary=_build_summary(action, canonical),
            detail=detail,
        )

    # 2. Passive / read-only / scroll / focus
    if act in _SAFE_PASSIVE_ACTIONS:
        return RiskAssessment(
            risk_level=RiskLevel.SAFE,
            requires_approval=False,
            action_type=act,
            reason="Read-only or navigation step.",
            summary=_build_summary(action, act),
            detail=detail,
        )

    # 3. open_app: safe unless invoking a shell executable, arbitrary shell::: CLSID, or command flags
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

    # 4. open_url: only http://, https://, or safe ms-settings: URIs are auto-executed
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

    # 5. Pointer actions: click / double_click / right_click / move / drag
    if act in ("click", "double_click", "right_click", "move", "drag"):
        label_blob = _expand_identifier_tokens(
            " ".join(
                part
                for part in (
                    action.target_query,
                    action.target_automation_id,
                    action.summary,
                    action.detail,
                )
                if part
            )
        )
        if _DELETE_RE.search(label_blob):
            return RiskAssessment(
                risk_level=RiskLevel.CRITICAL,
                requires_approval=True,
                action_type="delete_file",
                reason="Target label indicates deletion/removal.",
                summary=_build_summary(action, "delete_file"),
                detail=detail,
            )
        if _PAYMENT_RE.search(label_blob):
            return RiskAssessment(
                risk_level=RiskLevel.CRITICAL,
                requires_approval=True,
                action_type="payment_submit",
                reason="Target label indicates payment/checkout confirmation.",
                summary=_build_summary(action, "payment_submit"),
                detail=detail,
            )
        if _SEND_RE.search(label_blob):
            return RiskAssessment(
                risk_level=RiskLevel.CRITICAL,
                requires_approval=True,
                action_type="send_message",
                reason="Target label indicates sending/submitting content.",
                summary=_build_summary(action, "send_message"),
                detail=detail,
            )
        if _MODIFY_RE.search(label_blob):
            return RiskAssessment(
                risk_level=RiskLevel.CRITICAL,
                requires_approval=True,
                action_type="modify_file",
                reason="Target label indicates file modification.",
                summary=_build_summary(action, "modify_file"),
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

    # 6. type_text: safe for search/address/text boxes unless shell command or destructive context
    if act == "type_text":
        context_blob = _expand_identifier_tokens(
            " ".join(
                part
                for part in (
                    action.target_query,
                    action.context_label,
                    context_title,
                    action.summary,
                )
                if part
            )
        )
        if _TERMINAL_CONTEXT_RE.search(context_blob):
            return RiskAssessment(
                risk_level=RiskLevel.CRITICAL,
                requires_approval=True,
                action_type="shell_command",
                reason="Typing into terminal/shell requires approval.",
                summary=_build_summary(action, "shell_command"),
                detail=detail,
            )
        if action.press_enter and (
            _COMMIT_CONTEXT_RE.search(context_blob)
            or _PAYMENT_RE.search(context_blob)
            or _SEND_RE.search(context_blob)
        ):
            gated_type = (
                "payment_submit"
                if _PAYMENT_RE.search(context_blob)
                else "send_message"
            )
            return RiskAssessment(
                risk_level=RiskLevel.CRITICAL,
                requires_approval=True,
                action_type=gated_type,
                reason="Typing with press_enter in commit/compose/checkout context requires approval.",
                summary=_build_summary(action, gated_type),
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

    # 7. press_key
    if act == "press_key":
        raw_key = str(action.keys or action.text or "").strip().lower()
        key = _KEY_ALIASES.get(raw_key, raw_key)
        if key in _SAFE_SINGLE_KEYS:
            return RiskAssessment(
                risk_level=RiskLevel.SAFE,
                requires_approval=False,
                action_type="press_key",
                reason=f"Safe navigation key '{key}'.",
                summary=_build_summary(action, "press_key"),
                detail=key,
            )
        if key == "enter":
            context_blob = _expand_identifier_tokens(
                " ".join(
                    part
                    for part in (
                        action.context_label,
                        context_title,
                        action.target_query,
                        action.summary,
                        action.detail,
                    )
                    if part
                )
            )
            if _COMMIT_CONTEXT_RE.search(context_blob) or _PAYMENT_RE.search(context_blob) or _SEND_RE.search(context_blob):
                return RiskAssessment(
                    risk_level=RiskLevel.CRITICAL,
                    requires_approval=True,
                    action_type="send_message" if _SEND_RE.search(context_blob) or "chat" in context_blob.lower() or "mail" in context_blob.lower() else "unknown_destructive",
                    reason="Enter key in commit/compose/checkout/terminal context requires approval.",
                    summary=_build_summary(action, "press_key"),
                    detail=detail,
                )
            return RiskAssessment(
                risk_level=RiskLevel.SAFE,
                requires_approval=False,
                action_type="press_key",
                reason="Enter key in non-commit navigation/search context.",
                summary=_build_summary(action, "press_key"),
                detail="enter",
            )
        if key == "delete":
            return RiskAssessment(
                risk_level=RiskLevel.CRITICAL,
                requires_approval=True,
                action_type="delete_file",
                reason="Delete key requires approval.",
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

    # 8. hotkey
    if act == "hotkey":
        key_set, normalized_str = normalize_hotkey(action.keys)
        if key_set and key_set in _SAFE_HOTKEYS:
            return RiskAssessment(
                risk_level=RiskLevel.SAFE,
                requires_approval=False,
                action_type="hotkey",
                reason=f"Allowlisted safe hotkey '{normalized_str}'.",
                summary=_build_summary(action, "hotkey"),
                detail=normalized_str,
            )
        reason = (
            f"Dangerous hotkey '{normalized_str}' requires approval."
            if key_set in _DANGEROUS_HOTKEYS
            else f"Unlisted hotkey '{normalized_str or action.keys}' requires approval (fail-closed)."
        )
        return RiskAssessment(
            risk_level=RiskLevel.CRITICAL,
            requires_approval=True,
            action_type="unknown_destructive",
            reason=reason,
            summary=_build_summary(action, "hotkey"),
            detail=normalized_str or detail,
        )

    # 9. Strict fail-closed default for any unrecognized action type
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
    """Blocking approval gate polling abort_event at <= 50ms intervals."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._pending: dict[str, dict[str, Any]] = {}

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
        """Block until approved, rejected, aborted, or timed out.

        Returns (approved, outcome_source, reason).
        """
        approval_id = str(uuid.uuid4())
        entry: dict[str, Any] = {
            "task_id": task_id,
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
            entry = self._pending.get(approval_id)
            if entry is None:
                return False
            if task_id and entry.get("task_id") and entry["task_id"] != task_id:
                return False
            entry["approved"] = bool(approved)
            entry["outcome_source"] = "approved" if approved else "rejected"
            entry["reason"] = str(reason or "")
            entry["event"].set()
            return True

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
