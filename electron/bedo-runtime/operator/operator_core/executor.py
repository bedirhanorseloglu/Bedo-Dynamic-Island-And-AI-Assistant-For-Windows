"""Desktop action executor with pyautogui.FAILSAFE=False, Win32 ctypes fallbacks, and UIPI checks."""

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

from operator_core.models import ExecutionResult, LocateStrategy, StepAction, TargetPoint
from operator_core.uia_locator import (
    _fold_text,
    ensure_dpi_awareness,
    find_topmost_user_window,
    get_foreground_window_info,
    get_virtual_screen_bounds,
    is_bedo_overlay_hwnd,
    restore_focus_away_from_bedo,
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
    "f1": 0x70,
    "f2": 0x71,
    "f3": 0x72,
    "f4": 0x73,
    "f5": 0x74,
    "f6": 0x75,
    "f7": 0x76,
    "f8": 0x77,
    "f9": 0x78,
    "f10": 0x79,
    "f11": 0x7A,
    "f12": 0x7B,
}
for _c in range(ord("a"), ord("z") + 1):
    _VK_MAP[chr(_c)] = _c - 32  # A..Z virtual key codes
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


def _query_win32_known_folder(rfid_guid: str) -> str:
    if sys.platform != "win32":
        return ""
    try:
        import uuid

        class _GUID(ctypes.Structure):
            _fields_ = [
                ("Data1", wintypes.DWORD),
                ("Data2", wintypes.WORD),
                ("Data3", wintypes.WORD),
                ("Data4", ctypes.c_ubyte * 8),
            ]

        guid = _GUID()
        ctypes.memmove(ctypes.byref(guid), uuid.UUID(rfid_guid).bytes_le, 16)
        shell32 = ctypes.windll.shell32
        ole32 = ctypes.windll.ole32
        out_ptr = ctypes.c_wchar_p()
        hr = shell32.SHGetKnownFolderPath(ctypes.byref(guid), 0, 0, ctypes.byref(out_ptr))
        if hr == 0 and out_ptr.value:
            try:
                resolved = str(out_ptr.value).strip()
                if resolved and os.path.isdir(resolved):
                    return resolved
            finally:
                ole32.CoTaskMemFree(out_ptr)
    except Exception:
        pass
    return ""


_KNOWN_FOLDERS_CACHE: dict[str, str] | None = None


def get_known_user_folders() -> dict[str, str]:
    """Resolve real Windows Desktop, Documents, and Downloads paths (OneDrive-aware)."""
    global _KNOWN_FOLDERS_CACHE
    if _KNOWN_FOLDERS_CACHE is not None:
        return dict(_KNOWN_FOLDERS_CACHE)

    home = os.path.expanduser("~")
    onedrive = (
        os.environ.get("OneDrive")
        or os.environ.get("OneDriveConsumer")
        or os.environ.get("OneDriveCommercial")
        or ""
    ).strip()

    def _pick(guid: str, candidates: list[str]) -> str:
        win_path = _query_win32_known_folder(guid)
        if win_path:
            return win_path
        for c in candidates:
            if c and os.path.isdir(c):
                return c
        return candidates[-1] if candidates else home

    desktop = _pick(
        "B4BFCC3A-DB2C-424C-B029-7FE99A87C641",
        [
            os.path.join(onedrive, "Masaüstü") if onedrive else "",
            os.path.join(onedrive, "Desktop") if onedrive else "",
            os.path.join(home, "OneDrive", "Masaüstü"),
            os.path.join(home, "OneDrive", "Desktop"),
            os.path.join(home, "Masaüstü"),
            os.path.join(home, "Desktop"),
        ],
    )
    documents = _pick(
        "FDD39AD0-238F-46AF-ADB4-6C85480369C7",
        [
            os.path.join(onedrive, "Belgeler") if onedrive else "",
            os.path.join(onedrive, "Documents") if onedrive else "",
            os.path.join(home, "OneDrive", "Belgeler"),
            os.path.join(home, "OneDrive", "Documents"),
            os.path.join(home, "Belgeler"),
            os.path.join(home, "Documents"),
        ],
    )
    downloads = _pick(
        "374DE290-123F-4565-9164-39C4925E467B",
        [
            os.path.join(home, "İndirilenler"),
            os.path.join(home, "Downloads"),
        ],
    )

    _KNOWN_FOLDERS_CACHE = {
        "desktop": desktop,
        "documents": documents,
        "downloads": downloads,
    }
    return dict(_KNOWN_FOLDERS_CACHE)


