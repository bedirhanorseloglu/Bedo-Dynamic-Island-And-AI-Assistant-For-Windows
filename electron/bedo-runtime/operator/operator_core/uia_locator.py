"""Windows UI Automation (UIA) locator, DPI helpers, and UIAProvider protocol."""

from __future__ import annotations

import collections
import ctypes
from ctypes import wintypes
import difflib
import json
import os
import subprocess
import sys
import threading
import time
import uuid
from typing import Any, Callable, Protocol, runtime_checkable

from operator_core.models import (
    LocateStrategy,
    LocatorResult,
    ScreenBounds,
    TargetRect,
    UIElementRef,
)

_DPI_INITIALIZED = False
_IGNORED_HWNDS_LOCK = threading.Lock()
_IGNORED_HWNDS: set[int] = set()

GWL_EXSTYLE = -20
WS_EX_TOPMOST = 0x00000008
WS_EX_TOOLWINDOW = 0x00000080
WS_EX_LAYERED = 0x00080000
WS_EX_NOACTIVATE = 0x08000000
DWMWA_CLOAKED = 14

_SHELL_BACKGROUND_CLASSES = frozenset({
    "progman",
    "workerw",
    "shell_traywnd",
    "shell_secondarytraywnd",
    "DV2ControlHost".lower(),
})


def register_ignored_hwnds(hwnds: list[Any] | set[Any] | tuple[Any, ...]) -> None:
    """Register Bedo's own overlay window handles so UIA/focus skips them."""
    parsed: set[int] = set()
    for raw in hwnds or ():
        try:
            val = int(raw)
            if val > 0:
                parsed.add(val)
        except (TypeError, ValueError):
            continue
    with _IGNORED_HWNDS_LOCK:
        _IGNORED_HWNDS.clear()
        _IGNORED_HWNDS.update(parsed)


def get_ignored_hwnds() -> set[int]:
    with _IGNORED_HWNDS_LOCK:
        return set(_IGNORED_HWNDS)

SM_XVIRTUALSCREEN = 76
SM_YVIRTUALSCREEN = 77
SM_CXVIRTUALSCREEN = 78
SM_CYVIRTUALSCREEN = 79

_INTERACTIVE_CONTROL_TYPES = frozenset({
    "Button",
    "Edit",
    "Document",
    "ComboBox",
    "MenuItem",
    "TabItem",
    "CheckBox",
    "RadioButton",
    "Hyperlink",
    "ListItem",
    "TreeItem",
    "Slider",
    "SplitButton",
    "DataItem",
    "Custom",
})

_UIA_CONTROL_TYPE_NAMES: dict[int, str] = {
    50000: "Button",
    50001: "Calendar",
    50002: "CheckBox",
    50003: "ComboBox",
    50004: "Edit",
    50005: "Hyperlink",
    50006: "Image",
    50007: "ListItem",
    50008: "List",
    50009: "Menu",
    50010: "MenuBar",
    50011: "MenuItem",
    50012: "ProgressBar",
    50013: "RadioButton",
    50014: "ScrollBar",
    50015: "Slider",
    50016: "Spinner",
    50017: "StatusBar",
    50018: "Tab",
    50019: "TabItem",
    50020: "Text",
    50021: "ToolBar",
    50022: "ToolTip",
    50023: "Tree",
    50024: "TreeItem",
    50025: "Custom",
    50026: "Group",
    50027: "Thumb",
    50028: "DataGrid",
    50029: "DataItem",
    50030: "Document",
    50031: "SplitButton",
    50032: "Window",
    50033: "Pane",
    50034: "Header",
    50035: "HeaderItem",
    50036: "Table",
    50037: "TitleBar",
    50038: "Separator",
}

_OPAQUE_CLASS_MARKERS = (
    "sdl_app",
    "unitywndclass",
    "unrealwindow",
    "tscshellcontainerclass",
    "sunawtframe",
    "glfw",
)

_BROWSER_OR_ELECTRON_PROCS = frozenset({
    "chrome.exe",
    "chromium.exe",
    "msedge.exe",
    "msedgewebview2.exe",
    "firefox.exe",
    "brave.exe",
    "opera.exe",
    "opera_gx.exe",
    "vivaldi.exe",
    "comet.exe",
    "arc.exe",
    "electron.exe",
    "bedo.exe",
    "twocode.exe",
    "code.exe",
    "discord.exe",
    "slack.exe",
    "spotify.exe",
    "whatsapp.exe",
})

_WEB_WINDOW_CLASSES = (
    "chrome_widgetwin",
    "applicationframewindow",
    "webview2",
    "mozilla",
)


def ensure_dpi_awareness() -> bool:
    """Initialize Per-Monitor V2 DPI awareness on Windows (idempotent)."""
    global _DPI_INITIALIZED
    if _DPI_INITIALIZED:
        return True
    if sys.platform != "win32":
        _DPI_INITIALIZED = True
        return False

    try:
        user32 = ctypes.windll.user32
        # DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2 = (HANDLE)-4
        if hasattr(user32, "SetProcessDpiAwarenessContext"):
            if user32.SetProcessDpiAwarenessContext(ctypes.c_void_p(-4)):
                _DPI_INITIALIZED = True
                return True
    except Exception:
        pass

    try:
        shcore = ctypes.windll.shcore
        if hasattr(shcore, "SetProcessDpiAwareness"):
            # PROCESS_PER_MONITOR_DPI_AWARE = 2
            hr = shcore.SetProcessDpiAwareness(2)
            if hr in (0, -2147024891):  # S_OK or E_ACCESSDENIED (already set)
                _DPI_INITIALIZED = True
                return True
    except Exception:
        pass

    try:
        user32 = ctypes.windll.user32
        if hasattr(user32, "SetProcessDPIAware"):
            user32.SetProcessDPIAware()
            _DPI_INITIALIZED = True
            return True
    except Exception:
        pass

    _DPI_INITIALIZED = True
    return False


