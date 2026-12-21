"""Set-of-Mark (SoM) overlay builder combining UIA and local OCR elements."""

from __future__ import annotations

import io
from typing import Any

from operator_core.models import ScreenCapture, UIElementRef
from operator_core.uia_locator import _INTERACTIVE_CONTROL_TYPES
from operator_core.vision_locator import MAX_INLINE_BYTES

try:
    from PIL import Image, ImageDraw, ImageFont  # type: ignore

    _HAS_PIL = True
except Exception:
    Image = None
    ImageDraw = None
    ImageFont = None
    _HAS_PIL = False


def _rect_iou(a: tuple[float, float, float, float], b: tuple[float, float, float, float]) -> float:
    ax0, ay0, ax1, ay1 = a
    bx0, by0, bx1, by1 = b
    ix0 = max(ax0, bx0)
    iy0 = max(ay0, by0)
    ix1 = min(ax1, bx1)
    iy1 = min(ay1, by1)
    if ix1 <= ix0 or iy1 <= iy0:
        return 0.0
    inter = (ix1 - ix0) * (iy1 - iy0)
    area_a = max(0.0, ax1 - ax0) * max(0.0, ay1 - ay0)
    area_b = max(0.0, bx1 - bx0) * max(0.0, by1 - by0)
    union = area_a + area_b - inter
    if union <= 0.0:
        return 0.0
    return inter / union


def _to_capture_box(
    el: UIElementRef,
    capture: ScreenCapture,
    cap_w: int,
    cap_h: int,
) -> tuple[float, float, float, float] | None:
    if el.rect is None or not el.rect.is_valid() or el.is_offscreen or not el.is_enabled:
        return None
    if not (el.name or el.automation_id or el.control_type in _INTERACTIVE_CONTROL_TYPES):
        return None

    sx = float(capture.scale_x or 1.0)
    sy = float(capture.scale_y or 1.0)
    ox = int(capture.offset_x or 0)
    oy = int(capture.offset_y or 0)

    x0 = (el.rect.x - ox) / sx
    y0 = (el.rect.y - oy) / sy
    x1 = (el.rect.right - ox) / sx
    y1 = (el.rect.bottom - oy) / sy

    # Filter out elements completely outside the capture monitor bounds
    if x1 <= 0.0 or y1 <= 0.0 or x0 >= float(cap_w) or y0 >= float(cap_h):
        return None

    cx0 = max(0.0, min(float(cap_w), x0))
    cy0 = max(0.0, min(float(cap_h), y0))
    cx1 = max(0.0, min(float(cap_w), x1))
    cy1 = max(0.0, min(float(cap_h), y1))
    if cx1 - cx0 < 2.0 or cy1 - cy0 < 2.0:
        return None
    # Skip full-screen or oversized non-interactive container panes
    area_ratio = ((cx1 - cx0) * (cy1 - cy0)) / max(1.0, float(cap_w * cap_h))
    if area_ratio > 0.85:
        return None
    if el.control_type in ("Pane", "Group", "Window", "Document", "Custom") and area_ratio > 0.42:
        return None
    return (cx0, cy0, cx1, cy1)


def compute_capture_diff_ratio(
    prev_capture: ScreenCapture | None,
    curr_capture: ScreenCapture | None,
) -> float:
    """Return perceptual normalized pixel diff [0.0..1.0] between two raw captures (<1ms)."""
    if prev_capture is None or curr_capture is None:
        return 1.0
    if not prev_capture.image_bytes or not curr_capture.image_bytes:
        return 1.0
    if prev_capture.image_bytes == curr_capture.image_bytes:
        return 0.0
    if not _HAS_PIL or Image is None:
        return 1.0
    try:
        im_a = Image.open(io.BytesIO(prev_capture.image_bytes)).convert("L").resize((64, 36))
        im_b = Image.open(io.BytesIO(curr_capture.image_bytes)).convert("L").resize((64, 36))
        bytes_a = im_a.tobytes()
        bytes_b = im_b.tobytes()
        if len(bytes_a) != len(bytes_b) or not bytes_a:
            return 1.0
        total_diff = sum(abs(a - b) for a, b in zip(bytes_a, bytes_b))
        return total_diff / float(len(bytes_a) * 255)
    except Exception:
        return 1.0


