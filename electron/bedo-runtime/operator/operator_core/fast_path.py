"""Modular zero-LLM local fast-path for unambiguous safe single-step OS requests."""

from __future__ import annotations

import re

from operator_core.models import StepAction, StepPlan

_POLITE_WORDS = frozenset({"lutfen", "please"})

_COMPOUND_OR_EXTRA_TOKENS = frozenset({
    "ve",
    "veya",
    "and",
    "or",
    "sonra",
    "then",
    "ardindan",
    "yaz",
    "ara",
    "tikla",
    "click",
    "type",
})

_SHOW_DESKTOP_PHRASES = frozenset({
    "masaustunu ac",
    "masaustunu goster",
    "masaustune don",
    "show desktop",
    "desktop",
})

_SETTINGS_PHRASES = frozenset({
    "ayarlari ac",
    "windows ayarlarini ac",
    "sistem ayarlarini ac",
    "open settings",
    "open windows settings",
})

_EXPLORER_PHRASES = frozenset({
    "dosya gezginini ac",
    "dosya yoneticisini ac",
    "open file explorer",
    "open explorer",
})

_CALCULATOR_PHRASES = frozenset({
    "hesap makinesini ac",
    "open calculator",
})

_NOTEPAD_PHRASES = frozenset({
    "not defterini ac",
    "open notepad",
})


# Exact bilingual aliases only. Never interpolate user text into a launch target.
_SHORTCUTS = (
    ("gorev yoneticisini ac", "open task manager", "taskmgr.exe", "Görev Yöneticisi", "Task Manager"),
    ("painti ac", "open paint", "mspaint.exe", "Paint", "Paint"),
    ("ekran ayarlarini ac", "open display settings", "ms-settings:display", "Ekran ayarları", "Display settings"),
    ("ses ayarlarini ac", "open sound settings", "ms-settings:sound", "Ses ayarları", "Sound settings"),
    ("bluetooth ayarlarini ac", "open bluetooth settings", "ms-settings:bluetooth", "Bluetooth ayarları", "Bluetooth settings"),
    ("wifi ayarlarini ac", "open wifi settings", "ms-settings:network-wifi", "Wi-Fi ayarları", "Wi-Fi settings"),
    ("bildirim ayarlarini ac", "open notification settings", "ms-settings:notifications", "Bildirim ayarları", "Notification settings"),
)


def _normalize_goal(goal: str) -> str:
    raw = str(goal or "").strip()
    if not raw:
        return ""
    if any(bad in raw.lower() for bad in (",", ";", "?", "\n", "\r", "http")):
        return ""

    # Turkish-safe case folding + accent folding
    s = raw.replace("İ", "i").replace("I", "ı").replace("\u0307", "").lower()
    replacements = {
        "ç": "c",
        "ğ": "g",
        "ı": "i",
        "ö": "o",
        "ş": "s",
        "ü": "u",
    }
    for src, dst in replacements.items():
        s = s.replace(src, dst)

    s = re.sub(r"^[.,!?:;\s]+|[.,!?:;\s]+$", "", s)
    tokens = [tok for tok in s.split() if tok]
    while tokens and tokens[0] in _POLITE_WORDS:
        tokens.pop(0)
    while tokens and tokens[-1] in _POLITE_WORDS:
        tokens.pop()
    if not tokens:
        return ""
    if any(tok in _COMPOUND_OR_EXTRA_TOKENS for tok in tokens):
        return ""
    return " ".join(tokens)


def match_fast_os_plan(goal: str, language: str = "tr") -> StepPlan | None:
    """Return a zero-LLM StepPlan for exact, unambiguous safe OS shortcuts, else None."""
    norm = _normalize_goal(goal)
    if not norm:
        return None

    is_en = str(language or "tr").strip().lower().startswith("en")

    for tr, en, target, title_tr, title_en in _SHORTCUTS:
        if norm.replace("wi-fi", "wifi").replace("paint'i", "painti") not in (tr, en):
            continue
        settings = target.startswith("ms-settings:")
        return StepPlan(
            done=False,
            action=StepAction(action_type="open_url" if settings else "open_app",
                              url=target if settings else "", app="" if settings else target,
                              label_tr=f"{title_tr} açılıyor", label_en=f"Opening {title_en}"),
            summary=f"{title_en} opened." if is_en else f"{title_tr} açıldı.",
            reasoning="fast_path:shortcut", raw={"done_after_action": True},
        )

    if norm in _SHOW_DESKTOP_PHRASES:
        action = StepAction(
            action_type="hotkey",
            keys="win+d",
            label_tr="Masaüstü açılıyor",
            label_en="Showing desktop",
        )
        return StepPlan(
            done=False,
            summary="Desktop shown." if is_en else "Masaüstü açıldı.",
            action=action,
            reasoning="fast_path:show_desktop",
            raw={"done_after_action": True},
        )

    if norm in _SETTINGS_PHRASES:
        action = StepAction(
            action_type="open_url",
            url="ms-settings:",
            label_tr="Ayarlar açılıyor",
            label_en="Opening Settings",
        )
        return StepPlan(
            done=False,
            summary="Settings opened." if is_en else "Ayarlar açıldı.",
            action=action,
            reasoning="fast_path:settings",
            raw={"done_after_action": True},
        )

    if norm in _EXPLORER_PHRASES:
        action = StepAction(
            action_type="open_app",
            app="explorer.exe",
            label_tr="Dosya Gezgini açılıyor",
            label_en="Opening File Explorer",
        )
        return StepPlan(
            done=False,
            summary="File Explorer opened." if is_en else "Dosya Gezgini açıldı.",
            action=action,
            reasoning="fast_path:explorer",
            raw={"done_after_action": True},
        )

    if norm in _CALCULATOR_PHRASES:
        action = StepAction(
            action_type="open_app",
            app="calc.exe",
            label_tr="Hesap Makinesi açılıyor",
            label_en="Opening Calculator",
        )
        return StepPlan(
            done=False,
            summary="Calculator opened." if is_en else "Hesap Makinesi açıldı.",
            action=action,
            reasoning="fast_path:calculator",
            raw={"done_after_action": True},
        )

    if norm in _NOTEPAD_PHRASES:
        action = StepAction(
            action_type="open_app",
            app="notepad.exe",
            label_tr="Not Defteri açılıyor",
            label_en="Opening Notepad",
        )
        return StepPlan(
            done=False,
            summary="Notepad opened." if is_en else "Not Defteri açıldı.",
            action=action,
            reasoning="fast_path:notepad",
            raw={"done_after_action": True},
        )

    return None
