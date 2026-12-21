"""Local OCR element extraction (RapidOCR ONNX Runtime + optional WinRT fallback)."""

from __future__ import annotations

import difflib
import io
import json
import os
import subprocess
import sys
import tempfile
import threading
from typing import Any

from operator_core.models import (
    LocateStrategy,
    LocatorResult,
    ScreenBounds,
    ScreenCapture,
    TargetRect,
    UIElementRef,
)
from operator_core.uia_locator import _fold_text, get_virtual_screen_bounds

_ENGINE_LOCK = threading.Lock()
_INFERENCE_LOCK = threading.Lock()
_SHARED_RAPIDOCR_ENGINE: Any = None
_RAPIDOCR_FAILED = False
_MAX_OCR_IMAGE_WIDTH = 1152


def _get_shared_rapidocr_engine() -> Any:
    global _SHARED_RAPIDOCR_ENGINE, _RAPIDOCR_FAILED
    if _SHARED_RAPIDOCR_ENGINE is not None:
        return _SHARED_RAPIDOCR_ENGINE
    if _RAPIDOCR_FAILED:
        return None
    with _ENGINE_LOCK:
        if _SHARED_RAPIDOCR_ENGINE is not None:
            return _SHARED_RAPIDOCR_ENGINE
        if _RAPIDOCR_FAILED:
            return None
        try:
            from rapidocr_onnxruntime import RapidOCR  # type: ignore

            _SHARED_RAPIDOCR_ENGINE = RapidOCR()
            return _SHARED_RAPIDOCR_ENGINE
        except Exception:
            _RAPIDOCR_FAILED = True
            return None


def _has_rapidocr() -> bool:
    try:
        import rapidocr_onnxruntime  # type: ignore  # noqa: F401
        return True
    except Exception:
        return False


def _looks_like_encoded_image(data: bytes) -> bool:
    if not data or len(data) < 12:
        return False
    return (
        data.startswith(b"\xff\xd8\xff")  # JPEG
        or data.startswith(b"\x89PNG\r\n\x1a\n")  # PNG
        or data.startswith(b"BM")  # BMP
        or data.startswith(b"RIFF")  # WEBP
    )


def _run_winrt_ocr(image_bytes: bytes) -> list[tuple[float, float, float, float, str, float]]:
    """Optional Windows.Media.Ocr PowerShell fallback returning (x0, y0, x1, y1, text, conf)."""
    if sys.platform != "win32" or not _looks_like_encoded_image(image_bytes):
        return []
    tmp_path = ""
    try:
        fd, tmp_path = tempfile.mkstemp(prefix="bedo_ocr_", suffix=".png")
        with os.fdopen(fd, "wb") as fh:
            fh.write(image_bytes)
        ps_script = f"""
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Runtime.WindowsRuntime
[void][Windows.Storage.StorageFile, Windows.Storage, ContentType=WindowsRuntime]
[void][Windows.Graphics.Imaging.BitmapDecoder, Windows.Graphics, ContentType=WindowsRuntime]
[void][Windows.Media.Ocr.OcrEngine, Windows.Foundation, ContentType=WindowsRuntime]
function Await($WinRtTask, $ResultType) {{
  $asTask = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {{ $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' }})[0]
  $netTask = $asTask.MakeGenericMethod($ResultType).Invoke($null, @($WinRtTask))
  $netTask.Wait(3000) | Out-Null
  return $netTask.Result
}}
$file = Await ([Windows.Storage.StorageFile]::GetFileFromPathAsync('{tmp_path.replace("'", "''")}')) ([Windows.Storage.StorageFile])
$stream = Await ($file.OpenAsync([Windows.Storage.FileAccessMode]::Read)) ([Windows.Storage.Streams.IRandomAccessStream])
$decoder = Await ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($stream)) ([Windows.Graphics.Imaging.BitmapDecoder])
$bmp = Await ($decoder.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])
$engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages()
if (-not $engine) {{ '[]'; exit 0 }}
$res = Await ($engine.RecognizeAsync($bmp)) ([Windows.Media.Ocr.OcrResult])
$out = @()
foreach ($line in $res.Lines) {{
  foreach ($w in $line.Words) {{
    $r = $w.BoundingRect
    $out += @{{ text = $w.Text; x = $r.X; y = $r.Y; w = $r.Width; h = $r.Height }}
  }}
}}
$out | ConvertTo-Json -Compress
"""
        proc = subprocess.run(
            ["powershell.exe", "-NoProfile", "-NonInteractive", "-Command", ps_script],
            capture_output=True,
            text=True,
            timeout=3.5,
            encoding="utf-8",
            errors="replace",
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        )
        raw = (proc.stdout or "").strip()
        if not raw:
            return []
        parsed = json.loads(raw)
        items = parsed if isinstance(parsed, list) else [parsed]
        out: list[tuple[float, float, float, float, str, float]] = []
        for item in items:
            if not isinstance(item, dict):
                continue
            txt = str(item.get("text") or "").strip()
            if not txt:
                continue
            x0 = float(item.get("x") or 0.0)
            y0 = float(item.get("y") or 0.0)
            w = float(item.get("w") or 0.0)
            h = float(item.get("h") or 0.0)
            if w > 0.0 and h > 0.0:
                out.append((x0, y0, x0 + w, y0 + h, txt, 0.85))
        return out
    except Exception:
        return []
    finally:
        if tmp_path and os.path.exists(tmp_path):
            try:
                os.remove(tmp_path)
            except Exception:
                pass


