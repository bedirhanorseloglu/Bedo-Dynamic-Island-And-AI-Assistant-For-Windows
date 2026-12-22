"""Hybrid UI target resolver: SoM marks -> direct coords -> UIA -> lazy local OCR -> Vision (+ crop-zoom)."""

from __future__ import annotations

import math
from typing import Any

from operator_core.models import (
    LocateStrategy,
    LocatorResult,
    ScreenCapture,
    StepAction,
    TargetPoint,
    TargetRect,
    UIElementRef,
)
from operator_core.ocr_locator import LocalOCRProvider
from operator_core.uia_locator import UIALocator, get_virtual_screen_bounds
from operator_core.vision_locator import (
    VisionLocator,
    crop_zoom_capture,
    map_normalized_to_physical,
)


class HybridLocator:
    """Resolves UI targets via SoM/direct coords -> UIA -> local OCR -> Vision (+ crop-zoom)."""

    def __init__(
        self,
        uia_locator: UIALocator,
        vision_locator: VisionLocator,
        ocr_locator: LocalOCRProvider | None = None,
    ) -> None:
        self.uia_locator = uia_locator
        self.vision_locator = vision_locator
        self.ocr_locator = ocr_locator or LocalOCRProvider()

    def _get_bounds(self):
        fn = getattr(self.uia_locator, "screen_bounds_fn", None) or getattr(
            self.vision_locator, "screen_bounds_fn", None
        )
        if callable(fn):
            return fn()
        return get_virtual_screen_bounds()

    def resolve(
        self,
        action: StepAction,
        provider: str = "gemini",
        language: str = "tr",
        uia_elements: list[UIElementRef] | None = None,
        window_info: dict[str, Any] | None = None,
        capture: ScreenCapture | None = None,
        ocr_elements: list[UIElementRef] | None = None,
        som_map: dict[int, UIElementRef] | None = None,
    ) -> LocatorResult:
        bounds = self._get_bounds()

        if (
            action.to_point is None
            and action.to_x_norm is not None
            and action.to_y_norm is not None
            and capture is not None
        ):
            to_pt, _ = map_normalized_to_physical(
                action.to_x_norm,
                action.to_y_norm,
                0.0,
                0.0,
                capture,
                bounds,
            )
            action.to_point = to_pt

        # 1a. SoM mark resolution
        if action.som_id is not None and som_map and action.som_id in som_map:
            el = som_map[action.som_id]
            if el.rect is not None and el.rect.is_valid():
                clamped_rect = bounds.clamp_rect(el.rect)
                center_pt = bounds.clamp_point(clamped_rect.center.x, clamped_rect.center.y)
                strat = LocateStrategy.VISION.value if el.control_type == "OCRText" else LocateStrategy.UIA.value
                return LocatorResult(
                    found=True,
                    strategy=strat,
                    rect=clamped_rect,
                    point=center_pt,
                    label=el.name or el.automation_id or action.target_query or action.action_type,
                    confidence=0.98,
                    element=el,
                    reason=f"Resolved via SoM mark [{action.som_id}]",
                )

        # 1b. Explicit physical point/rect
        if action.point is not None and action.rect is not None and action.rect.is_valid():
            return LocatorResult(
                found=True,
                strategy=LocateStrategy.DIRECT.value,
                rect=action.rect,
                point=action.point,
                label=action.target_query or action.action_type,
                confidence=1.0,
                reason="Explicit coordinates provided",
            )
        if action.point is not None:
            pt = action.point
            return LocatorResult(
                found=True,
                strategy=LocateStrategy.DIRECT.value,
                rect=TargetRect(x=pt.x - 20, y=pt.y - 20, width=40, height=40),
                point=pt,
                label=action.target_query or action.action_type,
                confidence=1.0,
                reason="Explicit point provided",
            )

        query = action.target_query or action.target_automation_id
        locate_mode = str(action.locate_mode or "auto").strip().lower()

        norm_pt: TargetPoint | None = None
        norm_rect: TargetRect | None = None
        if action.x_norm is not None and action.y_norm is not None and capture is not None:
            norm_pt, norm_rect = map_normalized_to_physical(
                action.x_norm,
                action.y_norm,
                float(action.width_norm or 0.0),
                float(action.height_norm or 0.0),
                capture,
                bounds,
            )

        # 1c. High-precision UIA + local Crop-OCR snapping when planner supplied normalized coords
        if norm_pt is not None and norm_rect is not None:
            if locate_mode != "vision" and (query or action.target_automation_id):
                uia_snap = self.uia_locator.locate(
                    query=action.target_query,
                    automation_id=action.target_automation_id,
                    control_type=action.target_control_type,
                    target_window=action.target_window,
                    elements_cache=uia_elements,
                    window_info_cache=window_info,
                )
                if (
                    uia_snap.found
                    and uia_snap.point is not None
                    and uia_snap.rect is not None
                    and uia_snap.confidence >= 0.88
                    and math.hypot(uia_snap.point.x - norm_pt.x, uia_snap.point.y - norm_pt.y) <= 240.0
                ):
                    return uia_snap

            if (
                locate_mode != "uia"
                and query
                and len(query.strip()) >= 2
                and capture is not None
                and len(capture.image_bytes or b"") > 256
            ):
                patch_rect = bounds.clamp_rect(
                    TargetRect(x=norm_pt.x - 180, y=norm_pt.y - 100, width=360, height=200)
                )
                patch_cap = crop_zoom_capture(capture, patch_rect, pad_ratio=0.15, min_crop_size=180)
                if patch_cap is not None:
                    patch_ocr = self.ocr_locator.extract_elements(patch_cap, bounds=bounds)
                    if patch_ocr:
                        ocr_snap = self.ocr_locator.locate_text(
                            query=query,
                            ocr_elements=patch_ocr,
                            bounds=bounds,
                            min_score=0.86,
                        )
                        if (
                            ocr_snap.found
                            and ocr_snap.point is not None
                            and ocr_snap.rect is not None
                            and math.hypot(ocr_snap.point.x - norm_pt.x, ocr_snap.point.y - norm_pt.y) <= 240.0
                        ):
                            return ocr_snap

            return LocatorResult(
                found=True,
                strategy=LocateStrategy.VISION.value,
                rect=norm_rect,
                point=norm_pt,
                label=action.target_query or action.action_type,
                confidence=0.9,
                reason="Resolved via planner-supplied normalized coordinates",
            )

        # 2. UIA resolution
        if locate_mode != "vision" and (query or action.target_automation_id or action.target_control_type):
            uia_res = self.uia_locator.locate(
                query=action.target_query,
                automation_id=action.target_automation_id,
                control_type=action.target_control_type,
                target_window=action.target_window,
                elements_cache=uia_elements,
                window_info_cache=window_info,
            )
            if uia_res.found and uia_res.rect is not None and uia_res.rect.is_valid() and uia_res.point is not None:
                return uia_res

        # 3. Local OCR resolution (computed lazily on demand when UIA misses so Observe stays <250ms)
        if locate_mode != "uia" and query:
            effective_ocr = ocr_elements
            if not effective_ocr and capture is not None and capture.image_bytes:
                effective_ocr = self.ocr_locator.extract_elements(capture, bounds=bounds)
            if effective_ocr:
                ocr_res = self.ocr_locator.locate_text(
                    query=query,
                    ocr_elements=effective_ocr,
                    bounds=bounds,
                    min_score=0.84,
                )
                if ocr_res.found and ocr_res.rect is not None and ocr_res.rect.is_valid() and ocr_res.point is not None:
                    return ocr_res

        # 4. Vision fallback (+ optional crop-zoom refinement on tiny/low-confidence targets)
        if query:
            context = str((window_info or {}).get("title") or action.context_label or "")
            vis_res = self.vision_locator.locate(
                query=query,
                provider=provider,
                language=language,
                capture=capture,
                context=context,
            )
            if (
                vis_res.found
                and vis_res.rect is not None
                and capture is not None
                and (vis_res.rect.width < 36 or vis_res.rect.height < 36 or vis_res.confidence < 0.65)
            ):
                zoomed = crop_zoom_capture(capture, vis_res.rect)
                if zoomed is not None:
                    zoom_res = self.vision_locator.locate(
                        query=query,
                        provider=provider,
                        language=language,
                        capture=zoomed,
                        context=context,
                    )
                    if zoom_res.found and zoom_res.rect is not None and zoom_res.point is not None:
                        return zoom_res
            return vis_res

        return LocatorResult(
            found=False,
            strategy=LocateStrategy.UIA.value,
            reason="No target query available for UIA, OCR, or Vision resolution",
        )
