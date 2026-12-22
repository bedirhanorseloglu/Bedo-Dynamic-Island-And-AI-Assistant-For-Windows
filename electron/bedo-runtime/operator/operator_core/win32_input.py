"""Native Win32 ctypes input & UIPI elevation boundary driver for Bedo Operator."""

from __future__ import annotations

import ctypes
from ctypes import wintypes
import sys
import time
from typing import Any, Callable

from operator_core.models import TargetPoint
from operator_core.uia_locator import (
    _fold_text,
    ensure_dpi_awareness,
    find_topmost_user_window,
    get_virtual_screen_bounds,
    is_bedo_overlay_hwnd,
)

INPUT_MOUSE = 0
INPUT_KEYBOARD = 1

MOUSEEVENTF_MOVE = 0x0001
MOUSEEVENTF_LEFTDOWN = 0x0002
MOUSEEVENTF_LEFTUP = 0x0004
MOUSEEVENTF_RIGHTDOWN = 0x0008
MOUSEEVENTF_RIGHTUP = 0x0010
MOUSEEVENTF_WHEEL = 0x0800
MOUSEEVENTF_HWHEEL = 0x01000
MOUSEEVENTF_VIRTUALDESK = 0x4000
MOUSEEVENTF_ABSOLUTE = 0x8000

KEYEVENTF_KEYUP = 0x0002
KEYEVENTF_UNICODE = 0x0004

CF_UNICODETEXT = 13
GMEM_MOVEABLE = 0x0002
PROCESS_QUERY_LIMITED_INFORMATION = 0x1000
TOKEN_QUERY = 0x0008
TokenElevation = 20
ERROR_ACCESS_DENIED = 5
SW_RESTORE = 9

_VK_MAP: dict[str, int] = {
    "backspace": 0x08,
    "tab": 0x09,
    "enter": 0x0D,
    "return": 0x0D,
    "shift": 0x10,
    "lshift": 0x10,
    "rshift": 0x10,
    "ctrl": 0x11,
    "control": 0x11,
    "lctrl": 0x11,
    "rctrl": 0x11,
    "alt": 0x12,
    "lalt": 0x12,
    "ralt": 0x12,
    "pause": 0x13,
    "capslock": 0x14,
    "escape": 0x1B,
    "esc": 0x1B,
    "space": 0x20,
    "pageup": 0x21,
    "pagedown": 0x22,
    "end": 0x23,
    "home": 0x24,
    "left": 0x25,
    "up": 0x26,
    "right": 0x27,
    "down": 0x28,
    "insert": 0x2D,
    "delete": 0x2E,
    "del": 0x2E,
    "win": 0x5B,
    "lwin": 0x5B,
    "winleft": 0x5B,
    "windows": 0x5B,
    "super": 0x5B,
    "meta": 0x5B,
    "cmd": 0x5B,
    "rwin": 0x5C,
    "winright": 0x5C,
    "apps": 0x5D,
    "numlock": 0x90,
    "scrolllock": 0x91,
    "volumemute": 0xAD,
    "volumedown": 0xAE,
    "volumeup": 0xAF,
    "nexttrack": 0xB0,
    "prevtrack": 0xB1,
    "playpause": 0xB3,
    "+": 0xBB,
    "plus": 0xBB,
    "=": 0xBB,
    "-": 0xBD,
    "minus": 0xBD,
    **{f"f{i}": 0x6F + i for i in range(1, 13)},
}
for _c in range(ord("a"), ord("z") + 1):
    _VK_MAP[chr(_c)] = _c - 32
for _d in range(10):
    _VK_MAP[str(_d)] = 0x30 + _d


class _MOUSEINPUT(ctypes.Structure):
    _fields_ = [
        ("dx", wintypes.LONG),
        ("dy", wintypes.LONG),
        ("mouseData", wintypes.DWORD),
        ("dwFlags", wintypes.DWORD),
        ("time", wintypes.DWORD),
        ("dwExtraInfo", ctypes.c_size_t),
    ]