def resolve_operator_file_path(raw_path: str, base_dir: str | None = None) -> str:
    """Expand ~, %ENV%, and remap virtual Desktop/Documents/Downloads prefixes to real OneDrive/KnownFolder paths."""
    cleaned = str(raw_path or "").strip().strip("\"'")
    if not cleaned:
        return ""

    expanded = os.path.expanduser(os.path.expandvars(cleaned))
    norm = expanded.replace("/", os.sep).replace("\\", os.sep)
    known = get_known_user_folders()
    home = os.path.expanduser("~").replace("/", os.sep).replace("\\", os.sep).rstrip(os.sep)

    alias_prefixes: list[tuple[str, str]] = [
        ("Desktop", known["desktop"]),
        ("Masaüstü", known["desktop"]),
        ("Masaustu", known["desktop"]),
        ("Documents", known["documents"]),
        ("Belgeler", known["documents"]),
        ("Downloads", known["downloads"]),
        ("İndirilenler", known["downloads"]),
        ("Indirilenler", known["downloads"]),
    ]

    low_norm = norm.lower()
    for label, real_folder in alias_prefixes:
        home_cand = f"{home}{os.sep}{label}"
        if low_norm == home_cand.lower() and not os.path.exists(home_cand):
            return real_folder
        prefix_with_sep = (home_cand + os.sep).lower()
        if low_norm.startswith(prefix_with_sep) and not os.path.isdir(home_cand):
            suffix = norm[len(home_cand) + 1 :]
            return os.path.join(real_folder, suffix)
        rel_prefix = (label + os.sep).lower()
        if low_norm == label.lower():
            return real_folder
        if low_norm.startswith(rel_prefix):
            return os.path.join(real_folder, norm[len(label) + 1 :])

    if not os.path.isabs(norm) and base_dir:
        return os.path.abspath(os.path.join(base_dir, norm))
    return os.path.abspath(norm)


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

    def __init__(self, user32: Any = None, kernel32: Any = None, advapi32: Any = None) -> None:
        if user32 is not None:
            self.user32 = user32
        elif sys.platform == "win32":
            self.user32 = ctypes.WinDLL("user32", use_last_error=True)
        else:
            self.user32 = None

        if kernel32 is not None:
            self.kernel32 = kernel32
        elif sys.platform == "win32":
            self.kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)
        else:
            self.kernel32 = None

        if advapi32 is not None:
            self.advapi32 = advapi32
        elif sys.platform == "win32":
            self.advapi32 = ctypes.WinDLL("advapi32", use_last_error=True)
        else:
            self.advapi32 = None

        _configure_win32_dlls(self.user32, self.kernel32, self.advapi32)

    def is_available(self) -> bool:
        return self.user32 is not None

    def check_uipi_blocked(self, point: TargetPoint | None = None) -> bool:
        """Return True if target foreground/point window is elevated and current process is not."""
        if self.user32 is None or self.kernel32 is None or self.advapi32 is None:
            return False
        if _is_current_process_elevated():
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
                err = ctypes.get_last_error()
                return err == ERROR_ACCESS_DENIED
            try:
                token = wintypes.HANDLE()
                ctypes.set_last_error(0)
                if not self.advapi32.OpenProcessToken(hproc, TOKEN_QUERY, ctypes.byref(token)):
                    err = ctypes.get_last_error()
                    return err == ERROR_ACCESS_DENIED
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
        err = ctypes.get_last_error()
        return sent == len(inputs), err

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
        err = ctypes.get_last_error()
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
            d.union.mi = _MOUSEINPUT(
                dx=nx,
                dy=ny,
                mouseData=0,
                dwFlags=down_flag | MOUSEEVENTF_ABSOLUTE | MOUSEEVENTF_VIRTUALDESK,
                time=0,
                dwExtraInfo=0,
            )
            u = _INPUT(type=INPUT_MOUSE)
            u.union.mi = _MOUSEINPUT(
                dx=nx,
                dy=ny,
                mouseData=0,
                dwFlags=up_flag | MOUSEEVENTF_ABSOLUTE | MOUSEEVENTF_VIRTUALDESK,
                time=0,
                dwExtraInfo=0,
            )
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
        d.union.mi = _MOUSEINPUT(
            dx=nx0,
            dy=ny0,
            mouseData=0,
            dwFlags=down_flag | MOUSEEVENTF_ABSOLUTE | MOUSEEVENTF_VIRTUALDESK,
            time=0,
            dwExtraInfo=0,
        )
        ok_d, err_d = self._send_inputs([d])
        if not ok_d:
            return False, err_d
        total_steps = max(2, int(steps))
        for i in range(1, total_steps + 1):
            t = i / float(total_steps)
            ix = int(round(start_x + (end_x - start_x) * t))
            iy = int(round(start_y + (end_y - start_y) * t))
            self.move_cursor(ix, iy)
            time.sleep(0.008)
        nx1, ny1 = self._to_virtual_desktop_coords(end_x, end_y)
        u = _INPUT(type=INPUT_MOUSE)
        u.union.mi = _MOUSEINPUT(
            dx=nx1,
            dy=ny1,
            mouseData=0,
            dwFlags=up_flag | MOUSEEVENTF_ABSOLUTE | MOUSEEVENTF_VIRTUALDESK,
            time=0,
            dwExtraInfo=0,
        )
        return self._send_inputs([u])

    def scroll(self, clicks: int, horizontal: bool = False) -> tuple[bool, int]:
        inp = _INPUT(type=INPUT_MOUSE)
        flag = MOUSEEVENTF_HWHEEL if horizontal else MOUSEEVENTF_WHEEL
        delta = int(clicks)
        # Normalize small click units to Win32 WHEEL_DELTA (120) if caller passed small step count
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
            u.union.ki = _KEYBDINPUT(
                wVk=0, wScan=code, dwFlags=KEYEVENTF_UNICODE | KEYEVENTF_KEYUP, time=0, dwExtraInfo=0
            )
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
        d.union.mi = _MOUSEINPUT(
            dx=nx0,
            dy=ny0,
            mouseData=0,
            dwFlags=down_flag | MOUSEEVENTF_ABSOLUTE | MOUSEEVENTF_VIRTUALDESK,
            time=0,
            dwExtraInfo=0,
        )
        ok_d, err_d = self._send_inputs([d])
        if not ok_d:
            return False, err_d
        total_steps = max(2, int(steps))
        for i in range(1, total_steps + 1):
            t = i / float(total_steps)
            ix = int(round(start_x + (end_x - start_x) * t))
            iy = int(round(start_y + (end_y - start_y) * t))
            self.move_cursor(ix, iy)
            time.sleep(0.008)
        nx1, ny1 = self._to_virtual_desktop_coords(end_x, end_y)
        u = _INPUT(type=INPUT_MOUSE)
        u.union.mi = _MOUSEINPUT(
            dx=nx1,
            dy=ny1,
            mouseData=0,
            dwFlags=up_flag | MOUSEEVENTF_ABSOLUTE | MOUSEEVENTF_VIRTUALDESK,
            time=0,
            dwExtraInfo=0,
        )
        return self._send_inputs([u])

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
    """Executes desktop steps via pyautogui (FAILSAFE=False) + Win32 ctypes fallbacks."""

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
                webbrowser.open(url)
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

        if act in (
            "delete_file",
            "modify_file",
            "write_file",
            "append_file",
            "overwrite_file",
            "move_file",
            "rename_file",
            "read_file",
            "list_dir",
            "create_folder",
        ) and (action.path or act == "list_dir"):
            return self._run_file_action(act, action)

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
                ok,
                err,
                f"Dragged from ({pt.x}, {pt.y}) to ({to_pt.x}, {to_pt.y}).",
                to_pt,
                action,
                language,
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
                if not ok_c and err_c == ERROR_ACCESS_DENIED:
                    return self._wrap_input_result(False, err_c, "", pt, action, language)
                if abort_event is not None and abort_event.wait(0.05):
                    return ExecutionResult(ok=False, message="Aborted before typing.")
            else:
                self._ensure_real_target_focus_and_cursor(move_cursor_off_overlay=False)
            if action.clear_first:
                self._hotkey(["ctrl", "a"])
                time.sleep(0.015)
                self._press_key("backspace")
                time.sleep(0.015)
            ok, err = self._type_text(action.text)
            if ok and action.press_enter:
                if abort_event is not None and abort_event.wait(0.03):
                    return ExecutionResult(ok=False, message="Aborted before pressing Enter.")
                if abort_event is None:
                    time.sleep(0.025)
                self._press_key("enter")
            suffix = " and pressed Enter." if (ok and action.press_enter) else "."
            return self._wrap_input_result(ok, err, f"Typed text into target{suffix}", pt, action, language)

        if act == "press_key":
            self._ensure_real_target_focus_and_cursor(move_cursor_off_overlay=False)
            key = str(action.keys or action.text or "").strip().lower()
            ok, err = self._press_key(key)
            return self._wrap_input_result(ok, err, f"Pressed key '{key}'.", pt, action, language)

        if act == "hotkey":
            self._ensure_real_target_focus_and_cursor(move_cursor_off_overlay=False)
            parts = [p.strip().lower() for p in str(action.keys or "").replace("-", "+").split("+") if p.strip()]
            ok, err = self._hotkey(parts)
            return self._wrap_input_result(ok, err, f"Applied hotkey {'+'.join(parts)}.", pt, action, language)

        # If a gated critical UI action (e.g., send_message / payment_submit) carries point or keys:
        if pt is not None:
            ok, err = self._click_at(pt.x, pt.y, button="left", clicks=1)
            return self._wrap_input_result(ok, err, f"Executed {act} click at ({pt.x}, {pt.y}).", pt, action, language)
        if action.keys:
            parts = [p.strip().lower() for p in action.keys.replace("-", "+").split("+") if p.strip()]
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
        # Save previous clipboard text so Operator typing does not destroy user's clipboard
        prev_clip: str | None = None
        if isinstance(self.win32.user32, ctypes.CDLL):
            if pyperclip is not None:
                try:
                    prev_clip = pyperclip.paste()
                except Exception:
                    prev_clip = None
            if prev_clip is None:
                prev_clip = self.win32.get_clipboard()

        # Prefer clipboard paste for full Unicode/Turkish character fidelity, fallback to SendInput KEYEVENTF_UNICODE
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
        if sys.platform != "win32":
            return
        if not inspect.isbuiltin(getattr(os, "startfile", None)):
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

        # Multi-layer Windows fallback (Start Menu .lnk, Registry App Paths, UWP AppsFolder, OneDrive KnownFolders)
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
        raw_input_path = action.path or ("Desktop" if act == "list_dir" else "")
        path = resolve_operator_file_path(raw_input_path)
        if not path:
            return ExecutionResult(ok=False, message="Missing file path.")
        try:
            if act == "list_dir":
                if not os.path.isdir(path):
                    return ExecutionResult(ok=False, message=f"Directory not found: {path}")
                entries = sorted(os.listdir(path))[:60]
                formatted = [
                    f"[DIR] {name}" if os.path.isdir(os.path.join(path, name)) else name
                    for name in entries
                ]
                listing = ", ".join(formatted) if formatted else "(empty directory)"
                return ExecutionResult(ok=True, message=f"Directory '{path}': {listing}")

            if act == "read_file":
                if not os.path.isfile(path):
                    return ExecutionResult(ok=False, message=f"File not found: {path}")
                content = ""
                for enc in ("utf-8", "utf-8-sig", "cp1254", "latin-1"):
                    try:
                        with open(path, "r", encoding=enc) as fh:
                            content = fh.read(3500)
                        break
                    except UnicodeDecodeError:
                        continue
                return ExecutionResult(ok=True, message=f"Read '{path}': {content}")

            if act == "create_folder":
                os.makedirs(path, exist_ok=True)
                return ExecutionResult(ok=True, message=f"Created folder: {path}")

            if act == "delete_file":
                if os.path.isdir(path):
                    shutil.rmtree(path)
                elif os.path.exists(path):
                    os.remove(path)
                else:
                    return ExecutionResult(ok=False, message=f"Path not found: {path}")
                return ExecutionResult(ok=True, message=f"Deleted: {path}")

            if act == "append_file":
                os.makedirs(os.path.dirname(path) or ".", exist_ok=True)
                needs_newline = False
                if os.path.isfile(path) and os.path.getsize(path) > 0 and not str(action.text).startswith("\n"):
                    try:
                        with open(path, "rb") as chk:
                            chk.seek(-1, os.SEEK_END)
                            needs_newline = chk.read(1) not in (b"\n", b"\r")
                    except Exception:
                        needs_newline = False
                with open(path, "a", encoding="utf-8") as fh:
                    if needs_newline:
                        fh.write("\n")
                    fh.write(action.text)
                return ExecutionResult(ok=True, message=f"Appended to file: {path}")

            if act in ("modify_file", "write_file", "overwrite_file"):
                os.makedirs(os.path.dirname(path) or ".", exist_ok=True)
                with open(path, "w", encoding="utf-8") as fh:
                    fh.write(action.text)
                return ExecutionResult(ok=True, message=f"Wrote file: {path}")

            if act in ("move_file", "rename_file"):
                raw_dest = str(action.detail or action.text or "").strip()
                if not raw_dest:
                    return ExecutionResult(ok=False, message="Missing destination path.")
                dest = resolve_operator_file_path(raw_dest, base_dir=os.path.dirname(path))
                os.makedirs(os.path.dirname(dest) or ".", exist_ok=True)
                shutil.move(path, dest)
                return ExecutionResult(ok=True, message=f"Moved '{path}' to '{dest}'.")
        except Exception as exc:
            return ExecutionResult(ok=False, message=f"File operation failed: {exc}")
        return ExecutionResult(ok=False, message=f"Unhandled file action: {act}")
