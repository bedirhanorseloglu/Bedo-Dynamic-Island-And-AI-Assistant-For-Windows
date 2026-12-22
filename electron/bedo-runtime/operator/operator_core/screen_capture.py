"""Desktop screenshot capture, zoomed crops, and normalized coordinate mapping."""

from __future__ import annotations

import base64
import ctypes
from ctypes import wintypes
import io
import sys
from typing import Any

from operator_core.models import ScreenBounds, ScreenCapture, TargetPoint, TargetRect
from operator_core.uia_locator import (
    ensure_dpi_awareness,
    find_topmost_user_window,
    get_foreground_window_info,
    get_virtual_screen_bounds,
)

try:
    import mss  # type: ignore

    _HAS_MSS = True
except Exception:
    mss = None
    _HAS_MSS = False

try:
    from PIL import Image, ImageGrab  # type: ignore

    _HAS_PIL = True
except Exception:
    Image = None
    ImageGrab = None
    _HAS_PIL = False

MAX_CAPTURE_WIDTH = 1920
MAX_INLINE_BYTES = 4_500_000


def is_vision_capture_available() -> bool:
    return bool(_HAS_PIL or _HAS_MSS or sys.platform == "win32")


def _log_capture_diag(msg: str) -> None:
    try:
        sys.stderr.write(f"[screen-capture] {msg}\n")
        sys.stderr.flush()
    except Exception:
        pass


def _get_active_monitor_bounds(virtual_bounds: ScreenBounds) -> ScreenBounds:
    """Return physical pixel bounds of the monitor containing the foreground window."""
    if sys.platform != "win32":
        return virtual_bounds
    try:
        user32 = ctypes.windll.user32
        hwnd = int(find_topmost_user_window() or user32.GetForegroundWindow() or 0)
        if not hwnd:
            return virtual_bounds
        MONITOR_DEFAULTTONEAREST = 2
        hmon = user32.MonitorFromWindow(wintypes.HWND(hwnd), MONITOR_DEFAULTTONEAREST)
        if not hmon:
            return virtual_bounds

        class MONITORINFO(ctypes.Structure):
            _fields_ = [
                ("cbSize", wintypes.DWORD),
                ("rcMonitor", wintypes.RECT),
                ("rcWork", wintypes.RECT),
                ("dwFlags", wintypes.DWORD),
            ]

        mi = MONITORINFO()
        mi.cbSize = ctypes.sizeof(MONITORINFO)
        if user32.GetMonitorInfoW(hmon, ctypes.byref(mi)):
            rc = mi.rcMonitor
            w = int(rc.right) - int(rc.left)
            h = int(rc.bottom) - int(rc.top)
            if w > 0 and h > 0:
                return ScreenBounds(x=int(rc.left), y=int(rc.top), width=w, height=h)
    except Exception:
        pass
    return virtual_bounds


def _get_foreground_window_center() -> tuple[int, int] | None:
    if sys.platform != "win32":
        return None
    try:
        user32 = ctypes.windll.user32
        hwnd = int(find_topmost_user_window() or user32.GetForegroundWindow() or 0)
        if not hwnd:
            return None
        rc = wintypes.RECT()
        if not user32.GetWindowRect(hwnd, ctypes.byref(rc)):
            return None
        w = int(rc.right) - int(rc.left)
        h = int(rc.bottom) - int(rc.top)
        if w <= 0 or h <= 0:
            return None
        return int(rc.left) + w // 2, int(rc.top) + h // 2
    except Exception:
        return None


def _select_mss_monitor(monitors: list[dict[str, int]], capture_mode: str) -> dict[str, int]:
    if not monitors:
        return {"left": 0, "top": 0, "width": 1920, "height": 1080}
    if capture_mode == "virtual_screen" or len(monitors) == 1:
        return monitors[0]

    center = _get_foreground_window_center()
    if center is not None:
        cx, cy = center
        for mon in monitors[1:]:
            left = int(mon.get("left", 0))
            top = int(mon.get("top", 0))
            width = int(mon.get("width", 0))
            height = int(mon.get("height", 0))
            if left <= cx < left + width and top <= cy < top + height:
                return mon

    return monitors[1] if len(monitors) > 1 else monitors[0]