class _KEYBDINPUT(ctypes.Structure):
    _fields_ = [
        ("wVk", wintypes.WORD),
        ("wScan", wintypes.WORD),
        ("dwFlags", wintypes.DWORD),
        ("time", wintypes.DWORD),
        ("dwExtraInfo", ctypes.c_size_t),
    ]


class _HARDWAREINPUT(ctypes.Structure):
    _fields_ = [
        ("uMsg", wintypes.DWORD),
        ("wParamL", wintypes.WORD),
        ("wParamH", wintypes.WORD),
    ]


class _INPUT_UNION(ctypes.Union):
    _fields_ = [
        ("mi", _MOUSEINPUT),
        ("ki", _KEYBDINPUT),
        ("hi", _HARDWAREINPUT),
    ]


class _INPUT(ctypes.Structure):
    _fields_ = [
        ("type", wintypes.DWORD),
        ("union", _INPUT_UNION),
    ]


def uipi_error_message(language: str = "tr") -> str:
    if str(language or "tr").lower().startswith("en"):
        return (
            "Cannot control an elevated (Administrator) window without matching privileges. "
            "Run Bedo as administrator or switch to a standard window."
        )
    return (
        "Yönetici (Administrator) yetkisiyle çalışan pencereye müdahale edilemiyor. "
        "Bedo'yu yönetici olarak çalıştırın veya standart yetkili bir pencereye geçin."
    )