def get_virtual_screen_bounds() -> ScreenBounds:
    """Return physical pixel bounds covering the entire Windows virtual screen."""
    if sys.platform != "win32":
        return ScreenBounds(x=0, y=0, width=1920, height=1080)

    ensure_dpi_awareness()
    try:
        user32 = ctypes.windll.user32
        vx = int(user32.GetSystemMetrics(SM_XVIRTUALSCREEN))
        vy = int(user32.GetSystemMetrics(SM_YVIRTUALSCREEN))
        vw = int(user32.GetSystemMetrics(SM_CXVIRTUALSCREEN))
        vh = int(user32.GetSystemMetrics(SM_CYVIRTUALSCREEN))
        if vw > 0 and vh > 0:
            return ScreenBounds(x=vx, y=vy, width=vw, height=vh)
    except Exception:
        pass
    return ScreenBounds(x=0, y=0, width=1920, height=1080)


def _get_process_name_for_hwnd(hwnd: int) -> str:
    if sys.platform != "win32" or not hwnd:
        return ""
    try:
        user32 = ctypes.windll.user32
        kernel32 = ctypes.windll.kernel32
        pid = wintypes.DWORD(0)
        user32.GetWindowThreadProcessId(wintypes.HWND(hwnd), ctypes.byref(pid))
        if not pid.value:
            return ""
        PROCESS_QUERY_LIMITED_INFORMATION = 0x1000
        hproc = kernel32.OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, False, pid.value)
        if not hproc:
            return ""
        try:
            buf = ctypes.create_unicode_buffer(512)
            size = wintypes.DWORD(512)
            if kernel32.QueryFullProcessImageNameW(hproc, 0, buf, ctypes.byref(size)):
                return os.path.basename(buf.value).lower()
        finally:
            kernel32.CloseHandle(hproc)
    except Exception:
        pass
    return ""


def get_window_info_for_hwnd(hwnd: int) -> dict[str, Any]:
    """Return title, class_name, process_name, hwnd for a specific window handle."""
    if sys.platform != "win32" or not hwnd:
        return {"hwnd": 0, "title": "", "class_name": "", "process_name": ""}
    ensure_dpi_awareness()
    try:
        user32 = ctypes.windll.user32
        tlen = int(user32.GetWindowTextLengthW(wintypes.HWND(hwnd)) or 0)
        title = ""
        if tlen > 0:
            tbuf = ctypes.create_unicode_buffer(tlen + 1)
            user32.GetWindowTextW(wintypes.HWND(hwnd), tbuf, tlen + 1)
            title = tbuf.value.strip()
        cbuf = ctypes.create_unicode_buffer(256)
        user32.GetClassNameW(wintypes.HWND(hwnd), cbuf, 256)
        class_name = cbuf.value.strip()
        proc_name = _get_process_name_for_hwnd(hwnd)
        return {
            "hwnd": int(hwnd),
            "title": title,
            "class_name": class_name,
            "process_name": proc_name,
        }
    except Exception:
        return {"hwnd": int(hwnd), "title": "", "class_name": "", "process_name": ""}


def is_bedo_overlay_hwnd(hwnd: int) -> bool:
    """Return True if hwnd belongs to Bedo's Dynamic Island or Target Highlight overlay."""
    if sys.platform != "win32" or not hwnd:
        return False
    h_val = int(hwnd)
    with _IGNORED_HWNDS_LOCK:
        if h_val in _IGNORED_HWNDS:
            return True
    try:
        user32 = ctypes.windll.user32
        proc_name = _get_process_name_for_hwnd(h_val)
        if proc_name in ("electron.exe", "bedo.exe", "twocode.exe"):
            ex_style = int(user32.GetWindowLongW(wintypes.HWND(h_val), GWL_EXSTYLE) or 0)
            if (ex_style & WS_EX_TOPMOST) and (ex_style & WS_EX_LAYERED):
                return True
            if proc_name in ("bedo.exe", "twocode.exe"):
                tlen = int(user32.GetWindowTextLengthW(wintypes.HWND(h_val)) or 0)
                if tlen == 0:
                    return True
    except Exception:
        pass
    return False


def _is_window_cloaked(hwnd: int) -> bool:
    if sys.platform != "win32" or not hwnd:
        return False
    try:
        dwmapi = ctypes.windll.dwmapi
        cloaked = wintypes.DWORD(0)
        hr = dwmapi.DwmGetWindowAttribute(
            wintypes.HWND(hwnd),
            wintypes.DWORD(DWMWA_CLOAKED),
            ctypes.byref(cloaked),
            ctypes.sizeof(cloaked),
        )
        return hr == 0 and bool(cloaked.value)
    except Exception:
        return False