def _win32_bitblt_capture(bounds: ScreenBounds) -> tuple[bytes, int, int] | None:
    """Capture virtual screen via Win32 GDI BitBlt."""
    if sys.platform != "win32" or not _HAS_PIL:
        return None
    user32 = ctypes.windll.user32
    gdi32 = ctypes.windll.gdi32
    hdc_screen = user32.GetDC(0)
    if not hdc_screen:
        return None
    hdc_mem = gdi32.CreateCompatibleDC(hdc_screen)
    hbm = None
    try:
        w = max(1, int(bounds.width))
        h = max(1, int(bounds.height))
        hbm = gdi32.CreateCompatibleBitmap(hdc_screen, w, h)
        if not hbm:
            return None
        old_obj = gdi32.SelectObject(hdc_mem, hbm)
        SRCCOPY = 0x00CC0020
        CAPTUREBLT = 0x40000000
        ok = gdi32.BitBlt(hdc_mem, 0, 0, w, h, hdc_screen, int(bounds.x), int(bounds.y), SRCCOPY | CAPTUREBLT)
        gdi32.SelectObject(hdc_mem, old_obj)
        if not ok:
            return None

        class BITMAPINFOHEADER(ctypes.Structure):
            _fields_ = [
                ("biSize", wintypes.DWORD),
                ("biWidth", ctypes.c_long),
                ("biHeight", ctypes.c_long),
                ("biPlanes", wintypes.WORD),
                ("biBitCount", wintypes.WORD),
                ("biCompression", wintypes.DWORD),
                ("biSizeImage", wintypes.DWORD),
                ("biXPelsPerMeter", ctypes.c_long),
                ("biYPelsPerMeter", ctypes.c_long),
                ("biClrUsed", wintypes.DWORD),
                ("biClrImportant", wintypes.DWORD),
            ]

        bmi = BITMAPINFOHEADER()
        bmi.biSize = ctypes.sizeof(BITMAPINFOHEADER)
        bmi.biWidth = w
        bmi.biHeight = -h
        bmi.biPlanes = 1
        bmi.biBitCount = 32
        bmi.biCompression = 0
        buf = ctypes.create_string_buffer(w * h * 4)
        lines = gdi32.GetDIBits(hdc_mem, hbm, 0, h, buf, ctypes.byref(bmi), 0)
        if lines <= 0:
            return None
        return buf.raw, w, h
    finally:
        if hbm:
            gdi32.DeleteObject(hbm)
        if hdc_mem:
            gdi32.DeleteDC(hdc_mem)
        user32.ReleaseDC(0, hdc_screen)


def _encode_scaled_pil_image(
    img: Any,
    offset_x: int,
    offset_y: int,
    physical_width: int,
    physical_height: int,
    window_title: str,
    max_width: int = MAX_CAPTURE_WIDTH,
) -> ScreenCapture:
    work = img.convert("RGB") if img.mode not in ("RGB", "L") else img
    cap_w, cap_h = work.size
    if cap_w > max_width:
        ratio = max_width / float(cap_w)
        new_w = max(1, int(round(cap_w * ratio)))
        new_h = max(1, int(round(cap_h * ratio)))
        resample = getattr(Image, "Resampling", Image).LANCZOS
        work = work.resize((new_w, new_h), resample)
        cap_w, cap_h = work.size

    rgb = work.convert("RGB") if work.mode != "RGB" else work
    jpg_buf = io.BytesIO()
    rgb.save(jpg_buf, format="JPEG", quality=88, optimize=False)
    raw_bytes = jpg_buf.getvalue()
    if len(raw_bytes) > MAX_INLINE_BYTES:
        jpg_buf_low = io.BytesIO()
        rgb.save(jpg_buf_low, format="JPEG", quality=72, optimize=False)
        raw_bytes = jpg_buf_low.getvalue()

    return ScreenCapture(
        image_bytes=raw_bytes,
        mime_type="image/jpeg",
        capture_width=int(cap_w),
        capture_height=int(cap_h),
        physical_width=max(1, int(physical_width)),
        physical_height=max(1, int(physical_height)),
        offset_x=int(offset_x),
        offset_y=int(offset_y),
        scale_x=float(physical_width) / float(max(1, cap_w)),
        scale_y=float(physical_height) / float(max(1, cap_h)),
        window_title=window_title,
    )


