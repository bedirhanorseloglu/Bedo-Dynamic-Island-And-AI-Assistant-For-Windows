"""Desktop action executor orchestrating Win32/pyautogui input, local-first file ops, and app launching."""

from __future__ import annotations

import ctypes
from ctypes import wintypes
import inspect
import os
import re
import shutil
import subprocess
import sys
import threading
import time
import webbrowser
from typing import Any, Protocol, runtime_checkable

from operator_core.file_ops import (
    get_known_user_folders,
    get_local_user_folders,
    is_onedrive_path,
    resolve_operator_file_path,
    run_file_action,
    search_files_local_first,
)
from operator_core.models import ExecutionResult, LocateStrategy, StepAction, TargetPoint
from operator_core.uia_locator import (
    ensure_dpi_awareness,
    get_foreground_window_info,
    is_bedo_overlay_hwnd,
    restore_focus_away_from_bedo,
)
from operator_core.win32_input import (
    ERROR_ACCESS_DENIED,
    Win32InputDriver,
    _INPUT,
    _configure_win32_dlls,
    _is_current_process_elevated,
    uipi_error_message,
)

try:
    import pyautogui  # type: ignore

    pyautogui.FAILSAFE = False
    pyautogui.PAUSE = 0.0
    pyautogui.MINIMUM_DURATION = 0.0
    pyautogui.MINIMUM_SLEEP = 0.0
except Exception:
    pyautogui = None

try:
    import pyperclip  # type: ignore
except Exception:
    pyperclip = None

# Explicit invariant: mouse movement NEVER triggers fail-safe pause or abort.
FAILSAFE = False

_FILE_ACTION_TYPES = frozenset({
    "find_file",
    "search_files",
    "open_file",
    "delete_file",
    "modify_file",
    "write_file",
    "append_file",
    "overwrite_file",
    "move_file",
    "rename_file",
    "copy_file",
    "read_file",
    "list_dir",
    "create_folder",
})


@runtime_checkable
class ActionExecutor(Protocol):
    """Protocol for executing resolved desktop actions."""

    def execute(
        self,
        action: StepAction,
        abort_event: threading.Event | None = None,
        language: str = "tr",
    ) -> ExecutionResult: ...