def find_topmost_user_window(preferred_hwnd: int = 0) -> int:
    """Find the active user window, skipping Bedo's own topmost Dynamic Island / Highlight overlays."""
    if sys.platform != "win32":
        return 0
    ensure_dpi_awareness()
    user32 = ctypes.windll.user32

    try:
        fg_hwnd = int(user32.GetForegroundWindow() or 0)
    except Exception:
        fg_hwnd = 0

    if fg_hwnd and not is_bedo_overlay_hwnd(fg_hwnd):
        return fg_hwnd

    if preferred_hwnd and not is_bedo_overlay_hwnd(preferred_hwnd):
        try:
            if user32.IsWindow(wintypes.HWND(preferred_hwnd)) and user32.IsWindowVisible(wintypes.HWND(preferred_hwnd)):
                if not user32.IsIconic(wintypes.HWND(preferred_hwnd)) and not _is_window_cloaked(preferred_hwnd):
                    return int(preferred_hwnd)
        except Exception:
            pass

    best_hwnd = 0
    EnumWindowsProc = ctypes.WINFUNCTYPE(wintypes.BOOL, wintypes.HWND, wintypes.LPARAM)

    def _cb(hwnd: int, _lp: int) -> bool:
        nonlocal best_hwnd
        h_int = int(hwnd or 0)
        if not h_int or is_bedo_overlay_hwnd(h_int):
            return True
        if not user32.IsWindowVisible(wintypes.HWND(h_int)) or user32.IsIconic(wintypes.HWND(h_int)):
            return True
        ex_style = int(user32.GetWindowLongW(wintypes.HWND(h_int), GWL_EXSTYLE) or 0)
        if (ex_style & WS_EX_TOOLWINDOW) or (ex_style & WS_EX_NOACTIVATE):
            return True
        cbuf = ctypes.create_unicode_buffer(256)
        user32.GetClassNameW(wintypes.HWND(h_int), cbuf, 256)
        cls_low = cbuf.value.strip().lower()
        if cls_low in _SHELL_BACKGROUND_CLASSES:
            return True
        tlen = int(user32.GetWindowTextLengthW(wintypes.HWND(h_int)) or 0)
        if tlen <= 0:
            return True
        rc = wintypes.RECT()
        if not user32.GetWindowRect(wintypes.HWND(h_int), ctypes.byref(rc)):
            return True
        if (int(rc.right) - int(rc.left)) < 80 or (int(rc.bottom) - int(rc.top)) < 60:
            return True
        if _is_window_cloaked(h_int):
            return True
        best_hwnd = h_int
        return False

    try:
        cb = EnumWindowsProc(_cb)
        user32.EnumWindows(cb, 0)
    except Exception:
        pass
    return best_hwnd or fg_hwnd


def restore_focus_away_from_bedo(preferred_hwnd: int = 0) -> int:
    """If Bedo's overlay currently holds Win32 focus, activate the underlying user window."""
    if sys.platform != "win32":
        return 0
    try:
        user32 = ctypes.windll.user32
        fg_hwnd = int(user32.GetForegroundWindow() or 0)
        if fg_hwnd and not is_bedo_overlay_hwnd(fg_hwnd):
            return fg_hwnd
        target_hwnd = find_topmost_user_window(preferred_hwnd=preferred_hwnd)
        if target_hwnd and target_hwnd != fg_hwnd and not is_bedo_overlay_hwnd(target_hwnd):
            try:
                user32.AllowSetForegroundWindow(wintypes.DWORD(0xFFFFFFFF))
            except Exception:
                pass
            user32.SetForegroundWindow(wintypes.HWND(target_hwnd))
            return target_hwnd
        return target_hwnd
    except Exception:
        return 0


def get_foreground_window_info(preferred_hwnd: int = 0) -> dict[str, Any]:
    """Return title, class_name, process_name, hwnd of the active user window (skipping Bedo overlays)."""
    if sys.platform != "win32":
        return {"hwnd": 0, "title": "", "class_name": "", "process_name": ""}
    ensure_dpi_awareness()
    try:
        hwnd = find_topmost_user_window(preferred_hwnd=preferred_hwnd)
        return get_window_info_for_hwnd(hwnd)
    except Exception:
        return {"hwnd": 0, "title": "", "class_name": "", "process_name": ""}


def list_open_user_windows(limit: int = 14) -> list[dict[str, Any]]:
    """Return top-level open user windows (visible or minimized on taskbar), skipping Bedo overlays."""
    if sys.platform != "win32":
        return []
    ensure_dpi_awareness()
    user32 = ctypes.windll.user32
    items: list[dict[str, Any]] = []
    max_items = max(1, int(limit))
    EnumWindowsProc = ctypes.WINFUNCTYPE(wintypes.BOOL, wintypes.HWND, wintypes.LPARAM)

    def _cb(hwnd: int, _lp: int) -> bool:
        if len(items) >= max_items:
            return False
        h_int = int(hwnd or 0)
        if not h_int or is_bedo_overlay_hwnd(h_int):
            return True
        if not user32.IsWindowVisible(wintypes.HWND(h_int)):
            return True
        ex_style = int(user32.GetWindowLongW(wintypes.HWND(h_int), GWL_EXSTYLE) or 0)
        if (ex_style & WS_EX_TOOLWINDOW) or (ex_style & WS_EX_NOACTIVATE):
            return True
        tlen = int(user32.GetWindowTextLengthW(wintypes.HWND(h_int)) or 0)
        if tlen <= 0:
            return True
        cbuf = ctypes.create_unicode_buffer(256)
        user32.GetClassNameW(wintypes.HWND(h_int), cbuf, 256)
        cls_name = cbuf.value.strip()
        if cls_name.lower() in _SHELL_BACKGROUND_CLASSES:
            return True
        if _is_window_cloaked(h_int):
            return True
        is_min = bool(user32.IsIconic(wintypes.HWND(h_int)))
        if not is_min:
            rc = wintypes.RECT()
            if user32.GetWindowRect(wintypes.HWND(h_int), ctypes.byref(rc)):
                if (int(rc.right) - int(rc.left)) < 60 or (int(rc.bottom) - int(rc.top)) < 40:
                    return True
        tbuf = ctypes.create_unicode_buffer(tlen + 1)
        user32.GetWindowTextW(wintypes.HWND(h_int), tbuf, tlen + 1)
        title = tbuf.value.strip()
        if not title:
            return True
        proc_name = _get_process_name_for_hwnd(h_int)
        items.append(
            {
                "title": title[:100],
                "process_name": proc_name,
                "minimized": is_min,
            }
        )
        return True

    try:
        cb = EnumWindowsProc(_cb)
        user32.EnumWindows(cb, 0)
    except Exception:
        pass
    return items