def capture_screen(
    capture_mode: str = "active_monitor",
    max_width: int = MAX_CAPTURE_WIDTH,
) -> ScreenCapture | None:
    """Capture desktop screenshot in physical pixels and scale cleanly for Vision."""
    ensure_dpi_awareness()
    bounds = get_virtual_screen_bounds()
    target_bounds = _get_active_monitor_bounds(bounds) if capture_mode == "active_monitor" else bounds
    win_info = get_foreground_window_info()
    win_title = str(win_info.get("title") or "")

    if _HAS_MSS and _HAS_PIL:
        try:
            mss_factory = getattr(mss, "MSS", None) or mss.mss
            with mss_factory() as sct:
                mon = _select_mss_monitor(list(sct.monitors), capture_mode)
                shot = sct.grab(mon)
                img = Image.frombytes("RGB", shot.size, shot.bgra, "raw", "BGRX")
                return _encode_scaled_pil_image(
                    img,
                    offset_x=int(mon.get("left", target_bounds.x)),
                    offset_y=int(mon.get("top", target_bounds.y)),
                    physical_width=int(shot.size[0]),
                    physical_height=int(shot.size[1]),
                    window_title=win_title,
                    max_width=max_width,
                )
        except Exception as exc:
            _log_capture_diag(f"mss capture failed, falling back: {exc}")

    if _HAS_PIL and ImageGrab is not None:
        try:
            img = ImageGrab.grab(all_screens=True)
            off_x = bounds.x
            off_y = bounds.y
            if capture_mode == "active_monitor" and (
                target_bounds.x != bounds.x
                or target_bounds.y != bounds.y
                or target_bounds.width != bounds.width
                or target_bounds.height != bounds.height
            ):
                crop_left = max(0, target_bounds.x - bounds.x)
                crop_top = max(0, target_bounds.y - bounds.y)
                crop_right = min(img.size[0], crop_left + target_bounds.width)
                crop_bottom = min(img.size[1], crop_top + target_bounds.height)
                if crop_right > crop_left and crop_bottom > crop_top:
                    img = img.crop((crop_left, crop_top, crop_right, crop_bottom))
                    off_x = bounds.x + crop_left
                    off_y = bounds.y + crop_top
            return _encode_scaled_pil_image(
                img,
                offset_x=off_x,
                offset_y=off_y,
                physical_width=img.size[0],
                physical_height=img.size[1],
                window_title=win_title,
                max_width=max_width,
            )
        except Exception as exc:
            _log_capture_diag(f"ImageGrab capture failed, falling back: {exc}")

    gdi_data = _win32_bitblt_capture(target_bounds)
    if gdi_data is not None and _HAS_PIL:
        raw_bgra, w, h = gdi_data
        img = Image.frombytes("RGB", (w, h), raw_bgra, "raw", "BGRX")
        return _encode_scaled_pil_image(
            img,
            offset_x=target_bounds.x,
            offset_y=target_bounds.y,
            physical_width=w,
            physical_height=h,
            window_title=win_title,
            max_width=max_width,
        )

    return None


def decode_data_url_to_capture(
    raw_data_url: str,
    max_width: int = 1600,
) -> ScreenCapture | None:
    """Decode a data:image/...;base64,... string (or raw base64) into a ScreenCapture."""
    raw = str(raw_data_url or "").strip()
    if not raw:
        return None
    mime_type = "image/jpeg"
    b64_part = raw
    if raw.startswith("data:"):
        comma = raw.find(",")
        if comma == -1:
            return None
        header = raw[5:comma]
        b64_part = raw[comma + 1 :].strip()
        semi = header.find(";")
        cand_mime = (header[:semi] if semi != -1 else header).strip().lower()
        if cand_mime.startswith("image/"):
            mime_type = cand_mime
    try:
        img_bytes = base64.b64decode(b64_part, validate=False)
    except Exception:
        return None
    if not img_bytes:
        return None

    if _HAS_PIL and Image is not None:
        try:
            pil_img = Image.open(io.BytesIO(img_bytes))
            w, h = pil_img.size
            if w > 0 and h > 0:
                return _encode_scaled_pil_image(
                    pil_img,
                    offset_x=0,
                    offset_y=0,
                    physical_width=w,
                    physical_height=h,
                    window_title="user_reference_image",
                    max_width=max_width,
                )
        except Exception:
            pass

    return ScreenCapture(
        image_bytes=img_bytes,
        mime_type=mime_type,
        capture_width=0,
        capture_height=0,
        physical_width=0,
        physical_height=0,
        window_title="user_reference_image",
    )


