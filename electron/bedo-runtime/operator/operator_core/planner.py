"""Multi-step Observe -> Plan -> Locate -> Gate -> Highlight -> Dwell -> Execute -> Verify loop."""

from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor
import inspect
import json
import math
import re
import threading
from typing import Any, Callable, Protocol, runtime_checkable

from operator_core.executor import ActionExecutor, DesktopActionExecutor, get_known_user_folders
from operator_core.fast_path import match_fast_os_plan
from operator_core.models import (
    LocateStrategy,
    LocatorResult,
    ScreenCapture,
    StepAction,
    StepPlan,
    TargetPoint,
    TargetRect,
    UIElementRef,
)
from operator_core.ocr_locator import LocalOCRProvider
from operator_core.safety import AbortController, ApprovalGate, classify_action
from operator_core.som_annotator import build_som_overlay, compute_capture_diff_ratio
from operator_core.uia_locator import (
    UIALocator,
    get_virtual_screen_bounds,
    is_opaque_or_web_surface,
    list_open_user_windows,
    restore_focus_away_from_bedo,
)
from operator_core.vision_locator import (
    VisionLocator,
    call_multimodal_json,
    capture_screen,
    crop_zoom_capture,
    map_normalized_to_physical,
)

_UI_TARGETED_ACTIONS = frozenset({
    "click",
    "double_click",
    "right_click",
    "move",
    "drag",
    "type_text",
})

_POINTER_REQUIRED_ACTIONS = frozenset({
    "click",
    "double_click",
    "right_click",
    "move",
    "drag",
})

_COMPOUND_SUBGOAL_RE = re.compile(
    r"\b(?:ve|sonra|ardından|ardindan|sonrasında|sonrasinda|yaz\w*|ara\w*|çal\w*|cal\w*|oynat\w*|tıkla\w*|tikla\w*|doldur\w*|ekle\w*|sil\w*|and|then|type|write|search|play|click|fill)\b",
    re.IGNORECASE,
)


class TaskSteerChannel:
    """Thread-safe mid-task user steering & reference screenshot channel."""

    def __init__(self, initial_reference_capture: ScreenCapture | None = None) -> None:
        self._lock = threading.Lock()
        self._pending: list[dict[str, Any]] = []
        self._history: list[str] = []
        self._latest_reference: ScreenCapture | None = initial_reference_capture
        self.nudge_event = threading.Event()

    def push(self, text: str = "", reference_capture: ScreenCapture | None = None) -> None:
        clean = str(text or "").strip()
        if not clean and reference_capture is None:
            return
        with self._lock:
            self._pending.append({"text": clean, "capture": reference_capture})
            if reference_capture is not None:
                self._latest_reference = reference_capture
            self.nudge_event.set()

    def has_pending(self) -> bool:
        with self._lock:
            return bool(self._pending)

    def drain(self) -> tuple[list[str], ScreenCapture | None]:
        with self._lock:
            items = list(self._pending)
            self._pending.clear()
            self.nudge_event.clear()
            new_texts: list[str] = []
            for item in items:
                txt = str(item.get("text") or "").strip()
                if txt:
                    self._history.append(txt)
                    new_texts.append(txt)
                cap = item.get("capture")
                if cap is not None:
                    self._latest_reference = cap
            return new_texts, self._latest_reference

    def snapshot(self) -> tuple[list[str], ScreenCapture | None]:
        with self._lock:
            return list(self._history), self._latest_reference

_COORDINATE_GATED_UI_ACTIONS = frozenset({
    "send_message",
    "send_email",
    "post_message",
    "submit_form",
    "payment_submit",
    "checkout",
    "purchase",
    "delete_file",
})


@runtime_checkable
class PlannerLLM(Protocol):
    """Protocol for step-by-step desktop planning models."""

    def plan_next_step(
        self,
        goal: str,
        step_index: int,
        max_steps: int,
        history: list[dict[str, Any]],
        uia_elements: list[UIElementRef],
        window_info: dict[str, Any],
        capture: ScreenCapture | None,
        provider: str = "gemini",
        language: str = "tr",
    ) -> StepPlan: ...


def _is_turkish_language(language: str) -> bool:
    low = str(language or "tr").strip().lower()
    if not low:
        return True
    return low.startswith(("tr", "tü", "tu")) or "turk" in low or "türk" in low
