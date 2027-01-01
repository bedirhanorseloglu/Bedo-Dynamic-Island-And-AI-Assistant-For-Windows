"""Multi-step Observe -> Plan -> Locate -> Gate -> Highlight -> Dwell -> Execute -> Verify loop."""

from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor
import math
import re
import threading
import time
from typing import Any, Callable

from operator_core.executor import ActionExecutor, DesktopActionExecutor, get_known_user_folders
from operator_core.fast_path import match_fast_os_plan
from operator_core.hybrid_locator import HybridLocator
from operator_core.models import (
    LocateStrategy,
    ScreenCapture,
    StepAction,
    TargetPoint,
    TargetRect,
    UIElementRef,
)
from operator_core.ocr_locator import LocalOCRProvider
from operator_core.planner_llm import (
    DefaultPlannerLLM,
    PlannerLLM,
    is_turkish_language as _is_turkish_language,
    supports_kwarg as _supports_kwarg,
)
from operator_core.safety import AbortController, ApprovalGate, classify_action
from operator_core.step_guards import delete_button, follows_delete, needs_target, requires_stable_window
from operator_core.som_annotator import build_som_overlay, compute_capture_diff_ratio
from operator_core.uia_locator import (
    UIALocator,
    is_opaque_or_web_surface,
    list_open_user_windows,
    get_foreground_window_info,
    restore_focus_away_from_bedo,
)
from operator_core.vision_locator import (
    VisionLocator,
    call_multimodal_json,
    capture_screen,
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

# Non-visual / direct-OS actions whose success is verified by executor return value, NOT screen pixel diffs!
_NON_VISUAL_VERIFIED_ACTIONS = frozenset({
    "user_steer",
    "observe_screen",
    "inspect_uia",
    "wait",
    "find_file",
    "search_files",
    "list_dir",
    "read_file",
    "create_folder",
    "copy_file",
    "write_file",
    "append_file",
    "modify_file",
    "overwrite_file",
    "move_file",
    "rename_file",
    "delete_file",
    "shell_command",
})

_EXPLORER_DOUBLE_CLICK_SURFACES = frozenset({
    "explorer.exe",
    "progman",
    "workerw",
    "cabinetwclass",
    "explorewclass",
})

_COMPOUND_SUBGOAL_RE = re.compile(
    r"\b(?:ve|sonra|ardından|ardindan|sonrasında|sonrasinda|yaz\w*|ara\w*|çal\w*|cal\w*|oynat\w*|tıkla\w*|tikla\w*|doldur\w*|ekle\w*|sil\w*|and|then|type|write|search|play|click|fill)\b",
    re.IGNORECASE,
)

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
    if el.name or not action.target_query:
        action.target_query = el.name or fallback_label
    if el.automation_id:
        action.target_automation_id = el.automation_id
    if not action.target_control_type and el.control_type:
        action.target_control_type = el.control_type


def _action_signature(action: StepAction) -> tuple[str, str, int, int]:
    act = str(action.action_type or "").strip().lower()
    target = (
        action.path
        or action.command
        or action.url
        or action.keys
        or action.target_automation_id
        or action.target_query
        or action.app
        or action.text
    )
    norm_t = str(target or "").strip().lower()
    if act in ("type_text", "append_file", "write_file", "send_message", "send_email"):
        norm_t = repr((norm_t, action.text, action.recipient, action.press_enter, action.clear_first))
    elif act == "scroll":
        norm_t = repr((norm_t, action.direction, action.amount))
    pt: TargetPoint | None = action.point or (action.rect.center if action.rect else None)
    bx = (pt.x // 24) if pt is not None else -1
    by = (pt.y // 24) if pt is not None else -1
    return (act, norm_t, bx, by)


def _is_explorer_or_desktop_window(win_info: dict[str, Any]) -> bool:
    proc = str(win_info.get("process_name") or "").strip().lower()
    cls = str(win_info.get("class_name") or "").strip().lower()
    return proc in _EXPLORER_DOUBLE_CLICK_SURFACES or cls in _EXPLORER_DOUBLE_CLICK_SURFACES


class OperatorPlanner:
    """Orchestrates multi-step task execution with critical-only safety gates, loop guards, and instant abort."""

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
        if act_low in ("open_app", "focus_window", "open_url"):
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
        end_t = time.monotonic() + float(timeout_sec)
        while True:
            if ctrl.is_aborted():
                return True
            if steer_channel.has_pending():
                return False
            rem = end_t - time.monotonic()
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
        active_ref_capture = reference_capture
        previous_delete = None
        prev_raw_capture: ScreenCapture | None = None
        prev_win_info: dict[str, Any] = {}
        unchanged_streak = 0
        last_sig: tuple[str, str, int, int] | None = None
        last_point: TargetPoint | None = None
        repeat_streak = 0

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

                previous_button, previous_delete = previous_delete, None
                old_ref = active_ref_capture
                new_steers, active_ref_capture = channel.drain()
                if new_steers or active_ref_capture is not old_ref:
                    previous_button = last_sig = last_point = None
                    unchanged_streak = repeat_streak = 0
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

                if provider == "local" and fast_plan is None:
                    emit_fn({"type": "task_error", "task_id": task_id,
                             "error": ("This task requires a model API key." if is_en
                                       else "Bu görev için bir model API anahtarı gerekiyor.")})
                    return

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
                    if channel.has_pending():
                        step_index -= 1
                        continue

                    # Post-action visual verification ONLY for visual UI actions (never mark file/shell steps unchanged!)
                    if prev_raw_capture is not None and capture is not None and history:
                        last_entry = history[-1]
                        last_act_name = str(last_entry.get("action") or "").strip().lower()
                        if last_act_name not in _NON_VISUAL_VERIFIED_ACTIONS:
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
                                    "Screen did NOT visibly change after this UI step; do NOT repeat identical single-click/coordinates (try double_click, Enter, focus_window, or find_file)."
                                )
                            else:
                                unchanged_streak = 0
                        elif last_entry.get("ok"):
                            unchanged_streak = 0
                    prev_raw_capture = capture
                    prev_win_info = dict(win_info or {})

                    if capture is not None:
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
                    for opt_kw, opt_val in (
                        ("ocr_elements", ocr_elements),
                        ("som_map", som_map),
                        ("open_windows", open_windows),
                        ("steer_history", steer_history),
                        ("reference_capture", active_ref_capture),
                    ):
                        if _supports_kwarg(self.planner_llm.plan_next_step, opt_kw):
                            plan_kwargs[opt_kw] = opt_val
                    plan = self.planner_llm.plan_next_step(**plan_kwargs)

                if ctrl.is_aborted():
                    self._emit_stopped(emit_fn, task_id, language, abort_controller=ctrl)
                    return

                if channel.has_pending():
                    step_index -= 1
                    continue

                if plan.done and history and history[-1].get("ok") is False:
                    emit_fn({"type": "task_error", "task_id": task_id,
                             "error": ("The last step failed. Completion could not be verified." if is_en
                                       else "Son adım başarısız oldu. Görevin tamamlandığı doğrulanamadı.")})
                    return

                if plan.done:
                    summary = plan.summary or ("Task completed." if is_en else "Görev tamamlandı.")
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
                observed_element = None
                needs_locate = (
                    (act_low in _UI_TARGETED_ACTIONS and needs_target(action))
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
                        observed_element = loc.element or som_map.get(action.som_id)
                        _backfill_action_from_element(
                            action,
                            observed_element,
                            fallback_label=loc.label,
                        )
                    elif act_low in _POINTER_REQUIRED_ACTIONS or act_low == "type_text" or act_low in _COORDINATE_GATED_UI_ACTIONS:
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

                # Auto-upgrade repeated single click on Explorer/Desktop icon when previous single click only selected it!
                cur_pt = action.point or (action.rect.center if action.rect else None)
                if (
                    act_low == "click"
                    and unchanged_streak >= 1
                    and cur_pt is not None
                    and last_point is not None
                    and last_sig is not None
                    and last_sig[0] == "click"
                    and math.hypot(cur_pt.x - last_point.x, cur_pt.y - last_point.y) <= 28.0
                    and _is_explorer_or_desktop_window(win_info)
                ):
                    action.action_type = "double_click"
                    act_low = "double_click"

                # Loop breaker: prevent repeating the exact same action signature 3+ consecutive times
                cur_sig = _action_signature(action)
                if cur_sig == last_sig:
                    repeat_streak += 1
                else:
                    last_sig = cur_sig
                    repeat_streak = 0
                last_point = cur_pt

                if (repeat_streak and history and history[-1].get("ok")
                        and act_low in {"append_file", "send_message", "send_email", "payment_submit",
                                        "checkout", "purchase", "submit_form", "post_message"}):
                    emit_fn({"type": "task_error", "task_id": task_id,
                             "error": ("Stopped to avoid repeating the previous action. Check the result."
                                       if is_en else "Aynı işlemi tekrarlamamak için durdum. Sonucu kontrol edin.")})
                    return

                if repeat_streak >= 2 and isinstance(self.planner_llm, DefaultPlannerLLM):
                    history.append(
                        {
                            "step": step_index,
                            "action": action.action_type,
                            "target": action.target_query or action.path or action.command,
                            "ok": False,
                            "message": "LOOP GUARD: Blocked 3rd consecutive identical step. Choose a different strategy, action_type, or mark done=true if already finished.",
                        }
                    )
                    continue

                if ctrl.is_aborted():
                    self._emit_stopped(emit_fn, task_id, language, abort_controller=ctrl)
                    return

                if channel.has_pending():
                    step_index -= 1
                    continue

                # Only an adjacent confirmation in the same observed window can share approval.
                assessment = classify_action(action, context_title=str(win_info.get("title") or ""))
                current_button = delete_button(action, observed_element, win_info.get("hwnd"), assessment.action_type)
                if assessment.requires_approval and not follows_delete(previous_button, current_button):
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
                if ctrl.is_aborted():
                    self._emit_stopped(emit_fn, task_id, language, abort_controller=ctrl)
                    return
                if channel.has_pending():
                    step_index -= 1
                    continue
                if (isinstance(self.executor, DesktopActionExecutor) and requires_stable_window(action)
                        and win_info.get("hwnd") and get_foreground_window_info().get("hwnd") != win_info["hwnd"]):
                    history.append({"step": step_index, "action": act_low, "ok": False,
                                    "message": "Window changed before input. Nothing executed. Re-locate the target."})
                    continue
                exec_res = self.executor.execute(
                    action,
                    abort_event=ctrl.event,
                    language=language,
                )

                if ctrl.is_aborted():
                    self._emit_stopped(emit_fn, task_id, language, abort_controller=ctrl)
                    return

                if not exec_res.ok and (provider == "local" or exec_res.error_code == "uipi_elevation_blocked"):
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
                previous_delete = current_button if exec_res.ok else None
                steps_executed += 1
                hist_entry: dict[str, Any] = {
                    "step": step_index,
                    "action": action.action_type,
                    "target": action.target_query or action.url or action.app or action.keys or action.path,
                    "strategy": strategy,
                    "ok": exec_res.ok,
                    "message": exec_res.message[:1200],
                }
                if exec_res.ok and act_low in _NON_VISUAL_VERIFIED_ACTIONS:
                    hist_entry["verified"] = True
                history.append(hist_entry)

                if (
                    exec_res.ok
                    and (plan.raw or {}).get("done_after_action") is True
                    and not (assessment.requires_approval and requires_stable_window(action))
                    and not (isinstance(self.planner_llm, DefaultPlannerLLM) and fast_plan is None
                             and act_low in {"click", "double_click", "drag", "type_text"})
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
            emit_fn({"type": "task_error", "task_id": task_id,
                     "error": limit_msg, "steps_executed": steps_executed})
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
        finally:
            self.approval_gate.clear_task(task_id)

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