def crop_zoom_capture(
    capture: ScreenCapture,
    rect: TargetRect,
    pad_ratio: float = 0.75,
    min_crop_size: int = 240,
) -> ScreenCapture | None:
    """Create a zoomed PIL crop around a physical-pixel rect preserving coordinate mapping."""
    if not _HAS_PIL or Image is None or not capture.image_bytes or not rect.is_valid():
        return None
    try:
        img = Image.open(io.BytesIO(capture.image_bytes))
        img_w, img_h = img.size
        if img_w <= 0 or img_h <= 0:
            return None
        sx = float(capture.scale_x or 1.0)
        sy = float(capture.scale_y or 1.0)
        cx_img = (rect.center.x - capture.offset_x) / sx
        cy_img = (rect.center.y - capture.offset_y) / sy
        rw_img = max(16.0, rect.width / sx)
        rh_img = max(16.0, rect.height / sy)

        half_w = max(min_crop_size / 2.0, rw_img * (0.5 + pad_ratio))
        half_h = max(min_crop_size / 2.0, rh_img * (0.5 + pad_ratio))

        left = max(0, int(round(cx_img - half_w)))
        top = max(0, int(round(cy_img - half_h)))
        right = min(img_w, int(round(cx_img + half_w)))
        bottom = min(img_h, int(round(cy_img + half_h)))
        if right - left < 32 or bottom - top < 32:
            return None

        cropped = img.crop((left, top, right, bottom))
        phys_x = capture.offset_x + int(round(left * sx))
        phys_y = capture.offset_y + int(round(top * sy))
        phys_w = max(1, int(round((right - left) * sx)))
        phys_h = max(1, int(round((bottom - top) * sy)))
        return _encode_scaled_pil_image(
            cropped,
            offset_x=phys_x,
            offset_y=phys_y,
            physical_width=phys_w,
            physical_height=phys_h,
            window_title=capture.window_title,
            max_width=MAX_CAPTURE_WIDTH,
        )
    except Exception:
        return None


def map_normalized_to_physical(
    x_norm: float,
    y_norm: float,
    width_norm: float,
    height_norm: float,
    capture: ScreenCapture,
    bounds: ScreenBounds,
) -> tuple[TargetPoint, TargetRect]:
    """Map [0..1000] normalized image coordinates to clamped virtual-screen physical pixels."""
    xn = max(0.0, min(1000.0, float(x_norm)))
    yn = max(0.0, min(1000.0, float(y_norm)))
    wn = max(0.0, min(1000.0, float(width_norm or 0.0)))
    hn = max(0.0, min(1000.0, float(height_norm or 0.0)))

    phys_w = max(1, int(capture.physical_width or bounds.width))
    phys_h = max(1, int(capture.physical_height or bounds.height))

    raw_x = int(capture.offset_x) + round((xn / 1000.0) * phys_w)
    raw_y = int(capture.offset_y) + round((yn / 1000.0) * phys_h)
    point = bounds.clamp_point(raw_x, raw_y)

    if wn > 0.0 and hn > 0.0:
        box_w = max(8, round((wn / 1000.0) * phys_w))
        box_h = max(8, round((hn / 1000.0) * phys_h))
    else:
        box_w = 48
        box_h = 34

    rect_raw = TargetRect(
        x=point.x - box_w // 2,
        y=point.y - box_h // 2,
        width=box_w,
        height=box_h,
    )
    rect = bounds.clamp_rect(rect_raw)
    return point, rect