def _configure_win32_dlls(user32: Any, kernel32: Any, advapi32: Any) -> None:
    """Configure explicit 64-bit argtypes/restype on real Win32 WinDLL handles."""
    if isinstance(kernel32, ctypes.CDLL):
        kernel32.GetCurrentProcess.argtypes = []
        kernel32.GetCurrentProcess.restype = wintypes.HANDLE
        kernel32.OpenProcess.argtypes = [wintypes.DWORD, wintypes.BOOL, wintypes.DWORD]
        kernel32.OpenProcess.restype = wintypes.HANDLE
        kernel32.CloseHandle.argtypes = [wintypes.HANDLE]
        kernel32.CloseHandle.restype = wintypes.BOOL
        kernel32.GlobalAlloc.argtypes = [wintypes.UINT, ctypes.c_size_t]
        kernel32.GlobalAlloc.restype = wintypes.HGLOBAL
        kernel32.GlobalLock.argtypes = [wintypes.HGLOBAL]
        kernel32.GlobalLock.restype = wintypes.LPVOID
        kernel32.GlobalUnlock.argtypes = [wintypes.HGLOBAL]
        kernel32.GlobalUnlock.restype = wintypes.BOOL
        kernel32.GlobalFree.argtypes = [wintypes.HGLOBAL]
        kernel32.GlobalFree.restype = wintypes.HGLOBAL
        if hasattr(kernel32, "GetCurrentThreadId"):
            kernel32.GetCurrentThreadId.argtypes = []
            kernel32.GetCurrentThreadId.restype = wintypes.DWORD

    if isinstance(advapi32, ctypes.CDLL):
        advapi32.OpenProcessToken.argtypes = [
            wintypes.HANDLE,
            wintypes.DWORD,
            ctypes.POINTER(wintypes.HANDLE),
        ]
        advapi32.OpenProcessToken.restype = wintypes.BOOL
        advapi32.GetTokenInformation.argtypes = [
            wintypes.HANDLE,
            ctypes.c_int,
            wintypes.LPVOID,
            wintypes.DWORD,
            ctypes.POINTER(wintypes.DWORD),
        ]
        advapi32.GetTokenInformation.restype = wintypes.BOOL

    if isinstance(user32, ctypes.CDLL):
        user32.GetForegroundWindow.argtypes = []
        user32.GetForegroundWindow.restype = wintypes.HWND
        user32.WindowFromPoint.argtypes = [wintypes.POINT]
        user32.WindowFromPoint.restype = wintypes.HWND
        user32.GetWindowThreadProcessId.argtypes = [wintypes.HWND, ctypes.POINTER(wintypes.DWORD)]
        user32.GetWindowThreadProcessId.restype = wintypes.DWORD
        user32.SetCursorPos.argtypes = [ctypes.c_int, ctypes.c_int]
        user32.SetCursorPos.restype = wintypes.BOOL
        user32.SendInput.argtypes = [wintypes.UINT, ctypes.POINTER(_INPUT), ctypes.c_int]
        user32.SendInput.restype = wintypes.UINT
        user32.OpenClipboard.argtypes = [wintypes.HWND]
        user32.OpenClipboard.restype = wintypes.BOOL
        user32.CloseClipboard.argtypes = []
        user32.CloseClipboard.restype = wintypes.BOOL
        user32.EmptyClipboard.argtypes = []
        user32.EmptyClipboard.restype = wintypes.BOOL
        user32.SetClipboardData.argtypes = [wintypes.UINT, wintypes.HANDLE]
        user32.SetClipboardData.restype = wintypes.HANDLE
        if hasattr(user32, "GetClipboardData"):
            user32.GetClipboardData.argtypes = [wintypes.UINT]
            user32.GetClipboardData.restype = wintypes.HANDLE
        if hasattr(user32, "GetCursorPos"):
            user32.GetCursorPos.argtypes = [ctypes.POINTER(wintypes.POINT)]
            user32.GetCursorPos.restype = wintypes.BOOL
        if hasattr(user32, "GetWindowRect"):
            user32.GetWindowRect.argtypes = [wintypes.HWND, ctypes.POINTER(wintypes.RECT)]
            user32.GetWindowRect.restype = wintypes.BOOL
        user32.ShowWindow.argtypes = [wintypes.HWND, ctypes.c_int]
        user32.ShowWindow.restype = wintypes.BOOL
        user32.SetForegroundWindow.argtypes = [wintypes.HWND]
        user32.SetForegroundWindow.restype = wintypes.BOOL
        if hasattr(user32, "IsIconic"):
            user32.IsIconic.argtypes = [wintypes.HWND]
            user32.IsIconic.restype = wintypes.BOOL
        if hasattr(user32, "AllowSetForegroundWindow"):
            user32.AllowSetForegroundWindow.argtypes = [wintypes.DWORD]
            user32.AllowSetForegroundWindow.restype = wintypes.BOOL
        if hasattr(user32, "AttachThreadInput"):
            user32.AttachThreadInput.argtypes = [wintypes.DWORD, wintypes.DWORD, wintypes.BOOL]
            user32.AttachThreadInput.restype = wintypes.BOOL
        if hasattr(user32, "BringWindowToTop"):
            user32.BringWindowToTop.argtypes = [wintypes.HWND]
            user32.BringWindowToTop.restype = wintypes.BOOL


def _is_current_process_elevated() -> bool:
    if sys.platform != "win32":
        return False
    try:
        advapi32 = ctypes.WinDLL("advapi32", use_last_error=True)
        kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)
        _configure_win32_dlls(None, kernel32, advapi32)
        token = wintypes.HANDLE()
        if not advapi32.OpenProcessToken(kernel32.GetCurrentProcess(), TOKEN_QUERY, ctypes.byref(token)):
            return False
        try:
            elev = wintypes.DWORD(0)
            ret_len = wintypes.DWORD(0)
            if advapi32.GetTokenInformation(
                token, TokenElevation, ctypes.byref(elev), ctypes.sizeof(elev), ctypes.byref(ret_len)
            ):
                return bool(elev.value)
        finally:
            kernel32.CloseHandle(token)
    except Exception:
        pass
    return False