def _find_window_by_title(title_query: str) -> int:
    if sys.platform != "win32" or not title_query:
        return 0
    needle = _fold_text(title_query)
    if not needle:
        return 0
    user32 = ctypes.windll.user32
    found_hwnd = 0

    EnumWindowsProc = ctypes.WINFUNCTYPE(wintypes.BOOL, wintypes.HWND, wintypes.LPARAM)

    def _callback(hwnd: int, _lparam: int) -> bool:
        nonlocal found_hwnd
        if not user32.IsWindowVisible(hwnd):
            return True
        length = user32.GetWindowTextLengthW(hwnd)
        if length <= 0:
            return True
        buf = ctypes.create_unicode_buffer(length + 1)
        user32.GetWindowTextW(hwnd, buf, length + 1)
        title = _fold_text(buf.value)
        if needle in title:
            found_hwnd = int(hwnd)
            return False
        return True

    cb = EnumWindowsProc(_callback)
    user32.EnumWindows(cb, 0)
    return found_hwnd


def _fold_text(text: str) -> str:
    s = str(text or "").strip().lower()
    if not s:
        return ""
    replacements = {
        "ç": "c",
        "ğ": "g",
        "ı": "i",
        "i̇": "i",
        "ö": "o",
        "ş": "s",
        "ü": "u",
    }
    for src, dst in replacements.items():
        s = s.replace(src, dst)
    return " ".join(s.split())


@runtime_checkable
class UIAProvider(Protocol):
    """Protocol for UIA inspection providers (native COM, PowerShell, or test fake)."""

    def is_available(self) -> bool: ...

    def get_foreground_elements(
        self,
        target_window: str = "",
        max_depth: int = 6,
        max_elements: int = 90,
    ) -> tuple[list[UIElementRef], dict[str, Any]]: ...


class _GUID(ctypes.Structure):
    _fields_ = [
        ("Data1", wintypes.DWORD),
        ("Data2", wintypes.WORD),
        ("Data3", wintypes.WORD),
        ("Data4", ctypes.c_ubyte * 8),
    ]


def _make_guid(guid_str: str) -> _GUID:
    g = _GUID()
    ctypes.memmove(ctypes.byref(g), uuid.UUID(guid_str).bytes_le, 16)
    return g


_VTBL_PROTO_CACHE: dict[tuple[Any, tuple[Any, ...]], Any] = {}


def _get_vtbl_proto(restype: Any, *argtypes: Any) -> Any:
    key = (restype, argtypes)
    proto = _VTBL_PROTO_CACHE.get(key)
    if proto is None:
        proto = ctypes.WINFUNCTYPE(restype, ctypes.c_void_p, *argtypes)
        _VTBL_PROTO_CACHE[key] = proto
    return proto


def _vtbl_fn(ptr: ctypes.c_void_p, idx: int, restype: Any, *argtypes: Any) -> Any:
    vtbl = ctypes.cast(ptr, ctypes.POINTER(ctypes.POINTER(ctypes.c_void_p))).contents
    proto = _get_vtbl_proto(restype, *argtypes)
    return proto(vtbl[idx])


def _com_release(ptr: ctypes.c_void_p | None) -> None:
    if ptr and ptr.value:
        try:
            rel = _vtbl_fn(ptr, 2, ctypes.c_ulong)
            rel(ptr)
        except Exception:
            pass