def _supports_kwarg(fn: Any, kw: str) -> bool:
    try:
        sig = inspect.signature(fn)
    except (TypeError, ValueError):
        return False
    for param in sig.parameters.values():
        if param.kind == inspect.Parameter.VAR_KEYWORD:
            return True
    return kw in sig.parameters


class DefaultPlannerLLM:
    """Multimodal PlannerLLM backed by Gemini/OpenAI/Anthropic (SDK + urllib fallback)."""

    def __init__(self, api_keys: dict[str, str] | None = None) -> None:
        self.api_keys = api_keys or {}

    @staticmethod
    def _parse_plan_dict(raw: Any) -> tuple[bool, str, str, StepAction | None, bool]:
        if not isinstance(raw, dict) or not raw:
            return False, "", "", None, False
        done = bool(raw.get("done", False))
        summary = str(raw.get("summary") or "").strip()
        reasoning = str(raw.get("reasoning") or "").strip()
        if done:
            return True, summary, reasoning, None, True
        action_raw = raw.get("action")
        source = action_raw if isinstance(action_raw, dict) else raw
        action = StepAction.from_dict(source)
        if not str(action.action_type or "").strip():
            return False, summary, reasoning, None, False
        return False, summary, reasoning, action, True

    def plan_next_step(
        self,
        goal: str,
        step_index: int,
        max_steps: int,
        history: list[dict[str, Any]],
        uia_elements: list[UIElementRef],
        window_info: dict[str, Any],
        capture: ScreenCapture | None,
        provider: str = "gemini",
        language: str = "tr",
        ocr_elements: list[UIElementRef] | None = None,
        som_map: dict[int, UIElementRef] | None = None,
        open_windows: list[dict[str, Any]] | None = None,
        steer_history: list[str] | None = None,
        reference_capture: ScreenCapture | None = None,
    ) -> StepPlan:
        def _elem_norm_pos(el: UIElementRef) -> list[int] | None:
            if capture is None or el.rect is None or not el.rect.is_valid():
                return None
            pw = max(1, int(capture.physical_width or 1920))
            ph = max(1, int(capture.physical_height or 1080))
            xn = max(0, min(1000, int(round(((el.rect.center.x - int(capture.offset_x or 0)) / float(pw)) * 1000.0))))
            yn = max(0, min(1000, int(round(((el.rect.center.y - int(capture.offset_y or 0)) / float(ph)) * 1000.0))))
            return [xn, yn]

        som_catalog = []
        for sid, el in list((som_map or {}).items())[:60]:
            item: dict[str, Any] = {
                "id": sid,
                "type": el.control_type,
                "name": el.name[:80],
                "automation_id": el.automation_id[:50],
            }
            pos = _elem_norm_pos(el)
            if pos is not None:
                item["pos_norm"] = pos
            som_catalog.append(item)

        compact_uia = [
            {
                "name": el.name[:80],
                "automation_id": el.automation_id[:60],
                "control_type": el.control_type,
                "rect": el.rect.to_dict() if el.rect else None,
            }
            for el in uia_elements[:45]
            if not el.is_offscreen and el.is_enabled and el.rect and el.rect.is_valid()
        ]
        compact_ocr = [
            {
                "text": el.name[:80],
                "rect": el.rect.to_dict() if el.rect else None,
            }
            for el in (ocr_elements or [])[:35]
            if el.rect and el.rect.is_valid()
        ]
        recent_history = history[-7:]
        lang_hint = "Turkish" if _is_turkish_language(language) else "English"
        known_folders = get_known_user_folders()
        folders_line = (
            f"User Known Folders: {json.dumps(known_folders, ensure_ascii=False)}\n"
            if known_folders
            else ""
        )
        open_wins_line = (
            f"Open User Windows (for focus_window): {json.dumps(open_windows[:12], ensure_ascii=False)}\n"
            if open_windows
            else ""
        )
        steer_line = (
            f"LIVE USER STEERING / UPDATES (HIGHEST PRIORITY —LATEST OVERRIDES EARLIER): {json.dumps(steer_history, ensure_ascii=False)}\n"
            if steer_history
            else ""
        )
        ref_img_line = (
            "User Reference Image Provided: YES — The image labeled [USER REFERENCE SCREENSHOT] shows what the user attached/pointed to; match its content or target against [LIVE DESKTOP SCREENSHOT].\n"
            if (reference_capture is not None and reference_capture.image_bytes)
            else ""
        )

        elements_section = (
            f"Numbered Screen Marks (SoM [id] visible in live screenshot, pos_norm=[x,y] in 0..1000): {json.dumps(som_catalog, ensure_ascii=False)}\n"
            if som_catalog
            else (
                f"Visible Interactive UIA Controls (sample): {json.dumps(compact_uia, ensure_ascii=False)}\n"
            )
        )
        if compact_ocr:
            elements_section += f"Visible OCR Text Boxes on Screen: {json.dumps(compact_ocr, ensure_ascii=False)}\n"

        prompt = (
            "You are Bedo Operator, an expert autonomous Windows desktop agent.\n"
            f"Original User Goal: {goal}\n"
            f"{steer_line}"
            f"{ref_img_line}"
            f"Step: {step_index} of {max_steps}\n"
            f"Response language for summary/labels: {lang_hint}\n"
            f"Foreground Window: {json.dumps(window_info, ensure_ascii=False)}\n"
            f"{open_wins_line}"
            f"{folders_line}"
            f"{elements_section}"
            f"Previous Steps & Screen Verification: {json.dumps(recent_history, ensure_ascii=False)}\n\n"
            "Decide the SINGLE next step to advance toward the user's goal (and any LIVE USER STEERING), or mark done=true ONLY when the entire request is visibly verified complete.\n"
            "Execution intelligence & grounding rules:\n"
            "- If a numbered badge [id] in the live screenshot/SoM catalog matches your target element, set action.som_id = <id> AND fill target_query with the visible label.\n"
            "- Otherwise for UI targets visible in the live screenshot, provide accurate normalized center coordinates x_norm, y_norm (and optional width_norm, height_norm) in [0, 1000] relative to [LIVE DESKTOP SCREENSHOT] alongside target_query.\n"
            "- Fast high-reliability shortcuts:\n"
            "  * For new Google searches, prefer open_url 'https://www.google.com/search?q=<url_encoded_query>'. For new YouTube searches, prefer open_url 'https://www.youtube.com/results?search_query=<url_encoded_query>' (then click the video result on the next step if user asked to play/watch).\n"
            "  * If an app is already listed in Open User Windows, prefer focus_window with its title instead of re-launching it.\n"
            "  * Inside browsers, 'ctrl+l' focuses the address bar and 'ctrl+t' opens a new tab reliably.\n"
            "  * When typing into a search box, URL bar, or input that should submit immediately, use action_type='type_text' with press_enter=true (and clear_first=true if replacing existing text in an input/URL bar) to type and submit in ONE step.\n"
            "  * For files/folders in Desktop, Documents, or Downloads, use list_dir / read_file (to inspect existing content before editing!), write_file / append_file / modify_file / create_folder / move_file / rename_file / delete_file directly with action.path using User Known Folders.\n"
            "- Self-correction: Check Previous Steps! If a step has screen_changed=false or ok=false, DO NOT repeat the exact same action/coordinates — try double_click, press_key 'enter', hotkey 'ctrl+l', focus_window, or adjusted coordinates.\n"
            "- Completion discipline: NEVER set done_after_action=true when opening an app/URL if the user also asked to search, play, click, fill, or write inside it. Only set done=true or done_after_action=true when every part of the user's request is finished.\n"
            "- Keep label_tr and label_en calm and concise (2-4 words) without step counters.\n"
            "Available action_type values:\n"
            "- observe_screen, wait, focus_window, open_app, open_url, scroll\n"
            "- click, double_click, right_click, move, drag, type_text, press_key, hotkey\n"
            "- list_dir, read_file, create_folder, write_file, append_file, modify_file, move_file, rename_file, delete_file\n"
            "- send_message, send_email, payment_submit, shell_command\n\n"
            "Return ONLY valid JSON:\n"
            "{\n"
            '  "done": false,\n'
            '  "done_after_action": false,\n'
            '  "summary": "concise final summary if done=true or done_after_action=true",\n'
            '  "reasoning": "what is currently on screen, whether last step worked, and exact next subgoal",\n'
            '  "action": {\n'
            '    "action_type": "click|type_text|open_app|open_url|hotkey|press_key|scroll|drag|read_file|write_file|append_file|...",\n'
            '    "som_id": null,\n'
            '    "x_norm": null,\n'
            '    "y_norm": null,\n'
            '    "width_norm": null,\n'
            '    "height_norm": null,\n'
            '    "to_x_norm": null,\n'
            '    "to_y_norm": null,\n'
            '    "target_query": "visible button/field label if UI element",\n'
            '    "target_automation_id": "",\n'
            '    "target_control_type": "Button|Edit|TabItem|MenuItem|...",\n'
            '    "target_window": "",\n'
            '    "locate_mode": "auto|uia|vision",\n'
            '    "text": "",\n'
            '    "clear_first": false,\n'
            '    "press_enter": false,\n'
            '    "keys": "",\n'
            '    "url": "",\n'
            '    "app": "",\n'
            '    "command": "",\n'
            '    "path": "",\n'
            '    "direction": "down|up|left|right",\n'
            '    "amount": 0,\n'
            '    "label_tr": "kısa adım açıklaması",\n'
            '    "label_en": "short step description",\n'
            '    "detail": "optional target or destination detail"\n'
            "  }\n"
            "}"
        )

        extra_caps = (
            [("USER REFERENCE SCREENSHOT", reference_capture)]
            if (reference_capture is not None and reference_capture.image_bytes)
            else None
        )
        call_kwargs: dict[str, Any] = {
            "prompt": prompt,
            "capture": capture,
            "provider": provider,
            "api_keys": self.api_keys,
        }
        if extra_caps and _supports_kwarg(call_multimodal_json, "extra_captures"):
            call_kwargs["extra_captures"] = extra_caps

        raw = call_multimodal_json(**call_kwargs)
        done, summary, reasoning, action, valid = self._parse_plan_dict(raw)
        if not valid:
            strict_prompt = (
                prompt
                + "\n\nCRITICAL: Your previous response was empty or missing a non-empty action.action_type. "
                "Return ONLY one valid JSON object with either \"done\": true or a valid non-empty \"action\": {\"action_type\": \"...\"}."
            )
            retry_kwargs = dict(call_kwargs)
            retry_kwargs["prompt"] = strict_prompt
            raw = call_multimodal_json(**retry_kwargs)
            done, summary, reasoning, action, valid = self._parse_plan_dict(raw)
            if not valid:
                return StepPlan(
                    done=False,
                    summary=summary,
                    action=None,
                    reasoning=reasoning or "invalid_or_empty_plan",
                    raw=raw if isinstance(raw, dict) else {},
                )

        return StepPlan(
            done=done,
            summary=summary,
            action=action,
            reasoning=reasoning,
            raw=raw if isinstance(raw, dict) else {},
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

        # Resolve drag destination coordinates if provided in normalized units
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


def _format_step_label(action: StepAction, language: str) -> str:
    is_en = not _is_turkish_language(language)
    if is_en and action.label_en:
        return action.label_en[:96]
    if not is_en and action.label_tr:
        return action.label_tr[:96]
    if action.summary:
        return action.summary[:96]
    if action.target_query:
        return f"{action.action_type}: {action.target_query}"[:96]
    return action.action_type


def _backfill_action_from_element(action: StepAction, el: UIElementRef | None, fallback_label: str = "") -> None:
    if el is None:
        if not action.target_query and fallback_label:
            action.target_query = fallback_label
        return
    if not action.target_query:
        action.target_query = el.name or fallback_label
    if not action.target_automation_id and el.automation_id:
        action.target_automation_id = el.automation_id
    if not action.target_control_type and el.control_type:
        action.target_control_type = el.control_type


class OperatorPlanner:
    """Orchestrates multi-step task execution with safety gates, highlights, and instant abort."""

    def __init__(
        self,
        uia_locator: UIALocator | None = None,
        vision_locator: VisionLocator | None = None,
        executor: ActionExecutor | None = None,
        planner_llm: PlannerLLM | None = None,
        abort_controller: AbortController | None = None,
        approval_gate: ApprovalGate | None = None,
        capture_fn: Callable[..., ScreenCapture | None] | None = None,
        highlight_dwell_sec: float = 0.04,
        approval_timeout_sec: float = 120.0,
        ocr_locator: LocalOCRProvider | None = None,
    ) -> None:
        self.uia_locator = uia_locator or UIALocator()
        self.vision_locator = vision_locator or VisionLocator()
        self.ocr_locator = ocr_locator or LocalOCRProvider()
        self.hybrid_locator = HybridLocator(self.uia_locator, self.vision_locator, self.ocr_locator)
        self.executor: ActionExecutor = executor or DesktopActionExecutor()
        self.planner_llm: PlannerLLM = planner_llm or DefaultPlannerLLM()
        self.abort_controller = abort_controller or AbortController()
        self.approval_gate = approval_gate or ApprovalGate()
        self.capture_fn = capture_fn or capture_screen
        self.highlight_dwell_sec = max(0.0, float(highlight_dwell_sec))
        self.approval_timeout_sec = max(1.0, float(approval_timeout_sec))

    @staticmethod
    def _should_suppress_premature_done(
        goal: str,
        steer_history: list[str],
        action: StepAction,
        steer_channel: TaskSteerChannel | None,
    ) -> bool:
        if steer_channel is not None and steer_channel.has_pending():
            return True
        act_low = str(action.action_type or "").strip().lower()
        if act_low in ("open_app", "focus_window"):
            combined_goal = " ".join([goal, *steer_history]).strip()
            if _COMPOUND_SUBGOAL_RE.search(combined_goal):
                return True
        return False

    @staticmethod
    def _wait_interruptible(
        ctrl: AbortController,
        steer_channel: TaskSteerChannel | None,
        timeout_sec: float,
    ) -> bool:
        """Wait up to timeout_sec; wake early on abort OR new steer message. Returns True ONLY if aborted."""
        if timeout_sec <= 0.0:
            return ctrl.is_aborted()
        if steer_channel is None:
            return ctrl.wait(timeout_sec)
        end_t = 0.0
        import time as _t

        end_t = _t.monotonic() + float(timeout_sec)
        while True:
            if ctrl.is_aborted():
                return True
            if steer_channel.has_pending():
                return False
            rem = end_t - _t.monotonic()
            if rem <= 0.0:
                return ctrl.is_aborted()
            ctrl.wait(min(0.04, rem))

    def run_task(
        self,
        task_id: str,
        goal: str,
        emit_fn: Callable[[dict[str, Any]], None],
        provider: str = "gemini",
        language: str = "tr",
        max_steps: int = 18,
        abort_controller: AbortController | None = None,
        preferred_hwnd: int = 0,
        reference_capture: ScreenCapture | None = None,
        steer_channel: TaskSteerChannel | None = None,
    ) -> None:
        ctrl = abort_controller if abort_controller is not None else self.abort_controller
        if abort_controller is None:
            self.abort_controller.reset()
        max_steps = max(1, int(max_steps or 18))
        hard_step_cap = max(max_steps, 48)
        steps_executed = 0
        history: list[dict[str, Any]] = []
        is_en = not _is_turkish_language(language)
        channel = steer_channel or TaskSteerChannel(initial_reference_capture=reference_capture)
        prev_raw_capture: ScreenCapture | None = None
        prev_win_info: dict[str, Any] = {}
        unchanged_streak = 0

        if isinstance(self.executor, DesktopActionExecutor):
            restore_focus_away_from_bedo(preferred_hwnd=preferred_hwnd)

        emit_fn({"type": "task_started", "task_id": task_id, "goal": goal})

        try:
            step_index = 0
            while step_index < max_steps:
                step_index += 1
                if ctrl.is_aborted():
                    self._emit_stopped(emit_fn, task_id, language, abort_controller=ctrl)
                    return

                new_steers, active_ref_capture = channel.drain()
                if new_steers:
                    max_steps = min(hard_step_cap, max(max_steps, step_index + 12))
                    for st_txt in new_steers:
                        history.append(
                            {
                                "step": step_index,
                                "action": "user_steer",
                                "message": f"LIVE USER UPDATE: {st_txt}",
                                "ok": True,
                            }
                        )
                steer_history, active_ref_capture = channel.snapshot()

                fast_plan = (
                    match_fast_os_plan(goal, language)
                    if (
                        step_index == 1
                        and not history
                        and not steer_history
                        and active_ref_capture is None
                        and isinstance(self.planner_llm, DefaultPlannerLLM)
                    )
                    else None
                )

                ocr_elements: list[UIElementRef] = []
                som_map: dict[int, UIElementRef] = {}
                if fast_plan is not None:
                    uia_elements: list[UIElementRef] = []
                    win_info: dict[str, Any] = {}
                    capture: ScreenCapture | None = None
                    plan = fast_plan
                else:
                    # 1. Observe (parallel UIA inspection + screenshot capture)
                    emit_fn(
                        {
                            "type": "step_update",
                            "task_id": task_id,
                            "step_index": step_index,
                            "max_steps": max_steps,
                            "phase": "observing",
                            "label": "Reading screen..." if is_en else "Ekran inceleniyor...",
                            "strategy": LocateStrategy.UIA.value,
                        }
                    )
                    with ThreadPoolExecutor(max_workers=2) as pool:
                        uia_fut = pool.submit(self.uia_locator.inspect)
                        cap_fut = pool.submit(self.capture_fn)
                        uia_elements, win_info = uia_fut.result()
                        capture = cap_fut.result()

                    if ctrl.is_aborted():
                        self._emit_stopped(emit_fn, task_id, language, abort_controller=ctrl)
                        return

                    # Post-action visual verification of the previous step
                    if prev_raw_capture is not None and capture is not None and history:
                        last_entry = history[-1]
                        if last_entry.get("action") not in ("user_steer", "observe_screen", "wait", "read_file", "list_dir"):
                            diff_ratio = compute_capture_diff_ratio(prev_raw_capture, capture)
                            win_changed = (
                                win_info.get("hwnd") != prev_win_info.get("hwnd")
                                or win_info.get("title") != prev_win_info.get("title")
                            )
                            changed = bool(win_changed or diff_ratio >= 0.0035)
                            last_entry["screen_changed"] = changed
                            if not changed:
                                unchanged_streak += 1
                                last_entry["verify_note"] = (
                                    "Screen did NOT visibly change after this step; avoid repeating identical coordinates/action."
                                )
                            else:
                                unchanged_streak = 0
                    prev_raw_capture = capture
                    prev_win_info = dict(win_info or {})

                    if capture is not None:
                        # If previous UI step(s) produced no visual change or surface has almost no UIA controls
                        # after a failed attempt, enrich with downscaled OCR so Planner sees exact text boxes.
                        if unchanged_streak >= 1 and capture.image_bytes and len(capture.image_bytes) > 256:
                            ocr_elements = self.ocr_locator.extract_elements(capture)
                        plan_capture, som_map = build_som_overlay(capture, uia_elements, ocr_elements)
                    else:
                        plan_capture = None

                    open_windows = (
                        list_open_user_windows(limit=12)
                        if isinstance(self.executor, DesktopActionExecutor)
                        else []
                    )

                    # 2. Plan
                    emit_fn(
                        {
                            "type": "step_update",
                            "task_id": task_id,
                            "step_index": step_index,
                            "max_steps": max_steps,
                            "phase": "planning",
                            "label": "Planning..." if is_en else "Planlanıyor...",
                            "strategy": LocateStrategy.DIRECT.value,
                        }
                    )
                    effective_goal = (
                        f"{goal}\n[User Updates: {' | '.join(steer_history)}]"
                        if steer_history and not _supports_kwarg(self.planner_llm.plan_next_step, "steer_history")
                        else goal
                    )
                    plan_kwargs: dict[str, Any] = {
                        "goal": effective_goal,
                        "step_index": step_index,
                        "max_steps": max_steps,
                        "history": history,
                        "uia_elements": uia_elements,
                        "window_info": win_info,
                        "capture": plan_capture if plan_capture is not None else capture,
                        "provider": provider,
                        "language": language,
                    }
                    if _supports_kwarg(self.planner_llm.plan_next_step, "ocr_elements"):
                        plan_kwargs["ocr_elements"] = ocr_elements
                    if _supports_kwarg(self.planner_llm.plan_next_step, "som_map"):
                        plan_kwargs["som_map"] = som_map
                    if _supports_kwarg(self.planner_llm.plan_next_step, "open_windows"):
                        plan_kwargs["open_windows"] = open_windows
                    if _supports_kwarg(self.planner_llm.plan_next_step, "steer_history"):
                        plan_kwargs["steer_history"] = steer_history
                    if _supports_kwarg(self.planner_llm.plan_next_step, "reference_capture"):
                        plan_kwargs["reference_capture"] = active_ref_capture
                    plan = self.planner_llm.plan_next_step(**plan_kwargs)

                if ctrl.is_aborted():
                    self._emit_stopped(emit_fn, task_id, language, abort_controller=ctrl)
                    return

                # Pre-empt obsolete planned step immediately if user steered while LLM was thinking!
                if channel.has_pending():
                    step_index -= 1
                    continue

                if plan.done:
                    summary = plan.summary or (
                        "Task completed." if is_en else "Görev tamamlandı."
                    )
                    emit_fn(
                        {
                            "type": "task_completed",
                            "task_id": task_id,
                            "summary": summary,
                            "steps_executed": steps_executed,
                        }
                    )
                    return

                action = plan.action
                if action is None or not str(action.action_type or "").strip():
                    emit_fn(
                        {
                            "type": "task_error",
                            "task_id": task_id,
                            "error": "Planner could not produce a valid step." if is_en else "Planlayıcı geçerli bir adım üretemedi.",
                        }
                    )
                    return

                # 3. Locate (SoM/direct -> UIA -> OCR -> Vision)
                strategy = LocateStrategy.DIRECT.value
                act_low = action.action_type.lower()
                has_som_or_norm = action.som_id is not None or (
                    action.x_norm is not None and action.y_norm is not None
                )
                needs_locate = (
                    (act_low in _UI_TARGETED_ACTIONS and not action.path and not action.command)
                    or (
                        act_low in _COORDINATE_GATED_UI_ACTIONS
                        and bool(action.target_query or action.target_automation_id or has_som_or_norm)
                        and not action.path
                        and not action.recipient
                        and not action.command
                    )
                    or has_som_or_norm
                )
                if needs_locate:
                    opaque = is_opaque_or_web_surface(win_info, uia_elements)
                    emit_fn(
                        {
                            "type": "step_update",
                            "task_id": task_id,
                            "step_index": step_index,
                            "max_steps": max_steps,
                            "phase": "locating",
                            "label": _format_step_label(action, language),
                            "strategy": LocateStrategy.VISION.value if (opaque or action.locate_mode == "vision") else LocateStrategy.UIA.value,
                        }
                    )
                    loc = self.hybrid_locator.resolve(
                        action=action,
                        provider=provider,
                        language=language,
                        uia_elements=uia_elements,
                        window_info=win_info,
                        capture=capture,
                        ocr_elements=ocr_elements,
                        som_map=som_map,
                    )
                    if loc.found:
                        strategy = loc.strategy
                        action.rect = loc.rect
                        action.point = loc.point
                        _backfill_action_from_element(
                            action,
                            loc.element or (som_map.get(action.som_id) if action.som_id is not None else None),
                            fallback_label=loc.label,
                        )
                    elif action.action_type.lower() in _POINTER_REQUIRED_ACTIONS:
                        history.append(
                            {
                                "step": step_index,
                                "action": action.action_type,
                                "target": action.target_query,
                                "ok": False,
                                "message": loc.reason or "Target element not found",
                            }
                        )
                        continue
                elif action.som_id is not None and action.som_id in som_map:
                    _backfill_action_from_element(action, som_map[action.som_id])

                if ctrl.is_aborted():
                    self._emit_stopped(emit_fn, task_id, language, abort_controller=ctrl)
                    return

                # 4. Safety classification & Critical Approval Gate
                assessment = classify_action(action, context_title=str(win_info.get("title") or ""))
                if assessment.requires_approval:
                    approved, outcome_source, reason = self.approval_gate.request_approval(
                        task_id=task_id,
                        assessment=assessment,
                        target_rect=action.rect,
                        emit_fn=emit_fn,
                        abort_controller=ctrl,
                        timeout_sec=self.approval_timeout_sec,
                    )
                    if not approved:
                        if outcome_source == "steered" and not ctrl.is_aborted():
                            history.append(
                                {
                                    "step": step_index,
                                    "action": action.action_type,
                                    "ok": False,
                                    "message": "Skipped pending approval step due to new live user instruction.",
                                }
                            )
                            continue
                        emit_fn(
                            {
                                "type": "task_stopped",
                                "task_id": task_id,
                                "source": outcome_source,
                                "reason": reason,
                            }
                        )
                        return

                if channel.has_pending():
                    step_index -= 1
                    continue

                # 5. Pre-action Highlight + Interruptible Settle Dwell
                step_label = _format_step_label(action, language)
                did_highlight = False
                if (action.point is not None or action.rect is not None) and action.action_type.lower() in (
                    _UI_TARGETED_ACTIONS | {"send_message", "send_email", "payment_submit", "delete_file"}
                ):
                    pt = action.point or action.rect.center  # type: ignore[union-attr]
                    rect = action.rect or TargetRect(x=pt.x - 20, y=pt.y - 20, width=40, height=40)
                    emit_fn(
                        {
                            "type": "target_highlight",
                            "task_id": task_id,
                            "action": action.action_type,
                            "rect": rect.to_dict(),
                            "point": pt.to_dict(),
                            "strategy": strategy if strategy in ("uia", "vision") else "uia",
                            "label": action.target_query or step_label,
                            "duration_ms": int(action.duration_ms or 950),
                        }
                    )
                    did_highlight = True
                if did_highlight and self.highlight_dwell_sec > 0.0:
                    if self._wait_interruptible(ctrl, channel, self.highlight_dwell_sec):
                        self._emit_stopped(emit_fn, task_id, language, abort_controller=ctrl)
                        return
                    if channel.has_pending():
                        step_index -= 1
                        continue

                # 6. Execute
                emit_fn(
                    {
                        "type": "step_update",
                        "task_id": task_id,
                        "step_index": step_index,
                        "max_steps": max_steps,
                        "phase": "executing",
                        "label": step_label,
                        "strategy": strategy,
                    }
                )
                exec_res = self.executor.execute(
                    action,
                    abort_event=ctrl.event,
                    language=language,
                )

                if ctrl.is_aborted():
                    self._emit_stopped(emit_fn, task_id, language, abort_controller=ctrl)
                    return

                if not exec_res.ok and exec_res.error_code == "uipi_elevation_blocked":
                    emit_fn(
                        {
                            "type": "task_error",
                            "task_id": task_id,
                            "error": exec_res.message,
                        }
                    )
                    return

                # 7. Verify
                emit_fn(
                    {
                        "type": "step_update",
                        "task_id": task_id,
                        "step_index": step_index,
                        "max_steps": max_steps,
                        "phase": "verifying",
                        "label": step_label,
                        "strategy": strategy,
                    }
                )
                steps_executed += 1
                history.append(
                    {
                        "step": step_index,
                        "action": action.action_type,
                        "target": action.target_query or action.url or action.app or action.keys or action.path,
                        "strategy": strategy,
                        "ok": exec_res.ok,
                        "message": exec_res.message[:1200],
                    }
                )

                if (
                    exec_res.ok
                    and bool((plan.raw or {}).get("done_after_action"))
                    and not self._should_suppress_premature_done(
                        goal,
                        channel.snapshot()[0],
                        action,
                        channel,
                    )
                ):
                    summary = (
                        plan.summary
                        or step_label
                        or exec_res.message
                        or ("Task completed." if is_en else "Görev tamamlandı.")
                    )
                    emit_fn(
                        {
                            "type": "task_completed",
                            "task_id": task_id,
                            "summary": summary,
                            "steps_executed": steps_executed,
                        }
                    )
                    return

                # Allow target application UI / menus / DOM to settle before next step's screenshot
                if (
                    exec_res.ok
                    and step_index < max_steps
                    and isinstance(self.executor, DesktopActionExecutor)
                    and act_low in ("click", "double_click", "right_click", "drag", "type_text", "press_key", "hotkey", "scroll")
                ):
                    if self._wait_interruptible(ctrl, channel, 0.20):
                        self._emit_stopped(emit_fn, task_id, language, abort_controller=ctrl)
                        return

                if ctrl.is_aborted():
                    self._emit_stopped(emit_fn, task_id, language, abort_controller=ctrl)
                    return

            limit_msg = (
                f"Could not complete task within the step limit ({max_steps} steps)."
                if is_en
                else f"Görev maksimum adım sınırı ({max_steps} adım) içinde tamamlanamadı."
            )
            if isinstance(self.planner_llm, DefaultPlannerLLM):
                emit_fn(
                    {
                        "type": "task_error",
                        "task_id": task_id,
                        "error": limit_msg,
                        "steps_executed": steps_executed,
                    }
                )
            else:
                emit_fn(
                    {
                        "type": "task_completed",
                        "task_id": task_id,
                        "summary": (
                            f"Reached step limit ({max_steps})."
                            if is_en
                            else f"Maksimum adım sınırına ({max_steps}) ulaşıldı."
                        ),
                        "steps_executed": steps_executed,
                    }
                )
        except Exception as exc:
            if ctrl.is_aborted():
                self._emit_stopped(emit_fn, task_id, language, abort_controller=ctrl)
                return
            emit_fn(
                {
                    "type": "task_error",
                    "task_id": task_id,
                    "error": str(exc),
                }
            )

    def _emit_stopped(
        self,
        emit_fn: Callable[[dict[str, Any]], None],
        task_id: str,
        language: str,
        abort_controller: AbortController | None = None,
    ) -> None:
        ctrl = abort_controller or self.abort_controller
        is_en = not _is_turkish_language(language)
        emit_fn(
            {
                "type": "task_stopped",
                "task_id": task_id,
                "source": ctrl.source or "stop_button",
                "reason": ctrl.reason
                or ("Task stopped by user." if is_en else "Görev kullanıcı tarafından durduruldu."),
            }
        )