class Win32InputDriver:
    """Native Win32 ctypes input & UIPI inspection driver (test-injectable)."""

    def __init__(
        self,
        user32: Any = None,
        kernel32: Any = None,
        advapi32: Any = None,
        is_elevated_fn: Callable[[], bool] | None = None,
    ) -> None:
        self.user32 = user32 if user32 is not None else (ctypes.WinDLL("user32", use_last_error=True) if sys.platform == "win32" else None)
        self.kernel32 = kernel32 if kernel32 is not None else (ctypes.WinDLL("kernel32", use_last_error=True) if sys.platform == "win32" else None)
        self.advapi32 = advapi32 if advapi32 is not None else (ctypes.WinDLL("advapi32", use_last_error=True) if sys.platform == "win32" else None)
        self._is_elevated_fn = is_elevated_fn
        _configure_win32_dlls(self.user32, self.kernel32, self.advapi32)

    def is_available(self) -> bool:
        return self.user32 is not None

    def _check_self_elevated(self) -> bool:
        if self._is_elevated_fn is not None:
            return bool(self._is_elevated_fn())
        # Respect mock.patch("operator_core.executor._is_current_process_elevated") in unit tests
        exec_mod = sys.modules.get("operator_core.executor")
        fn = getattr(exec_mod, "_is_current_process_elevated", _is_current_process_elevated)
        return bool(fn())

    def check_uipi_blocked(self, point: TargetPoint | None = None) -> bool:
        """Return True if target foreground/point window is elevated and current process is not."""
        if self.user32 is None or self.kernel32 is None or self.advapi32 is None:
            return False
        if self._check_self_elevated():
            return False

        try:
            is_real_win32 = isinstance(self.user32, ctypes.CDLL)
            hwnd = 0
            if point is not None and hasattr(self.user32, "WindowFromPoint"):
                pt = wintypes.POINT(int(point.x), int(point.y))
                cand_hwnd = int(self.user32.WindowFromPoint(pt) or 0)
                if cand_hwnd and not (is_real_win32 and is_bedo_overlay_hwnd(cand_hwnd)):
                    hwnd = cand_hwnd
            if not hwnd and hasattr(self.user32, "GetForegroundWindow"):
                cand_fg = int(self.user32.GetForegroundWindow() or 0)
                if is_real_win32 and cand_fg and is_bedo_overlay_hwnd(cand_fg):
                    hwnd = int(find_topmost_user_window() or 0)
                else:
                    hwnd = cand_fg
            if not hwnd:
                return False

            pid = wintypes.DWORD(0)
            self.user32.GetWindowThreadProcessId(wintypes.HWND(hwnd), ctypes.byref(pid))
            if not pid.value:
                return False

            ctypes.set_last_error(0)
            hproc = self.kernel32.OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, False, pid.value)
            if not hproc:
                return ctypes.get_last_error() == ERROR_ACCESS_DENIED
            try:
                token = wintypes.HANDLE()
                ctypes.set_last_error(0)
                if not self.advapi32.OpenProcessToken(hproc, TOKEN_QUERY, ctypes.byref(token)):
                    return ctypes.get_last_error() == ERROR_ACCESS_DENIED
                try:
                    elev = wintypes.DWORD(0)
                    ret_len = wintypes.DWORD(0)
                    if self.advapi32.GetTokenInformation(
                        token, TokenElevation, ctypes.byref(elev), ctypes.sizeof(elev), ctypes.byref(ret_len)
                    ):
                        return bool(elev.value)
                finally:
                    self.kernel32.CloseHandle(token)
            finally:
                self.kernel32.CloseHandle(hproc)
        except Exception:
            return False
        return False

    def _send_inputs(self, inputs: list[_INPUT]) -> tuple[bool, int]:
        if self.user32 is None or not inputs:
            return False, 0
        arr = (_INPUT * len(inputs))(*inputs)
        ctypes.set_last_error(0)
        sent = int(self.user32.SendInput(len(inputs), arr, ctypes.sizeof(_INPUT)))
        return sent == len(inputs), ctypes.get_last_error()

    @staticmethod
    def _to_virtual_desktop_coords(px: int, py: int) -> tuple[int, int]:
        bounds = get_virtual_screen_bounds()
        vw = max(2, int(bounds.width))
        vh = max(2, int(bounds.height))
        nx = int(round(((int(px) - int(bounds.x)) * 65535.0) / float(vw - 1)))
        ny = int(round(((int(py) - int(bounds.y)) * 65535.0) / float(vh - 1)))
        return max(0, min(65535, nx)), max(0, min(65535, ny))

    def move_cursor(self, px: int, py: int) -> tuple[bool, int]:
        if self.user32 is None:
            return False, 0
        ensure_dpi_awareness()
        ctypes.set_last_error(0)
        ok = bool(self.user32.SetCursorPos(int(px), int(py)))
        if ok:
            return True, 0
        nx, ny = self._to_virtual_desktop_coords(px, py)
        inp = _INPUT(type=INPUT_MOUSE)
        inp.union.mi = _MOUSEINPUT(
            dx=nx,
            dy=ny,
            mouseData=0,
            dwFlags=MOUSEEVENTF_MOVE | MOUSEEVENTF_ABSOLUTE | MOUSEEVENTF_VIRTUALDESK,
            time=0,
            dwExtraInfo=0,
        )
        return self._send_inputs([inp])

    def click(self, px: int, py: int, button: str = "left", clicks: int = 1) -> tuple[bool, int]:
        ok, err = self.move_cursor(px, py)
        if not ok and err == ERROR_ACCESS_DENIED:
            return False, err
        down_flag = MOUSEEVENTF_RIGHTDOWN if button == "right" else MOUSEEVENTF_LEFTDOWN
        up_flag = MOUSEEVENTF_RIGHTUP if button == "right" else MOUSEEVENTF_LEFTUP
        nx, ny = self._to_virtual_desktop_coords(px, py)
        inputs: list[_INPUT] = []
        for _ in range(max(1, clicks)):
            d = _INPUT(type=INPUT_MOUSE)
            d.union.mi = _MOUSEINPUT(dx=nx, dy=ny, mouseData=0, dwFlags=down_flag | MOUSEEVENTF_ABSOLUTE | MOUSEEVENTF_VIRTUALDESK, time=0, dwExtraInfo=0)
            u = _INPUT(type=INPUT_MOUSE)
            u.union.mi = _MOUSEINPUT(dx=nx, dy=ny, mouseData=0, dwFlags=up_flag | MOUSEEVENTF_ABSOLUTE | MOUSEEVENTF_VIRTUALDESK, time=0, dwExtraInfo=0)
            inputs.extend([d, u])
        return self._send_inputs(inputs)

    def drag(
        self,
        start_x: int,
        start_y: int,
        end_x: int,
        end_y: int,
        button: str = "left",
        steps: int = 10,
    ) -> tuple[bool, int]:
        ok, err = self.move_cursor(start_x, start_y)
        if not ok and err == ERROR_ACCESS_DENIED:
            return False, err
        down_flag = MOUSEEVENTF_RIGHTDOWN if button == "right" else MOUSEEVENTF_LEFTDOWN
        up_flag = MOUSEEVENTF_RIGHTUP if button == "right" else MOUSEEVENTF_LEFTUP
        nx0, ny0 = self._to_virtual_desktop_coords(start_x, start_y)
        d = _INPUT(type=INPUT_MOUSE)
        d.union.mi = _MOUSEINPUT(dx=nx0, dy=ny0, mouseData=0, dwFlags=down_flag | MOUSEEVENTF_ABSOLUTE | MOUSEEVENTF_VIRTUALDESK, time=0, dwExtraInfo=0)
        ok_d, err_d = self._send_inputs([d])
        if not ok_d:
            return False, err_d
        total_steps = max(2, int(steps))
        for i in range(1, total_steps + 1):
            t = i / float(total_steps)
            self.move_cursor(int(round(start_x + (end_x - start_x) * t)), int(round(start_y + (end_y - start_y) * t)))
            time.sleep(0.008)
        nx1, ny1 = self._to_virtual_desktop_coords(end_x, end_y)
        u = _INPUT(type=INPUT_MOUSE)
        u.union.mi = _MOUSEINPUT(dx=nx1, dy=ny1, mouseData=0, dwFlags=up_flag | MOUSEEVENTF_ABSOLUTE | MOUSEEVENTF_VIRTUALDESK, time=0, dwExtraInfo=0)
        return self._send_inputs([u])

    def scroll(self, clicks: int, horizontal: bool = False) -> tuple[bool, int]:
        inp = _INPUT(type=INPUT_MOUSE)
        flag = MOUSEEVENTF_HWHEEL if horizontal else MOUSEEVENTF_WHEEL
        delta = int(clicks)
        if abs(delta) < 30 and delta != 0:
            delta *= 120
        inp.union.mi = _MOUSEINPUT(
            dx=0,
            dy=0,
            mouseData=ctypes.c_ulong(delta & 0xFFFFFFFF).value,
            dwFlags=flag,
            time=0,
            dwExtraInfo=0,
        )
        return self._send_inputs([inp])

    def press_key(self, key: str) -> tuple[bool, int]:
        vk = _VK_MAP.get(str(key or "").strip().lower())
        if not vk:
            return False, 0
        down = _INPUT(type=INPUT_KEYBOARD)
        down.union.ki = _KEYBDINPUT(wVk=vk, wScan=0, dwFlags=0, time=0, dwExtraInfo=0)
        up = _INPUT(type=INPUT_KEYBOARD)
        up.union.ki = _KEYBDINPUT(wVk=vk, wScan=0, dwFlags=KEYEVENTF_KEYUP, time=0, dwExtraInfo=0)
        return self._send_inputs([down, up])

    def hotkey(self, keys: list[str]) -> tuple[bool, int]:
        vks: list[int] = []
        for k in keys:
            vk = _VK_MAP.get(str(k or "").strip().lower())
            if not vk:
                return False, 0
            vks.append(vk)
        inputs: list[_INPUT] = []
        for vk in vks:
            d = _INPUT(type=INPUT_KEYBOARD)
            d.union.ki = _KEYBDINPUT(wVk=vk, wScan=0, dwFlags=0, time=0, dwExtraInfo=0)
            inputs.append(d)
        for vk in reversed(vks):
            u = _INPUT(type=INPUT_KEYBOARD)
            u.union.ki = _KEYBDINPUT(wVk=vk, wScan=0, dwFlags=KEYEVENTF_KEYUP, time=0, dwExtraInfo=0)
            inputs.append(u)
        return self._send_inputs(inputs)

    def type_unicode(self, text: str) -> tuple[bool, int]:
        if not text:
            return True, 0
        inputs: list[_INPUT] = []
        for ch in text:
            code = ord(ch)
            d = _INPUT(type=INPUT_KEYBOARD)
            d.union.ki = _KEYBDINPUT(wVk=0, wScan=code, dwFlags=KEYEVENTF_UNICODE, time=0, dwExtraInfo=0)
            u = _INPUT(type=INPUT_KEYBOARD)
            u.union.ki = _KEYBDINPUT(wVk=0, wScan=code, dwFlags=KEYEVENTF_UNICODE | KEYEVENTF_KEYUP, time=0, dwExtraInfo=0)
            inputs.extend([d, u])
        return self._send_inputs(inputs)

    def get_clipboard(self) -> str | None:
        if self.user32 is None or self.kernel32 is None or not isinstance(self.user32, ctypes.CDLL):
            return None
        try:
            if not self.user32.OpenClipboard(0):
                return None
            try:
                hdata = self.user32.GetClipboardData(CF_UNICODETEXT)
                if not hdata:
                    return None
                ptr = self.kernel32.GlobalLock(hdata)
                if not ptr:
                    return None
                try:
                    return ctypes.wstring_at(ptr)
                finally:
                    self.kernel32.GlobalUnlock(hdata)
            finally:
                self.user32.CloseClipboard()
        except Exception:
            return None

    def set_clipboard(self, text: str) -> bool:
        if self.user32 is None or self.kernel32 is None:
            return False
        try:
            data = (text + "\0").encode("utf-16-le")
            if not self.user32.OpenClipboard(0):
                return False
            try:
                self.user32.EmptyClipboard()
                hmem = self.kernel32.GlobalAlloc(GMEM_MOVEABLE, len(data))
                if not hmem:
                    return False
                ptr = self.kernel32.GlobalLock(hmem)
                if not ptr:
                    if hasattr(self.kernel32, "GlobalFree"):
                        self.kernel32.GlobalFree(hmem)
                    return False
                try:
                    ctypes.memmove(ptr, data, len(data))
                finally:
                    self.kernel32.GlobalUnlock(hmem)
                res = self.user32.SetClipboardData(CF_UNICODETEXT, hmem)
                if not res:
                    if hasattr(self.kernel32, "GlobalFree"):
                        self.kernel32.GlobalFree(hmem)
                    return False
                return True
            finally:
                self.user32.CloseClipboard()
        except Exception:
            return False

    def focus_window_by_title(self, title_query: str) -> bool:
        if self.user32 is None or not title_query:
            return False
        needle = _fold_text(title_query)
        if not needle:
            return False
        target_hwnd = 0
        EnumWindowsProc = ctypes.WINFUNCTYPE(wintypes.BOOL, wintypes.HWND, wintypes.LPARAM)

        def _cb(hwnd: int, _lp: int) -> bool:
            nonlocal target_hwnd
            if not self.user32.IsWindowVisible(hwnd):
                return True
            length = self.user32.GetWindowTextLengthW(hwnd)
            if length <= 0:
                return True
            buf = ctypes.create_unicode_buffer(length + 1)
            self.user32.GetWindowTextW(hwnd, buf, length + 1)
            if needle in _fold_text(buf.value):
                target_hwnd = int(hwnd)
                return False
            return True

        cb = EnumWindowsProc(_cb)
        self.user32.EnumWindows(cb, 0)
        if not target_hwnd:
            return False

        hwnd_arg = wintypes.HWND(target_hwnd)
        try:
            if hasattr(self.user32, "IsIconic") and self.user32.IsIconic(hwnd_arg):
                self.user32.ShowWindow(hwnd_arg, SW_RESTORE)
        except Exception:
            self.user32.ShowWindow(hwnd_arg, SW_RESTORE)

        try:
            if hasattr(self.user32, "AllowSetForegroundWindow"):
                self.user32.AllowSetForegroundWindow(wintypes.DWORD(0xFFFFFFFF))
        except Exception:
            pass

        fg_tid = 0
        cur_tid = 0
        attached = False
        try:
            if (
                hasattr(self.user32, "GetForegroundWindow")
                and hasattr(self.user32, "GetWindowThreadProcessId")
                and hasattr(self.user32, "AttachThreadInput")
                and self.kernel32 is not None
                and hasattr(self.kernel32, "GetCurrentThreadId")
            ):
                fg_hwnd = int(self.user32.GetForegroundWindow() or 0)
                if fg_hwnd and fg_hwnd != target_hwnd:
                    fg_tid = int(self.user32.GetWindowThreadProcessId(wintypes.HWND(fg_hwnd), None) or 0)
                    cur_tid = int(self.kernel32.GetCurrentThreadId() or 0)
                    if fg_tid and cur_tid and fg_tid != cur_tid:
                        attached = bool(self.user32.AttachThreadInput(cur_tid, fg_tid, True))
        except Exception:
            attached = False

        try:
            if hasattr(self.user32, "BringWindowToTop"):
                try:
                    self.user32.BringWindowToTop(hwnd_arg)
                except Exception:
                    pass
            ok = bool(self.user32.SetForegroundWindow(hwnd_arg))
            if not ok:
                self.user32.ShowWindow(hwnd_arg, SW_RESTORE)
                ok = bool(self.user32.SetForegroundWindow(hwnd_arg))
            return ok
        finally:
            if attached and fg_tid and cur_tid and hasattr(self.user32, "AttachThreadInput"):
                try:
                    self.user32.AttachThreadInput(cur_tid, fg_tid, False)
                except Exception:
                    pass