def build_som_overlay(
    capture: ScreenCapture | None,
    uia_elements: list[UIElementRef],
    ocr_elements: list[UIElementRef],
    max_marks: int = 60,
) -> tuple[ScreenCapture | None, dict[int, UIElementRef]]:
    """Project physical UIA + OCR boxes into capture coords, deduplicate, and draw [1]..[N] marks."""
    if capture is None:
        return None, {}

    cap_w = int(capture.capture_width or 0)
    cap_h = int(capture.capture_height or 0)
    if cap_w <= 0 or cap_h <= 0:
        cap_w = max(1, int(round((capture.physical_width or 1920) / float(capture.scale_x or 1.0))))
        cap_h = max(1, int(round((capture.physical_height or 1080) / float(capture.scale_y or 1.0))))

    # Rank UIA elements before OCR elements so UIA wins deduplication on IoU > 0.65
    uia_interactive: list[tuple[UIElementRef, tuple[float, float, float, float], bool]] = []
    uia_other: list[tuple[UIElementRef, tuple[float, float, float, float], bool]] = []
    for el in uia_elements or []:
        box = _to_capture_box(el, capture, cap_w, cap_h)
        if box is None:
            continue
        if el.control_type in _INTERACTIVE_CONTROL_TYPES and (el.name or el.automation_id):
            uia_interactive.append((el, box, True))
        elif el.name or el.automation_id:
            uia_other.append((el, box, True))

    ocr_items: list[tuple[UIElementRef, tuple[float, float, float, float], bool]] = []
    for el in ocr_elements or []:
        box = _to_capture_box(el, capture, cap_w, cap_h)
        if box is None:
            continue
        ocr_items.append((el, box, False))

    selected: list[tuple[UIElementRef, tuple[float, float, float, float], bool]] = []
    cap_limit = max(1, int(max_marks))

    for el, box, is_uia in (*uia_interactive, *uia_other, *ocr_items):
        if len(selected) >= cap_limit:
            break
        duplicate = False
        for _prev_el, prev_box, prev_is_uia in selected:
            iou = _rect_iou(box, prev_box)
            if prev_is_uia and not is_uia and iou > 0.65:
                duplicate = True
                break
            if prev_is_uia == is_uia and iou > 0.75:
                duplicate = True
                break
        if not duplicate:
            selected.append((el, box, is_uia))

    som_map: dict[int, UIElementRef] = {}
    for idx, (el, _box, _is_uia) in enumerate(selected, start=1):
        som_map[idx] = el

    if not som_map or not _HAS_PIL or Image is None or ImageDraw is None or not capture.image_bytes:
        return capture, som_map

    try:
        base_img = Image.open(io.BytesIO(capture.image_bytes)).convert("RGB")
    except Exception:
        return capture, som_map

    draw = ImageDraw.Draw(base_img)
    font = None
    if ImageFont is not None:
        try:
            font = ImageFont.load_default(size=14)
        except TypeError:
            font = ImageFont.load_default()
        except Exception:
            font = None
    img_w, img_h = base_img.size

    for som_id, (el, box, is_uia) in zip(som_map.keys(), selected):
        x0, y0, x1, y1 = box
        # Subtle high-contrast outline: cyan-blue for UIA, warm amber for OCR
        outline_color = (56, 189, 248) if is_uia else (245, 158, 11)
        badge_bg = (15, 23, 42)
        badge_border = outline_color
        draw.rectangle(
            [int(round(x0)), int(round(y0)), int(round(x1)), int(round(y1))],
            outline=outline_color,
            width=2,
        )

        tag = f"[{som_id}]"
        if font is not None and hasattr(draw, "textbbox"):
            tb = draw.textbbox((0, 0), tag, font=font)
            tw = max(12, tb[2] - tb[0])
            th = max(10, tb[3] - tb[1])
        else:
            tw = len(tag) * 7
            th = 11

        pad_x = 4
        pad_y = 2
        bw = tw + pad_x * 2
        bh = th + pad_y * 2

        bx0 = max(0, min(img_w - bw - 1, int(round(x0))))
        by0 = max(0, int(round(y0)) - bh - 1)
        if by0 < 0:
            by0 = max(0, min(img_h - bh - 1, int(round(y0))))

        draw.rounded_rectangle(
            [bx0, by0, bx0 + bw, by0 + bh],
            radius=4,
            fill=badge_bg,
            outline=badge_border,
            width=1,
        )
        draw.text((bx0 + pad_x, by0 + pad_y - 1), tag, fill=(255, 255, 255), font=font)

    out_buf = io.BytesIO()
    base_img.save(out_buf, format="JPEG", quality=88, optimize=False)
    out_bytes = out_buf.getvalue()
    if len(out_bytes) > MAX_INLINE_BYTES:
        out_buf_low = io.BytesIO()
        base_img.save(out_buf_low, format="JPEG", quality=72, optimize=False)
        out_bytes = out_buf_low.getvalue()

    annotated = ScreenCapture(
        image_bytes=out_bytes,
        mime_type="image/jpeg",
        capture_width=capture.capture_width or img_w,
        capture_height=capture.capture_height or img_h,
        physical_width=capture.physical_width,
        physical_height=capture.physical_height,
        offset_x=capture.offset_x,
        offset_y=capture.offset_y,
        scale_x=capture.scale_x,
        scale_y=capture.scale_y,
        window_title=capture.window_title,
    )
    return annotated, som_map