class LocalOCRProvider:
    """Thread-safe local OCR provider mapping screenshot detections to physical screen coords."""

    def __init__(
        self,
        engine: Any = None,
        min_confidence: float = 0.55,
        enable_winrt_fallback: bool = True,
    ) -> None:
        self._custom_engine = engine
        self.min_confidence = float(min_confidence)
        self.enable_winrt_fallback = bool(enable_winrt_fallback)

    def is_available(self) -> bool:
        if self._custom_engine is not None:
            return True
        if _has_rapidocr():
            return True
        return bool(self.enable_winrt_fallback and sys.platform == "win32")

    def _get_engine(self) -> Any:
        if self._custom_engine is not None:
            return self._custom_engine
        return _get_shared_rapidocr_engine()

    @staticmethod
    def _image_box_to_physical_rect(
        x_min: float,
        y_min: float,
        x_max: float,
        y_max: float,
        capture: ScreenCapture,
        bounds: ScreenBounds,
    ) -> TargetRect | None:
        if x_max <= x_min or y_max <= y_min:
            return None
        sx = float(capture.scale_x or 1.0)
        sy = float(capture.scale_y or 1.0)
        ox = int(capture.offset_x or 0)
        oy = int(capture.offset_y or 0)

        x_phys = ox + round(x_min * sx)
        y_phys = oy + round(y_min * sy)
        right_phys = ox + round(x_max * sx)
        bottom_phys = oy + round(y_max * sy)

        w_phys = max(1, right_phys - x_phys)
        h_phys = max(1, bottom_phys - y_phys)
        raw_rect = TargetRect(x=x_phys, y=y_phys, width=w_phys, height=h_phys)
        return bounds.clamp_rect(raw_rect)

    def extract_elements(
        self,
        capture: ScreenCapture | None,
        bounds: ScreenBounds | None = None,
        min_confidence: float | None = None,
    ) -> list[UIElementRef]:
        if capture is None or not capture.image_bytes:
            return []

        eff_bounds = bounds or get_virtual_screen_bounds()
        threshold = self.min_confidence if min_confidence is None else float(min_confidence)

        detections: list[tuple[float, float, float, float, str, float]] = []
        engine = self._get_engine()
        if engine is not None:
            try:
                ocr_bytes = capture.image_bytes
                downscale_factor = 1.0
                if self._custom_engine is None and _looks_like_encoded_image(ocr_bytes):
                    try:
                        from PIL import Image  # type: ignore
                        with Image.open(io.BytesIO(ocr_bytes)) as pil_img:
                            w, h = pil_img.size
                            if w > _MAX_OCR_IMAGE_WIDTH and h > 0:
                                ratio = _MAX_OCR_IMAGE_WIDTH / float(w)
                                nw = max(1, int(round(w * ratio)))
                                nh = max(1, int(round(h * ratio)))
                                resample = getattr(Image, "Resampling", Image).BILINEAR
                                small = pil_img.convert("RGB").resize((nw, nh), resample)
                                buf = io.BytesIO()
                                small.save(buf, format="JPEG", quality=82)
                                ocr_bytes = buf.getvalue()
                                downscale_factor = float(w) / float(nw)
                    except Exception:
                        ocr_bytes = capture.image_bytes
                        downscale_factor = 1.0

                with _INFERENCE_LOCK:
                    raw_result, _ = engine(ocr_bytes)
                for row in raw_result or []:
                    if not isinstance(row, (list, tuple)) or len(row) < 3:
                        continue
                    box, text_raw, score_raw = row[0], row[1], row[2]
                    text = str(text_raw or "").strip()
                    if not text:
                        continue
                    try:
                        conf = float(score_raw)
                    except (TypeError, ValueError):
                        conf = 0.0
                    if conf < threshold:
                        continue
                    if not isinstance(box, (list, tuple)) or len(box) < 4:
                        continue
                    xs = [float(pt[0]) * downscale_factor for pt in box if isinstance(pt, (list, tuple)) and len(pt) >= 2]
                    ys = [float(pt[1]) * downscale_factor for pt in box if isinstance(pt, (list, tuple)) and len(pt) >= 2]
                    if not xs or not ys:
                        continue
                    detections.append((min(xs), min(ys), max(xs), max(ys), text, conf))
            except Exception:
                detections = []
        elif self.enable_winrt_fallback and sys.platform == "win32":
            detections = [
                det for det in _run_winrt_ocr(capture.image_bytes) if det[5] >= threshold
            ]

        elements: list[UIElementRef] = []
        for x0, y0, x1, y1, text, _conf in detections:
            rect = self._image_box_to_physical_rect(x0, y0, x1, y1, capture, eff_bounds)
            if rect is None or not rect.is_valid():
                continue
            elements.append(
                UIElementRef(
                    name=text,
                    automation_id="",
                    control_type="OCRText",
                    rect=rect,
                    is_enabled=True,
                    is_offscreen=False,
                    process_name="",
                    window_title=capture.window_title,
                    class_name="OCRText",
                )
            )
        return elements

    @staticmethod
    def score_text_match(query: str, candidate: str) -> float:
        fq = _fold_text(query)
        fc = _fold_text(candidate)
        if not fq or not fc:
            return 0.0
        if fq == fc:
            return 0.99
        if fq in fc or fc in fq:
            ratio = min(len(fq), len(fc)) / max(len(fq), len(fc))
            return 0.82 + 0.15 * ratio
        sim = difflib.SequenceMatcher(None, fq, fc).ratio()
        q_tokens = set(fq.split())
        c_tokens = set(fc.split())
        overlap = len(q_tokens & c_tokens) / max(1, len(q_tokens))
        return max(sim, 0.55 * sim + 0.45 * overlap)

    def locate_text(
        self,
        query: str,
        ocr_elements: list[UIElementRef] | None,
        bounds: ScreenBounds | None = None,
        min_score: float = 0.84,
    ) -> LocatorResult:
        if not query or not ocr_elements:
            return LocatorResult(found=False, strategy=LocateStrategy.VISION.value, reason="No OCR candidates")
        eff_bounds = bounds or get_virtual_screen_bounds()
        best_el: UIElementRef | None = None
        best_score = 0.0
        for el in ocr_elements:
            if el.rect is None or not el.rect.is_valid() or el.is_offscreen or not el.is_enabled:
                continue
            if not eff_bounds.intersects_rect(el.rect):
                continue
            score = self.score_text_match(query, el.name)
            if score > best_score:
                best_score = score
                best_el = el

        if best_el is None or best_el.rect is None or best_score < float(min_score):
            return LocatorResult(
                found=False,
                strategy=LocateStrategy.VISION.value,
                confidence=round(best_score, 3),
                reason="No OCR match above threshold",
            )

        clamped_rect = eff_bounds.clamp_rect(best_el.rect)
        center_pt = eff_bounds.clamp_point(clamped_rect.center.x, clamped_rect.center.y)
        return LocatorResult(
            found=True,
            strategy=LocateStrategy.VISION.value,
            rect=clamped_rect,
            point=center_pt,
            label=best_el.name or query,
            confidence=round(best_score, 3),
            element=best_el,
            reason="Matched visible text via local OCR",
        )