class WindowsUIAProvider:
    """Native Windows UIA COM provider via ctypes with bounded tree traversal."""

    _CLSID_CUIAUTOMATION = "ff48dba4-60ef-4201-aa87-54103eef594e"
    _IID_IUIAUTOMATION = "30cbe57d-d9d0-452a-ab13-7ac5ac4825ee"

    def __init__(
        self,
        fallback_provider: UIAProvider | None = None,
        budget_sec: float = 0.28,
    ) -> None:
        self._fallback = fallback_provider
        self._budget_sec = max(0.05, float(budget_sec))

    def is_available(self) -> bool:
        return sys.platform == "win32"

    @staticmethod
    def _is_web_or_electron_window(win_info: dict[str, Any]) -> bool:
        proc = str(win_info.get("process_name") or "").strip().lower()
        cls = str(win_info.get("class_name") or "").strip().lower()
        if proc in _BROWSER_OR_ELECTRON_PROCS:
            return True
        return any(marker in cls for marker in _WEB_WINDOW_CLASSES)

    @staticmethod
    def _count_interactive(elements: list[UIElementRef]) -> int:
        return sum(
            1
            for el in elements
            if not el.is_offscreen
            and el.is_enabled
            and el.rect is not None
            and el.rect.is_valid()
            and el.control_type in _INTERACTIVE_CONTROL_TYPES
            and (el.name or el.automation_id)
        )

    @staticmethod
    def _merge_unique_elements(
        base: list[UIElementRef],
        extra: list[UIElementRef],
        limit: int,
    ) -> list[UIElementRef]:
        merged: list[UIElementRef] = []
        seen: set[tuple[str, str, str, int, int, int, int]] = set()
        for el in (*base, *extra):
            rc = el.rect
            key = (
                el.name.strip().lower(),
                el.automation_id.strip().lower(),
                el.control_type.strip().lower(),
                rc.x if rc else 0,
                rc.y if rc else 0,
                rc.width if rc else 0,
                rc.height if rc else 0,
            )
            if key in seen:
                continue
            seen.add(key)
            merged.append(el)
            if len(merged) >= limit:
                break
        return merged

    def get_foreground_elements(
        self,
        target_window: str = "",
        max_depth: int = 6,
        max_elements: int = 90,
    ) -> tuple[list[UIElementRef], dict[str, Any]]:
        if sys.platform != "win32":
            return [], {"hwnd": 0, "title": "", "class_name": "", "process_name": ""}

        ensure_dpi_awareness()
        win_info = get_foreground_window_info()
        hwnd = int(win_info.get("hwnd") or 0)
        if target_window:
            matched_hwnd = _find_window_by_title(target_window)
            if matched_hwnd:
                hwnd = matched_hwnd
                win_info = get_window_info_for_hwnd(matched_hwnd)

        if not hwnd:
            return [], win_info

        is_web = self._is_web_or_electron_window(win_info)
        eff_depth = max(int(max_depth), 12 if is_web else 7)
        eff_max = max(int(max_elements), 180)
        deadline = time.monotonic() + self._budget_sec

        try:
            elements = self._collect_via_com(
                hwnd,
                win_info,
                max_depth=eff_depth,
                max_elements=eff_max,
                deadline=deadline,
            )

            interactive_count = self._count_interactive(elements)
            if interactive_count <= 4 and time.monotonic() < deadline - 0.02:
                enriched = self._enrich_via_uiautomation(
                    hwnd,
                    win_info,
                    max_depth=eff_depth,
                    max_elements=eff_max,
                    deadline=deadline,
                )
                if enriched:
                    elements = self._merge_unique_elements(elements, enriched, eff_max)
                    interactive_count = self._count_interactive(elements)

            target_low = _fold_text(target_window)
            wants_taskbar = any(k in target_low for k in ("taskbar", "gorev cubugu", "tray", "start", "baslat"))
            if (interactive_count <= 6 or wants_taskbar) and time.monotonic() < deadline - 0.02:
                try:
                    tray_hwnd = int(ctypes.windll.user32.FindWindowW("Shell_TrayWnd", None) or 0)
                    if tray_hwnd and tray_hwnd != hwnd:
                        tray_info = get_window_info_for_hwnd(tray_hwnd)
                        tray_elements = self._collect_via_com(
                            tray_hwnd,
                            tray_info,
                            max_depth=6,
                            max_elements=60,
                            deadline=deadline,
                        )
                        if tray_elements:
                            elements = self._merge_unique_elements(elements, tray_elements, eff_max)
                except Exception:
                    pass

            return elements, win_info
        except Exception:
            if self._fallback is not None and self._fallback.is_available():
                return self._fallback.get_foreground_elements(
                    target_window=target_window,
                    max_depth=max_depth,
                    max_elements=max_elements,
                )
            return [], win_info

    def _enrich_via_uiautomation(
        self,
        hwnd: int,
        win_info: dict[str, Any],
        max_depth: int,
        max_elements: int,
        deadline: float,
    ) -> list[UIElementRef]:
        """Optional uiautomation/comtypes deep web-tree enrichment; falls back cleanly on COMError."""
        try:
            import uiautomation as uia  # type: ignore
        except Exception:
            return []

        results: list[UIElementRef] = []
        try:
            with uia.UIAutomationInitializerInThread():
                root = uia.ControlFromHandle(hwnd)
                if root is None:
                    return []
                proc_name = str(win_info.get("process_name") or "")
                win_title = str(win_info.get("title") or "")
                queue: collections.deque[tuple[Any, int]] = collections.deque([(root, 0)])

                while queue and len(results) < max_elements:
                    if time.monotonic() >= deadline:
                        break
                    cur, depth = queue.popleft()
                    try:
                        if depth > 0:
                            ct_raw = str(getattr(cur, "ControlTypeName", "") or "")
                            if ct_raw.endswith("Control") and len(ct_raw) > 7:
                                ct_name = ct_raw[:-7]
                            else:
                                ct_name = ct_raw or "Custom"
                            name = str(getattr(cur, "Name", "") or "").strip()
                            aid = str(getattr(cur, "AutomationId", "") or "").strip()
                            cls = str(getattr(cur, "ClassName", "") or "").strip()
                            is_enabled = bool(getattr(cur, "IsEnabled", True))
                            is_offscreen = bool(getattr(cur, "IsOffscreen", False))
                            rc = getattr(cur, "BoundingRectangle", None)
                            rect_obj: TargetRect | None = None
                            if rc is not None:
                                left = int(getattr(rc, "left", 0))
                                top = int(getattr(rc, "top", 0))
                                right = int(getattr(rc, "right", 0))
                                bottom = int(getattr(rc, "bottom", 0))
                                if right > left and bottom > top:
                                    rect_obj = TargetRect(x=left, y=top, width=right - left, height=bottom - top)

                            if (ct_name in _INTERACTIVE_CONTROL_TYPES or name or aid) and not is_offscreen:
                                results.append(
                                    UIElementRef(
                                        name=name,
                                        automation_id=aid,
                                        control_type=ct_name,
                                        rect=rect_obj,
                                        is_enabled=is_enabled,
                                        is_offscreen=is_offscreen,
                                        process_name=proc_name,
                                        window_title=win_title,
                                        class_name=cls,
                                    )
                                )

                        if depth < max_depth and len(results) < max_elements and time.monotonic() < deadline:
                            child = cur.GetFirstChildControl()
                            sg = 0
                            while child is not None and sg < 120:
                                if time.monotonic() >= deadline:
                                    break
                                sg += 1
                                queue.append((child, depth + 1))
                                child = child.GetNextSiblingControl()
                    except Exception:
                        continue
        except Exception:
            return results
        return results

    def _collect_via_com(
        self,
        hwnd: int,
        win_info: dict[str, Any],
        max_depth: int,
        max_elements: int,
        deadline: float | None = None,
    ) -> list[UIElementRef]:
        ole32 = ctypes.windll.ole32
        oleaut32 = ctypes.windll.oleaut32

        hr_init = ole32.CoInitializeEx(None, 0)  # COINIT_MULTITHREADED
        should_uninit = hr_init in (0, 1)  # S_OK or S_FALSE

        uia = ctypes.c_void_p()
        walker = ctypes.c_void_p()
        root = ctypes.c_void_p()
        results: list[UIElementRef] = []

        try:
            clsid = _make_guid(self._CLSID_CUIAUTOMATION)
            iid = _make_guid(self._IID_IUIAUTOMATION)
            hr = ole32.CoCreateInstance(ctypes.byref(clsid), None, 1, ctypes.byref(iid), ctypes.byref(uia))
            if hr != 0 or not uia.value:
                raise RuntimeError(f"CoCreateInstance UIA failed: {hex(hr & 0xFFFFFFFF)}")

            elem_from_hwnd = _vtbl_fn(uia, 6, ctypes.c_long, wintypes.HWND, ctypes.POINTER(ctypes.c_void_p))
            hr_root = elem_from_hwnd(uia, wintypes.HWND(hwnd), ctypes.byref(root))
            if hr_root != 0 or not root.value:
                return []

            get_walker = _vtbl_fn(uia, 14, ctypes.c_long, ctypes.POINTER(ctypes.c_void_p))
            hr_w = get_walker(uia, ctypes.byref(walker))
            if hr_w != 0 or not walker.value:
                return []

            first_child_fn = _vtbl_fn(walker, 4, ctypes.c_long, ctypes.c_void_p, ctypes.POINTER(ctypes.c_void_p))
            next_sibling_fn = _vtbl_fn(walker, 6, ctypes.c_long, ctypes.c_void_p, ctypes.POINTER(ctypes.c_void_p))

            def _read_bstr(elem: ctypes.c_void_p, vtbl_idx: int) -> str:
                fn = _vtbl_fn(elem, vtbl_idx, ctypes.c_long, ctypes.POINTER(ctypes.c_void_p))
                bstr = ctypes.c_void_p()
                if fn(elem, ctypes.byref(bstr)) == 0 and bstr.value:
                    try:
                        return (ctypes.wstring_at(bstr) or "").strip()
                    finally:
                        oleaut32.SysFreeString(bstr)
                return ""

            def _read_element(elem: ctypes.c_void_p) -> UIElementRef:
                ct_fn = _vtbl_fn(elem, 21, ctypes.c_long, ctypes.POINTER(ctypes.c_int))
                ct_val = ctypes.c_int(0)
                ct_fn(elem, ctypes.byref(ct_val))
                ct_name = _UIA_CONTROL_TYPE_NAMES.get(ct_val.value, f"Control_{ct_val.value}")

                en_fn = _vtbl_fn(elem, 28, ctypes.c_long, ctypes.POINTER(wintypes.BOOL))
                en_val = wintypes.BOOL(True)
                en_fn(elem, ctypes.byref(en_val))

                off_fn = _vtbl_fn(elem, 38, ctypes.c_long, ctypes.POINTER(wintypes.BOOL))
                off_val = wintypes.BOOL(False)
                off_fn(elem, ctypes.byref(off_val))

                rc_fn = _vtbl_fn(elem, 43, ctypes.c_long, ctypes.POINTER(wintypes.RECT))
                rc = wintypes.RECT()
                rect_obj: TargetRect | None = None
                if rc_fn(elem, ctypes.byref(rc)) == 0:
                    w = int(rc.right) - int(rc.left)
                    h = int(rc.bottom) - int(rc.top)
                    rect_obj = TargetRect(x=int(rc.left), y=int(rc.top), width=w, height=h)

                is_offscreen = bool(off_val.value)
                has_area = rect_obj is not None and rect_obj.is_valid()
                if (is_offscreen or not has_area) and ct_name not in _INTERACTIVE_CONTROL_TYPES:
                    return UIElementRef(
                        name="",
                        automation_id="",
                        control_type=ct_name,
                        rect=rect_obj,
                        is_enabled=bool(en_val.value),
                        is_offscreen=is_offscreen,
                        process_name=str(win_info.get("process_name") or ""),
                        window_title=str(win_info.get("title") or ""),
                        class_name="",
                    )

                return UIElementRef(
                    name=_read_bstr(elem, 23),
                    automation_id=_read_bstr(elem, 29),
                    control_type=ct_name,
                    rect=rect_obj,
                    is_enabled=bool(en_val.value),
                    is_offscreen=is_offscreen,
                    process_name=str(win_info.get("process_name") or ""),
                    window_title=str(win_info.get("title") or ""),
                    class_name=_read_bstr(elem, 30),
                )

            # BFS traversal bounded by max_depth, max_elements, and wall-clock deadline
            queue: collections.deque[tuple[ctypes.c_void_p, int]] = collections.deque([(root, 0)])
            root = ctypes.c_void_p()  # ownership moved to queue

            while queue and len(results) < max_elements:
                if deadline is not None and time.monotonic() >= deadline:
                    break
                cur, depth = queue.popleft()
                try:
                    if depth > 0:
                        ref = _read_element(cur)
                        if ref.control_type in _INTERACTIVE_CONTROL_TYPES or ref.name or ref.automation_id:
                            results.append(ref)

                    if (
                        depth < max_depth
                        and len(results) < max_elements
                        and (deadline is None or time.monotonic() < deadline)
                    ):
                        child = ctypes.c_void_p()
                        if first_child_fn(walker, cur, ctypes.byref(child)) == 0 and child.value:
                            cur_child = child
                            sibling_guard = 0
                            while cur_child.value and sibling_guard < 120:
                                sibling_guard += 1
                                queue.append((cur_child, depth + 1))
                                nxt = ctypes.c_void_p()
                                if next_sibling_fn(walker, cur_child, ctypes.byref(nxt)) == 0 and nxt.value:
                                    cur_child = nxt
                                else:
                                    break
                finally:
                    _com_release(cur)

            for leftover, _ in queue:
                _com_release(leftover)
            return results
        finally:
            _com_release(root)
            _com_release(walker)
            _com_release(uia)
            if should_uninit:
                try:
                    ole32.CoUninitialize()
                except Exception:
                    pass