class DesktopActionExecutor:
    """Executes desktop steps via Win32 ctypes + pyautogui (FAILSAFE=False) and local-first file_ops."""

    FAILSAFE = False

    def __init__(
        self,
        win32_driver: Win32InputDriver | None = None,
        use_pyautogui: bool = True,
    ) -> None:
        self.win32 = win32_driver or Win32InputDriver()
        self.use_pyautogui = bool(use_pyautogui and pyautogui is not None)
        if pyautogui is not None:
            pyautogui.FAILSAFE = False
            pyautogui.PAUSE = 0.0
            pyautogui.MINIMUM_DURATION = 0.0
            pyautogui.MINIMUM_SLEEP = 0.0

    _SAFE_MS_SETTINGS_RE = re.compile(r"^ms-settings:[a-z0-9_-]*\Z", re.IGNORECASE)
    _SHOW_DESKTOP_CLSID_RE = re.compile(
        r"^(?:explorer(?:\.exe)?\s+)?shell:::\{3080f90d-d7ad-11d9-bd98-0000947b002a\}\Z",
        re.IGNORECASE,
    )
    _SHOW_DESKTOP_ALIASES = frozenset({
        "masaüstü",
        "masaustu",
        "masaüstünü aç",
        "masaustunu ac",
        "masaüstünü göster",
        "masaustunu goster",
        "masaüstüne dön",
        "masaustune don",
        "desktop",
        "show desktop",
    })

    @staticmethod
    def _normalize_tr(text: str) -> str:
        s = str(text or "").strip().replace("İ", "i").replace("I", "i").replace("\u0307", "").lower()
        return " ".join(s.split())

    @staticmethod
    def _normalize_tr_dotless(text: str) -> str:
        s = str(text or "").strip().replace("İ", "i").replace("I", "ı").replace("\u0307", "").lower()
        return " ".join(s.split())

    def _ensure_real_target_focus_and_cursor(self, move_cursor_off_overlay: bool = False) -> None:
        if sys.platform != "win32" or not isinstance(self.win32.user32, ctypes.CDLL):
            return
        target_hwnd = restore_focus_away_from_bedo()
        if move_cursor_off_overlay and target_hwnd:
            try:
                cur_pt = wintypes.POINT()
                if self.win32.user32.GetCursorPos(ctypes.byref(cur_pt)):
                    under_hwnd = int(self.win32.user32.WindowFromPoint(cur_pt) or 0)
                    if under_hwnd and is_bedo_overlay_hwnd(under_hwnd):
                        rc = wintypes.RECT()
                        if self.win32.user32.GetWindowRect(wintypes.HWND(target_hwnd), ctypes.byref(rc)):
                            cx = int(rc.left) + max(1, (int(rc.right) - int(rc.left)) // 2)
                            cy = int(rc.top) + max(1, (int(rc.bottom) - int(rc.top)) // 2)
                            self.win32.move_cursor(cx, cy)
            except Exception:
                pass

    def execute(
        self,
        action: StepAction,
        abort_event: threading.Event | None = None,
        language: str = "tr",
    ) -> ExecutionResult:
        act = str(action.action_type or "").strip().lower()

        if abort_event is not None and abort_event.is_set():
            return ExecutionResult(ok=False, message="Aborted before execution.")

        if act in ("observe_screen", "inspect_uia"):
            return ExecutionResult(ok=True, message="Observed current screen.", strategy=LocateStrategy.DIRECT.value)

        if act == "wait":
            dur = max(0.05, min(10.0, float(action.duration_ms or 500) / 1000.0))
            if abort_event is not None and abort_event.wait(dur):
                return ExecutionResult(ok=False, message="Wait aborted.", strategy=LocateStrategy.DIRECT.value)
            if abort_event is None:
                time.sleep(dur)
            return ExecutionResult(ok=True, message=f"Waited {dur:.2f}s.", strategy=LocateStrategy.DIRECT.value)

        if act == "open_url":
            url = str(action.url or "").strip()
            lower_url = url.lower()
            prev_info = get_foreground_window_info() if sys.platform == "win32" else {}
            if lower_url.startswith("http://") or lower_url.startswith("https://"):
                if not webbrowser.open(url):
                    return ExecutionResult(ok=False, message="Browser failed to open URL.")
                if inspect.isfunction(webbrowser.open) and getattr(webbrowser.open, "__module__", "") == "webbrowser":
                    self._wait_for_window_ready(prev_info, abort_event)
                return ExecutionResult(ok=True, message=f"Opened URL: {url}", strategy=LocateStrategy.DIRECT.value)
            if self._SAFE_MS_SETTINGS_RE.match(url):
                if sys.platform == "win32":
                    os.startfile(url)  # type: ignore[attr-defined]
                    if inspect.isbuiltin(getattr(os, "startfile", None)):
                        self._wait_for_window_ready(prev_info, abort_event)
                return ExecutionResult(ok=True, message=f"Opened Settings URI: {url}", strategy=LocateStrategy.DIRECT.value)
            return ExecutionResult(ok=False, message=f"Blocked non-HTTP URL: {url}")

        if act == "open_app":
            return self._open_app_action(action, language=language, abort_event=abort_event)

        if act == "focus_window":
            title = action.target_window or action.target_query or action.app
            ok = self.win32.focus_window_by_title(title)
            return ExecutionResult(
                ok=ok,
                message=f"Focused window '{title}'." if ok else f"Window not found: '{title}'.",
                strategy=LocateStrategy.DIRECT.value,
            )

        if act == "shell_command":
            return self._run_shell_command(action.command or action.text)

        if act in _FILE_ACTION_TYPES and (
            action.path or act in ("list_dir", "find_file", "search_files", "open_file")
        ):
            return run_file_action(act, action)

        # Pointer / keyboard UI actions — verify UIPI elevation boundary first
        pt = action.point or (action.rect.center if action.rect else None)
        if self.win32.check_uipi_blocked(pt):
            return ExecutionResult(
                ok=False,
                message=uipi_error_message(language),
                error_code="uipi_elevation_blocked",
            )

        if act == "drag":
            to_pt = action.to_point
            if pt is None or to_pt is None:
                return ExecutionResult(ok=False, message="Missing start or end coordinates for drag.")
            if self.win32.check_uipi_blocked(to_pt):
                return ExecutionResult(
                    ok=False,
                    message=uipi_error_message(language),
                    error_code="uipi_elevation_blocked",
                )
            ok, err = self._drag_to(pt.x, pt.y, to_pt.x, to_pt.y)
            return self._wrap_input_result(
                ok, err, f"Dragged from ({pt.x}, {pt.y}) to ({to_pt.x}, {to_pt.y}).", to_pt, action, language
            )

        if act == "move":
            if pt is None:
                return ExecutionResult(ok=False, message="Missing coordinates for move.")
            ok, err = self._move_to(pt.x, pt.y)
            return self._wrap_input_result(ok, err, f"Moved cursor to ({pt.x}, {pt.y}).", pt, action, language)

        if act in ("click", "double_click", "right_click"):
            if pt is None:
                return ExecutionResult(ok=False, message=f"Missing coordinates for {act}.")
            button = "right" if act == "right_click" else "left"
            clicks = 2 if act == "double_click" else 1
            ok, err = self._click_at(pt.x, pt.y, button=button, clicks=clicks)
            return self._wrap_input_result(ok, err, f"Executed {act} at ({pt.x}, {pt.y}).", pt, action, language)

        if act == "scroll":
            raw_amt = int(action.amount or 0)
            direction = str(action.direction or "down").strip().lower()
            horiz = direction in ("left", "right")
            if raw_amt == 0:
                amt = 450 if direction in ("up", "right") else -450
            else:
                mag = abs(raw_amt)
                amt = mag if direction in ("up", "right") else -mag
            if pt is not None and isinstance(self.win32.user32, ctypes.CDLL):
                self._move_to(pt.x, pt.y)
            else:
                self._ensure_real_target_focus_and_cursor(move_cursor_off_overlay=True)
            ok, err = self._scroll(amt, horizontal=horiz)
            return self._wrap_input_result(ok, err, f"Scrolled {direction}.", pt, action, language)

        if act == "type_text":
            if pt is not None:
                ok_c, err_c = self._click_at(pt.x, pt.y, button="left", clicks=1)
                if not ok_c:
                    return self._wrap_input_result(False, err_c, "", pt, action, language)
                if abort_event is not None and abort_event.wait(0.05):
                    return ExecutionResult(ok=False, message="Aborted before typing.")
            else:
                self._ensure_real_target_focus_and_cursor(move_cursor_off_overlay=False)
            if action.clear_first:
                for operation in (lambda: self._hotkey(["ctrl", "a"]), lambda: self._press_key("backspace")):
                    if abort_event is not None and abort_event.is_set():
                        return ExecutionResult(ok=False, message="Aborted before clearing input.")
                    ok, err = operation()
                    if not ok:
                        return self._wrap_input_result(False, err, "", pt, action, language)
                    time.sleep(0.015)
            if abort_event is not None and abort_event.is_set():
                return ExecutionResult(ok=False, message="Aborted before typing.")
            ok, err = self._type_text(action.text)
            if ok and action.press_enter:
                if abort_event is not None and abort_event.wait(0.03):
                    return ExecutionResult(ok=False, message="Aborted before pressing Enter.")
                if abort_event is None:
                    time.sleep(0.025)
                ok, err = self._press_key("enter")
            suffix = " and pressed Enter." if (ok and action.press_enter) else "."
            return self._wrap_input_result(ok, err, f"Typed text into target{suffix}", pt, action, language)

        if act == "press_key":
            self._ensure_real_target_focus_and_cursor(move_cursor_off_overlay=False)
            key = str(action.keys or action.text or "").strip().lower()
            ok, err = self._press_key(key)
            return self._wrap_input_result(ok, err, f"Pressed key '{key}'.", pt, action, language)

        if act == "hotkey":
            self._ensure_real_target_focus_and_cursor(move_cursor_off_overlay=False)
            raw_keys = str(action.keys or "").strip().lower().replace("++", "+plus").replace("--", "-minus")
            parts = [p.strip() for p in raw_keys.replace("-", "+").split("+") if p.strip()]
            ok, err = self._hotkey(parts)
            return self._wrap_input_result(ok, err, f"Applied hotkey {'+'.join(parts)}.", pt, action, language)

        if act not in {"send_message", "send_email", "post_message", "submit_form", "payment_submit",
                        "checkout", "purchase", "delete_file"}:
            return ExecutionResult(ok=False, message=f"Unsupported or incomplete action: {act}")

        # Gated critical UI actions (e.g., send_message / payment_submit) carrying point or keys
        if pt is not None:
            ok, err = self._click_at(pt.x, pt.y, button="left", clicks=1)
            return self._wrap_input_result(ok, err, f"Executed {act} click at ({pt.x}, {pt.y}).", pt, action, language)
        if action.keys:
            parts = [p.strip().lower() for p in action.keys.replace("-", "+").split("+") if p.strip()]
            if not parts:
                return ExecutionResult(ok=False, message="Missing key.")
            ok, err = self._hotkey(parts) if len(parts) > 1 else self._press_key(parts[0])
            return self._wrap_input_result(ok, err, f"Executed {act} key '{action.keys}'.", pt, action, language)

        return ExecutionResult(ok=False, message=f"Unsupported or incomplete action: {act}")

    def _wrap_input_result(
        self,
        ok: bool,
        err: int,
        success_msg: str,
        pt: TargetPoint | None,
        action: StepAction,
        language: str,
    ) -> ExecutionResult:
        if not ok and err == ERROR_ACCESS_DENIED:
            return ExecutionResult(
                ok=False,
                message=uipi_error_message(language),
                error_code="uipi_elevation_blocked",
                rect=action.rect,
                point=pt,
            )
        return ExecutionResult(
            ok=bool(ok),
            message=success_msg if ok else f"Input execution failed (win32_err={err}).",
            rect=action.rect,
            point=pt,
        )

    def _move_to(self, px: int, py: int) -> tuple[bool, int]:
        ensure_dpi_awareness()
        if sys.platform == "win32" and self.win32.is_available():
            ok, err = self.win32.move_cursor(px, py)
            if ok or err == ERROR_ACCESS_DENIED or not (self.use_pyautogui and pyautogui is not None):
                return ok, err
        if self.use_pyautogui and pyautogui is not None:
            try:
                pyautogui.FAILSAFE = False
                pyautogui.PAUSE = 0.0
                pyautogui.moveTo(int(px), int(py), duration=0.0)
                return True, 0
            except Exception:
                pass
        return self.win32.move_cursor(px, py)

    def _click_at(self, px: int, py: int, button: str = "left", clicks: int = 1) -> tuple[bool, int]:
        ensure_dpi_awareness()
        if sys.platform == "win32" and self.win32.is_available():
            ok, err = self.win32.click(px, py, button=button, clicks=clicks)
            if ok or err == ERROR_ACCESS_DENIED or not (self.use_pyautogui and pyautogui is not None):
                return ok, err
        if self.use_pyautogui and pyautogui is not None:
            try:
                pyautogui.FAILSAFE = False
                pyautogui.PAUSE = 0.0
                pyautogui.click(x=int(px), y=int(py), clicks=int(clicks), button=button)
                return True, 0
            except Exception:
                pass
        return self.win32.click(px, py, button=button, clicks=clicks)

    def _drag_to(self, x1: int, y1: int, x2: int, y2: int) -> tuple[bool, int]:
        ensure_dpi_awareness()
        if sys.platform == "win32" and self.win32.is_available():
            ok, err = self.win32.drag(x1, y1, x2, y2)
            if ok or err == ERROR_ACCESS_DENIED or not (self.use_pyautogui and pyautogui is not None):
                return ok, err
        if self.use_pyautogui and pyautogui is not None:
            try:
                pyautogui.FAILSAFE = False
                pyautogui.PAUSE = 0.0
                pyautogui.moveTo(int(x1), int(y1), duration=0.0)
                pyautogui.dragTo(int(x2), int(y2), duration=0.12, button="left")
                return True, 0
            except Exception:
                pass
        return self.win32.drag(x1, y1, x2, y2)

    def _scroll(self, amount: int, horizontal: bool = False) -> tuple[bool, int]:
        if sys.platform == "win32" and self.win32.is_available():
            ok, err = self.win32.scroll(amount, horizontal=horizontal)
            if ok or err == ERROR_ACCESS_DENIED or not (self.use_pyautogui and pyautogui is not None):
                return ok, err
        if self.use_pyautogui and pyautogui is not None:
            try:
                pyautogui.FAILSAFE = False
                pyautogui.PAUSE = 0.0
                if horizontal and hasattr(pyautogui, "hscroll"):
                    pyautogui.hscroll(int(amount))
                else:
                    pyautogui.scroll(int(amount))
                return True, 0
            except Exception:
                pass
        return self.win32.scroll(amount, horizontal=horizontal)

    def _press_key(self, key: str) -> tuple[bool, int]:
        if sys.platform == "win32" and self.win32.is_available():
            ok, err = self.win32.press_key(key)
            if ok or err == ERROR_ACCESS_DENIED or not (self.use_pyautogui and pyautogui is not None):
                return ok, err
        if self.use_pyautogui and pyautogui is not None:
            try:
                pyautogui.FAILSAFE = False
                pyautogui.PAUSE = 0.0
                pyautogui.press(key)
                return True, 0
            except Exception:
                pass
        return self.win32.press_key(key)

    def _hotkey(self, parts: list[str]) -> tuple[bool, int]:
        if not parts:
            return False, 0
        if sys.platform == "win32" and self.win32.is_available():
            ok, err = self.win32.hotkey(parts)
            if ok or err == ERROR_ACCESS_DENIED or not (self.use_pyautogui and pyautogui is not None):
                return ok, err
        if self.use_pyautogui and pyautogui is not None:
            try:
                pyautogui.FAILSAFE = False
                pyautogui.PAUSE = 0.0
                pyautogui.hotkey(*parts)
                return True, 0
            except Exception:
                pass
        return self.win32.hotkey(parts)

    def _type_text(self, text: str) -> tuple[bool, int]:
        msg = str(text or "")
        if not msg:
            return True, 0
        prev_clip: str | None = None
        if isinstance(self.win32.user32, ctypes.CDLL):
            if pyperclip is not None:
                try:
                    prev_clip = pyperclip.paste()
                except Exception:
                    prev_clip = None
            if prev_clip is None:
                prev_clip = self.win32.get_clipboard()

        copied = False
        if pyperclip is not None:
            try:
                pyperclip.copy(msg)
                copied = True
            except Exception:
                copied = False
        if not copied:
            copied = self.win32.set_clipboard(msg)
        if copied:
            time.sleep(0.012)
            ok, err = self._hotkey(["ctrl", "v"])
            if prev_clip is not None and prev_clip != msg and isinstance(self.win32.user32, ctypes.CDLL):
                time.sleep(0.035)
                try:
                    if pyperclip is not None:
                        pyperclip.copy(prev_clip)
                    else:
                        self.win32.set_clipboard(prev_clip)
                except Exception:
                    pass
            if ok:
                return True, 0
            if err == ERROR_ACCESS_DENIED:
                return False, err

        return self.win32.type_unicode(msg)

    def _wait_for_window_ready(
        self,
        prev_info: dict[str, Any],
        abort_event: threading.Event | None = None,
        timeout_sec: float = 1.2,
    ) -> None:
        if sys.platform != "win32" or not inspect.isbuiltin(getattr(os, "startfile", None)):
            return
        if abort_event is not None and abort_event.is_set():
            return
        prev_hwnd = int(prev_info.get("hwnd") or 0)
        prev_title = str(prev_info.get("title") or "")
        deadline = time.monotonic() + max(0.1, float(timeout_sec))
        while time.monotonic() < deadline:
            if abort_event is not None:
                if abort_event.wait(0.08):
                    return
            else:
                time.sleep(0.08)
            cur = get_foreground_window_info()
            cur_hwnd = int(cur.get("hwnd") or 0)
            cur_title = str(cur.get("title") or "")
            if (cur_hwnd and cur_hwnd != prev_hwnd) or (cur_title and cur_title != prev_title):
                return

    def _open_app_action(
        self,
        action: StepAction,
        language: str = "tr",
        abort_event: threading.Event | None = None,
    ) -> ExecutionResult:
        raw_app = str(action.app or action.target_query or "").strip()
        norm_app = self._normalize_tr(raw_app)
        norm_dotless = self._normalize_tr_dotless(raw_app)
        if (
            norm_app in self._SHOW_DESKTOP_ALIASES
            or norm_dotless in self._SHOW_DESKTOP_ALIASES
            or self._SHOW_DESKTOP_CLSID_RE.match(raw_app)
        ):
            if self.win32.check_uipi_blocked(None):
                return ExecutionResult(
                    ok=False,
                    message=uipi_error_message(language),
                    error_code="uipi_elevation_blocked",
                )
            ok, err = self._hotkey(["win", "d"])
            return self._wrap_input_result(ok, err, "Showed desktop.", None, action, language)
        return self._open_app(raw_app, abort_event=abort_event)

    def _open_app(
        self,
        app_name: str,
        abort_event: threading.Event | None = None,
    ) -> ExecutionResult:
        clean = str(app_name or "").strip()
        if not clean:
            return ExecutionResult(ok=False, message="No application specified.")
        aliases = {
            "chrome": "chrome.exe",
            "chrome'u aç": "chrome.exe",
            "chrome'u ac": "chrome.exe",
            "google chrome": "chrome.exe",
            "edge": "msedge.exe",
            "msedge": "msedge.exe",
            "microsoft edge": "msedge.exe",
            "firefox": "firefox.exe",
            "brave": "brave.exe",
            "notepad": "notepad.exe",
            "not defteri": "notepad.exe",
            "not defterini aç": "notepad.exe",
            "not defterini ac": "notepad.exe",
            "calculator": "calc.exe",
            "hesap makinesi": "calc.exe",
            "hesap makinesini aç": "calc.exe",
            "hesap makinesini ac": "calc.exe",
            "explorer": "explorer.exe",
            "dosya gezgini": "explorer.exe",
            "dosya gezginini aç": "explorer.exe",
            "dosya gezginini ac": "explorer.exe",
            "file explorer": "explorer.exe",
            "dosya yöneticisi": "explorer.exe",
            "dosya yoneticisi": "explorer.exe",
            "settings": "ms-settings:",
            "ayarlar": "ms-settings:",
            "ayarları aç": "ms-settings:",
            "ayarlari ac": "ms-settings:",
            "windows ayarları": "ms-settings:",
            "windows ayarlari": "ms-settings:",
            "sistem ayarları": "ms-settings:",
            "sistem ayarlari": "ms-settings:",
            "windows settings": "ms-settings:",
            "spotify": "spotify:",
            "whatsapp": "whatsapp:",
            "vscode": "code",
            "vs code": "code",
            "visual studio code": "code",
            "paint": "mspaint.exe",
            "görev yöneticisi": "taskmgr.exe",
            "gorev yoneticisi": "taskmgr.exe",
            "task manager": "taskmgr.exe",
            "ekran alıntısı": "SnippingTool.exe",
            "ekran alintisi": "SnippingTool.exe",
            "snipping tool": "SnippingTool.exe",
            "word": "winword.exe",
            "excel": "excel.exe",
            "powerpoint": "powerpnt.exe",
        }
        norm_i = self._normalize_tr(clean)
        norm_dotless = self._normalize_tr_dotless(clean)
        target = aliases.get(norm_i) or aliases.get(norm_dotless) or clean
        prev_info = get_foreground_window_info() if sys.platform == "win32" else {}
        if sys.platform == "win32":
            try:
                os.startfile(target)  # type: ignore[attr-defined]
                self._wait_for_window_ready(prev_info, abort_event)
                return ExecutionResult(ok=True, message=f"Launched '{target}'.", strategy=LocateStrategy.DIRECT.value)
            except Exception:
                pass
        exe = shutil.which(target)
        if exe:
            subprocess.Popen([exe], close_fds=True)
            self._wait_for_window_ready(prev_info, abort_event)
            return ExecutionResult(ok=True, message=f"Launched '{exe}'.", strategy=LocateStrategy.DIRECT.value)

        if sys.platform == "win32" and inspect.isbuiltin(getattr(os, "startfile", None)):
            try:
                runtime_root = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
                if runtime_root not in sys.path:
                    sys.path.append(runtime_root)
                from actions.open_app import open_app as _bedo_open_app  # type: ignore

                msg = str(_bedo_open_app(clean) or "")
                low_msg = msg.lower()
                if msg and "bulunamadı" not in low_msg and "açılamadı" not in low_msg:
                    self._wait_for_window_ready(prev_info, abort_event)
                    return ExecutionResult(ok=True, message=msg, strategy=LocateStrategy.DIRECT.value)
            except Exception:
                pass

        return ExecutionResult(ok=False, message=f"Could not launch application '{clean}'.")

    @staticmethod
    def _run_shell_command(command: str) -> ExecutionResult:
        cmd = str(command or "").strip()
        if not cmd:
            return ExecutionResult(ok=False, message="Empty shell command.")
        try:
            proc = subprocess.run(
                ["powershell.exe", "-NoProfile", "-NonInteractive", "-Command", cmd],
                capture_output=True,
                text=True,
                timeout=30.0,
                encoding="utf-8",
                errors="replace",
                creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
            )
            out = (proc.stdout or proc.stderr or "").strip()[:400]
            return ExecutionResult(
                ok=(proc.returncode == 0),
                message=out or f"Command exited with code {proc.returncode}.",
                strategy=LocateStrategy.DIRECT.value,
            )
        except Exception as exc:
            return ExecutionResult(ok=False, message=f"Shell command failed: {exc}")

    @staticmethod
    def _run_file_action(act: str, action: StepAction) -> ExecutionResult:
        return run_file_action(act, action)