class PowerShellUIAProvider:
    """Fallback UIA provider using System.Windows.Automation via PowerShell."""

    def is_available(self) -> bool:
        return sys.platform == "win32"

    def get_foreground_elements(
        self,
        target_window: str = "",
        max_depth: int = 6,
        max_elements: int = 90,
    ) -> tuple[list[UIElementRef], dict[str, Any]]:
        win_info = get_foreground_window_info()
        hwnd = int(win_info.get("hwnd") or 0)
        if target_window:
            matched_hwnd = _find_window_by_title(target_window)
            if matched_hwnd:
                hwnd = matched_hwnd
                win_info = get_window_info_for_hwnd(matched_hwnd)
        if not hwnd:
            return [], win_info

        ps_script = f"""
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes
$root = [System.Windows.Automation.AutomationElement]::FromHandle([IntPtr]{hwnd})
if (-not $root) {{ '[]'; exit 0 }}
$walker = [System.Windows.Automation.TreeWalker]::ControlViewWalker
$q = New-Object System.Collections.Queue
$q.Enqueue(@($root, 0))
$out = New-Object System.Collections.ArrayList
while ($q.Count -gt 0 -and $out.Count -lt {int(max_elements)}) {{
  $pair = $q.Dequeue()
  $el = $pair[0]; $d = $pair[1]
  if ($d -gt 0) {{
    try {{
      $c = $el.Current
      $r = $c.BoundingRectangle
      if (-not [double]::IsInfinity($r.Width) -and -not [double]::IsInfinity($r.Height)) {{
        [void]$out.Add(@{{
          name = $c.Name
          automation_id = $c.AutomationId
          control_type = ($c.ControlType.ProgrammaticName -replace '^ControlType\\.', '')
          x = [int][Math]::Round($r.X)
          y = [int][Math]::Round($r.Y)
          width = [int][Math]::Round($r.Width)
          height = [int][Math]::Round($r.Height)
          is_enabled = [bool]$c.IsEnabled
          is_offscreen = [bool]$c.IsOffscreen
          class_name = $c.ClassName
        }})
      }}
    }} catch {{}}
  }}
  if ($d -lt {int(max_depth)}) {{
    try {{
      $ch = $walker.GetFirstChild($el)
      $sg = 0
      while ($ch -and $sg -lt 60) {{
        $sg++
        $q.Enqueue(@($ch, $d + 1))
        $ch = $walker.GetNextSibling($ch)
      }}
    }} catch {{}}
  }}
}}
$out | ConvertTo-Json -Compress -Depth 4
"""
        try:
            proc = subprocess.run(
                ["powershell.exe", "-NoProfile", "-NonInteractive", "-Command", ps_script],
                capture_output=True,
                text=True,
                timeout=4.0,
                encoding="utf-8",
                errors="replace",
                creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
            )
            raw = (proc.stdout or "").strip()
            if not raw:
                return [], win_info
            parsed = json.loads(raw)
            items = parsed if isinstance(parsed, list) else [parsed]
            elements: list[UIElementRef] = []
            for item in items:
                if not isinstance(item, dict):
                    continue
                elements.append(
                    UIElementRef(
                        name=str(item.get("name") or ""),
                        automation_id=str(item.get("automation_id") or ""),
                        control_type=str(item.get("control_type") or ""),
                        rect=TargetRect(
                            x=int(item.get("x") or 0),
                            y=int(item.get("y") or 0),
                            width=int(item.get("width") or 0),
                            height=int(item.get("height") or 0),
                        ),
                        is_enabled=bool(item.get("is_enabled", True)),
                        is_offscreen=bool(item.get("is_offscreen", False)),
                        process_name=str(win_info.get("process_name") or ""),
                        window_title=str(win_info.get("title") or ""),
                        class_name=str(item.get("class_name") or ""),
                    )
                )
            return elements, win_info
        except Exception:
            return [], win_info


def is_opaque_or_web_surface(
    window_info: dict[str, Any] | None,
    elements: list[UIElementRef],
) -> bool:
    """Detect surfaces where UIA cannot reliably resolve inner UI elements."""
    info = window_info or {}
    if info.get("is_opaque_surface"):
        return True

    class_name = str(info.get("class_name") or "").lower()
    process_name = str(info.get("process_name") or "").lower()

    if any(marker in class_name for marker in _OPAQUE_CLASS_MARKERS):
        return True

    valid_interactive = [
        el
        for el in elements
        if el.rect is not None
        and el.rect.is_valid()
        and not el.is_offscreen
        and (el.name or el.automation_id)
        and el.control_type in _INTERACTIVE_CONTROL_TYPES
    ]
    if len(valid_interactive) == 0:
        return True

    if process_name in _BROWSER_OR_ELECTRON_PROCS and len(valid_interactive) <= 2:
        return True

    return False


def _score_element(
    el: UIElementRef,
    query: str,
    automation_id: str,
    control_type: str,
) -> float:
    score = 0.0
    folded_query = _fold_text(query)
    folded_name = _fold_text(el.name)
    folded_aid = _fold_text(el.automation_id)
    folded_target_aid = _fold_text(automation_id)
    folded_ct = _fold_text(el.control_type)
    folded_target_ct = _fold_text(control_type)

    if folded_target_aid and folded_aid:
        if folded_aid == folded_target_aid:
            score = max(score, 0.98)
        elif folded_target_aid in folded_aid:
            score = max(score, 0.86)

    if folded_query:
        if folded_name == folded_query or folded_aid == folded_query:
            score = max(score, 0.97)
        elif folded_name and (folded_query in folded_name or folded_name in folded_query):
            ratio = min(len(folded_query), len(folded_name)) / max(len(folded_query), len(folded_name))
            score = max(score, 0.78 + 0.16 * ratio)
        elif folded_name:
            sim = difflib.SequenceMatcher(None, folded_query, folded_name).ratio()
            q_tokens = set(folded_query.split())
            n_tokens = set(folded_name.split())
            overlap = len(q_tokens & n_tokens) / max(1, len(q_tokens))
            combined = max(sim, 0.55 * sim + 0.45 * overlap)
            score = max(score, combined)

    if folded_target_ct:
        if folded_ct == folded_target_ct:
            if score > 0:
                score = min(1.0, score + 0.06)
            elif not folded_query and not folded_target_aid:
                score = 0.76
        elif score > 0:
            score *= 0.85

    if el.control_type in _INTERACTIVE_CONTROL_TYPES and score > 0:
        score = min(1.0, score + 0.02)

    return score


class UIALocator:
    """High-level UIA control resolver returning canonical physical-pixel coordinates."""

    def __init__(
        self,
        provider: UIAProvider | None = None,
        screen_bounds_fn: Callable[[], ScreenBounds] | None = None,
        min_confidence: float = 0.75,
    ) -> None:
        self.provider: UIAProvider = provider or WindowsUIAProvider(fallback_provider=PowerShellUIAProvider())
        self.screen_bounds_fn: Callable[[], ScreenBounds] = screen_bounds_fn or get_virtual_screen_bounds
        self.min_confidence = float(min_confidence)

    def inspect(self, target_window: str = "") -> tuple[list[UIElementRef], dict[str, Any]]:
        if not self.provider.is_available():
            return [], {"hwnd": 0, "title": "", "class_name": "", "process_name": ""}
        return self.provider.get_foreground_elements(target_window=target_window)

    def locate(
        self,
        query: str = "",
        automation_id: str = "",
        control_type: str = "",
        target_window: str = "",
        elements_cache: list[UIElementRef] | None = None,
        window_info_cache: dict[str, Any] | None = None,
    ) -> LocatorResult:
        if not query and not automation_id and not control_type:
            return LocatorResult(found=False, strategy=LocateStrategy.UIA.value, reason="Empty UIA query")

        if elements_cache is not None:
            elements = elements_cache
            win_info = window_info_cache or {}
        else:
            elements, win_info = self.inspect(target_window=target_window)

        if not elements:
            return LocatorResult(
                found=False,
                strategy=LocateStrategy.UIA.value,
                reason="No UIA elements returned for window",
            )

        bounds = self.screen_bounds_fn()
        best_el: UIElementRef | None = None
        best_score = 0.0

        for el in elements:
            if not el.is_enabled or el.is_offscreen:
                continue
            if el.rect is None or not el.rect.is_valid():
                continue
            if not bounds.intersects_rect(el.rect):
                continue

            score = _score_element(el, query=query, automation_id=automation_id, control_type=control_type)
            if score > best_score:
                best_score = score
                best_el = el

        if best_el is None or best_el.rect is None or best_score < self.min_confidence:
            reason = (
                "Opaque/web surface or no matching visible UIA control"
                if is_opaque_or_web_surface(win_info, elements)
                else "No matching visible UIA control above confidence threshold"
            )
            return LocatorResult(
                found=False,
                strategy=LocateStrategy.UIA.value,
                confidence=round(best_score, 3),
                reason=reason,
            )

        clamped_rect = bounds.clamp_rect(best_el.rect)
        center_pt = bounds.clamp_point(clamped_rect.center.x, clamped_rect.center.y)
        return LocatorResult(
            found=True,
            strategy=LocateStrategy.UIA.value,
            rect=clamped_rect,
            point=center_pt,
            label=best_el.name or best_el.automation_id or query,
            confidence=round(best_score, 3),
            element=best_el,
            reason="Matched visible UIA control",
        )
