#!/usr/bin/env python3
"""Headless stdio JSON-Lines entrypoint for Bedo Operator Engine.

IMPORTANT: Keep NO __init__.py in this directory (`operator/`) so `import operator`
always resolves Python's standard library `operator` module when `bedo-runtime/`
is on sys.path.
"""

from __future__ import annotations

import argparse
import collections
import json
import os
import re
import sys
import threading
import traceback
import uuid
from typing import Any

_HERE = os.path.dirname(os.path.abspath(__file__))
if _HERE not in sys.path:
    sys.path.insert(0, _HERE)

from operator_core.executor import DesktopActionExecutor
from operator_core.planner import OperatorPlanner, TaskSteerChannel
from operator_core.safety import AbortController, ApprovalGate
from operator_core.uia_locator import WindowsUIAProvider, ensure_dpi_awareness, register_ignored_hwnds
from operator_core.vision_locator import (
    clear_gemini_model_caches,
    decode_data_url_to_capture,
    is_vision_capture_available,
)

_PURE_STOP_RE = re.compile(
    r"^\s*(?:lütfen\s+|please\s+)?(?:dur|durdur|iptal|iptal\s+et|vazgeç|vazgec|bırak|birak|kes|stop|cancel|abort|halt)[.!?]*\s*$",
    re.IGNORECASE,
)

_PURE_APPROVE_RE = re.compile(
    r"^\s*(?:lütfen\s+|please\s+)?(?:"
    r"onayla|onaylıyorum|onayliyorum|evet|evet\s+onayla|evet\s+yap|tamam|tamam\s+yap|"
    r"olur|yap|yapabilirsin|devam|devam\s+et|izin\s+ver|izin\s+veriyorum|kabul|peki|"
    r"ok|okay|yes|yep|sure|approve|approved|confirm|confirmed|proceed|go\s+ahead|do\s+it|allow"
    r")[.!?]*\s*$",
    re.IGNORECASE,
)

_PURE_REJECT_RE = re.compile(
    r"^\s*(?:lütfen\s+|please\s+)?(?:"
    r"reddet|reddediyorum|hayır|hayir|yok|yapma|sakın|sakin|izin\s+verme|istemiyorum|"
    r"no|nope|reject|deny|don'?t|do\s+not"
    r")[.!?]*\s*$",
    re.IGNORECASE,
)


class StdioJsonEmitter:
    """Thread-safe JSON-Lines writer bound to original stdout."""

    def __init__(self, stream: Any) -> None:
        self._stream = stream
        self._lock = threading.Lock()

    def emit(self, payload: dict[str, Any]) -> None:
        line = json.dumps(payload, ensure_ascii=False)
        with self._lock:
            self._stream.write(line + "\n")
            self._stream.flush()


class OperatorRunner:
    """Manages stdio commands and single-task worker execution."""

    _TERMINAL_TYPES = frozenset({"task_completed", "task_stopped", "task_error"})
    _MAX_TERMINAL_HISTORY = 128

    def __init__(self, emitter: StdioJsonEmitter, dry_run: bool = False) -> None:
        self.emitter = emitter
        self.dry_run = bool(dry_run)
        self.abort_controller = AbortController()
        self.approval_gate = ApprovalGate()
        self.planner = OperatorPlanner(
            executor=DesktopActionExecutor(),
            abort_controller=self.abort_controller,
            approval_gate=self.approval_gate,
        )
        self._task_lock = threading.Lock()
        self._active_task_id: str | None = None
        self._active_abort: AbortController | None = None
        self._active_steer: TaskSteerChannel | None = None
        self._active_thread: threading.Thread | None = None
        self._active_language: str = "tr"
        self._terminal_order: collections.deque[str] = collections.deque()
        self._terminal_emitted: set[str] = set()

    def _record_terminal_locked(self, task_id: str) -> None:
        if task_id in self._terminal_emitted:
            return
        self._terminal_emitted.add(task_id)
        self._terminal_order.append(task_id)
        while len(self._terminal_order) > self._MAX_TERMINAL_HISTORY:
            oldest = self._terminal_order.popleft()
            self._terminal_emitted.discard(oldest)

    def _emit_for_task(self, task_id: str, event: dict[str, Any]) -> bool:
        if not isinstance(event, dict):
            return False
        evt_type = str(event.get("type") or "")
        is_terminal = evt_type in self._TERMINAL_TYPES and event.get("task_id") == task_id
        with self._task_lock:
            if task_id in self._terminal_emitted:
                return False
            if is_terminal:
                self._record_terminal_locked(task_id)
                if self._active_task_id == task_id:
                    self._active_task_id = None
                    self._active_abort = None
                    self._active_steer = None
        self.emitter.emit(event)
        return True

    def handle_command(self, cmd: dict[str, Any]) -> bool:
        """Process one JSON command. Returns False on shutdown."""
        if not isinstance(cmd, dict):
            return True

        action = str(cmd.get("cmd") or cmd.get("type") or "").strip().lower()

        if action == "ping":
            self.emitter.emit({"type": "pong"})
            return True

        if action == "update_keys":
            changed = False
            for field_name, env_name in (
                ("gemini_api_key", "BEDO_GEMINI_API_KEY"),
                ("openai_api_key", "BEDO_OPENAI_API_KEY"),
                ("anthropic_api_key", "BEDO_ANTHROPIC_API_KEY"),
            ):
                if field_name not in cmd:
                    continue
                val = str(cmd.get(field_name) or "").strip()
                prev = os.environ.get(env_name, "")
                if val:
                    if prev != val:
                        os.environ[env_name] = val
                        changed = True
                elif prev:
                    os.environ.pop(env_name, None)
                    changed = True
            if changed:
                clear_gemini_model_caches()
            return True

        if action == "register_ignored_hwnds":
            raw_hwnds = cmd.get("hwnds") or []
            if isinstance(raw_hwnds, list):
                register_ignored_hwnds(raw_hwnds)
            return True

        if action == "approval_response":
            task_id = str(cmd.get("task_id") or "").strip()
            approval_id = str(cmd.get("approval_id") or "").strip()
            approved = cmd.get("approved") is True
            reason = str(cmd.get("reason") or "").strip()
            if not task_id or not approval_id:
                return True
            self.approval_gate.resolve(
                task_id=task_id,
                approval_id=approval_id,
                approved=approved,
                reason=reason,
            )
            return True

        if action == "abort":
            task_id = str(cmd.get("task_id") or "").strip()
            source = str(cmd.get("source") or "stop_button").strip() or "stop_button"
            reason = str(cmd.get("reason") or "").strip()
            active_id: str | None = None
            active_abort: AbortController | None = None
            active_thread: threading.Thread | None = None
            active_lang = "tr"
            with self._task_lock:
                if task_id and self._active_task_id and task_id != self._active_task_id:
                    return True
                active_id = self._active_task_id
                active_abort = self._active_abort
                active_thread = self._active_thread
                active_lang = self._active_language

            if active_abort is not None:
                active_abort.abort(source=source, reason=reason)
            else:
                self.abort_controller.abort(source=source, reason=reason)

            if active_thread is not None and active_thread.is_alive():
                active_thread.join(timeout=0.15)

            if active_id:
                is_en = active_lang.startswith("en")
                emitted = self._emit_for_task(
                    active_id,
                    {
                        "type": "task_stopped",
                        "task_id": active_id,
                        "source": source,
                        "reason": reason
                        or ("Task stopped by user." if is_en else "Görev kullanıcı tarafından durduruldu."),
                    },
                )
                if emitted:
                    sys.stderr.write(
                        f"[operator-runner] Prompt task_stopped emitted for task={active_id} (source={source})\n"
                    )
                    sys.stderr.flush()
                with self._task_lock:
                    if self._active_task_id == active_id:
                        self._active_task_id = None
                        self._active_abort = None
                        self._active_steer = None
            return True

        if action == "steer_task":
            req_task_id = str(cmd.get("task_id") or "").strip()
            steer_text = str(cmd.get("text") or cmd.get("goal") or "").strip()
            raw_ref_img = str(cmd.get("reference_image") or "").strip()
            ref_cap = decode_data_url_to_capture(raw_ref_img) if raw_ref_img else None

            if steer_text and ref_cap is None and _PURE_STOP_RE.match(steer_text):
                return self.handle_command(
                    {
                        "cmd": "abort",
                        "task_id": req_task_id,
                        "source": "user_steer_stop",
                        "reason": steer_text,
                    }
                )

            with self._task_lock:
                active_id = self._active_task_id
                active_steer = self._active_steer
                active_lang = self._active_language
                if not active_id or active_steer is None:
                    return True
                if req_task_id and req_task_id != active_id:
                    return True

            if not steer_text and ref_cap is None:
                return True

            if steer_text and ref_cap is None and self.approval_gate.has_pending(active_id):
                if _PURE_APPROVE_RE.match(steer_text):
                    self.approval_gate.resolve_for_task(active_id, approved=True, reason=steer_text)
                    self._emit_for_task(
                        active_id,
                        {"type": "approval_resolved", "task_id": active_id, "approved": True},
                    )
                    return True
                if _PURE_REJECT_RE.match(steer_text):
                    self.approval_gate.resolve_for_task(active_id, approved=False, reason=steer_text)
                    self._emit_for_task(
                        active_id,
                        {"type": "approval_resolved", "task_id": active_id, "approved": False},
                    )
                    return True

            active_steer.push(text=steer_text, reference_capture=ref_cap)
            self.approval_gate.cancel_for_steer(task_id=active_id, reason=steer_text or "User steered task")
            is_en = active_lang.startswith("en")
            preview = (steer_text[:52] + "...") if len(steer_text) > 55 else steer_text
            steer_label = (
                (f"Updated: {preview}" if preview else "Screenshot received...")
                if is_en
                else (f"Yönlendirildi: {preview}" if preview else "Ekran görüntüsü alındı...")
            )
            self._emit_for_task(
                active_id,
                {
                    "type": "task_steered",
                    "task_id": active_id,
                    "text": steer_text,
                    "has_image": bool(ref_cap is not None),
                    "label": steer_label,
                },
            )
            return True

        if action == "start_task":
            task_id = str(cmd.get("task_id") or uuid.uuid4()).strip()
            goal = str(cmd.get("goal") or "").strip()
            provider = str(cmd.get("provider") or "gemini").strip().lower()
            language = str(cmd.get("language") or "tr").strip().lower()
            raw_ignored = cmd.get("ignored_hwnds")
            if isinstance(raw_ignored, list):
                register_ignored_hwnds(raw_ignored)
            raw_target_hwnd = cmd.get("target_hwnd")
            try:
                target_hwnd = int(raw_target_hwnd) if raw_target_hwnd else 0
            except (TypeError, ValueError):
                target_hwnd = 0
            try:
                max_steps = max(1, int(cmd.get("max_steps") or 18))
            except (TypeError, ValueError):
                max_steps = 18

            raw_ref_img = str(cmd.get("reference_image") or "").strip()
            initial_ref_cap = decode_data_url_to_capture(raw_ref_img) if raw_ref_img else None
            if not goal and initial_ref_cap is not None:
                goal = (
                    "Inspect the user's attached reference screenshot and complete the implied desktop action."
                    if language.startswith("en")
                    else "Kullanıcının eklediği ekran görüntüsünü incele ve bağlama uygun masaüstü işlemini tamamla."
                )

            if not goal:
                self.emitter.emit(
                    {
                        "type": "task_error",
                        "task_id": task_id,
                        "error": "Empty task goal." if language.startswith("en") else "Boş görev açıklaması.",
                    }
                )
                return True

            prev_thread_to_join: threading.Thread | None = None
            with self._task_lock:
                if (
                    self._active_task_id is None
                    and self._active_thread is not None
                    and self._active_thread.is_alive()
                ):
                    prev_thread_to_join = self._active_thread

            if prev_thread_to_join is not None:
                prev_thread_to_join.join(timeout=0.05)

            with self._task_lock:
                if self._active_task_id is not None:
                    self.emitter.emit(
                        {
                            "type": "task_error",
                            "task_id": task_id,
                            "error": "Another task is already running." if language.startswith("en") else "Zaten çalışan bir görev var.",
                        }
                    )
                    return True
                task_abort = AbortController()
                task_steer = TaskSteerChannel(initial_reference_capture=initial_ref_cap)
                self._active_task_id = task_id
                self._active_abort = task_abort
                self._active_steer = task_steer
                self._active_language = language
                worker = threading.Thread(
                    target=self._run_worker,
                    args=(task_id, goal, provider, language, max_steps, task_abort, target_hwnd, initial_ref_cap, task_steer),
                    daemon=True,
                    name=f"OperatorTask-{task_id[:8]}",
                )
                self._active_thread = worker
                worker.start()
            return True

        if action == "shutdown":
            with self._task_lock:
                active_abort = self._active_abort
                worker = self._active_thread
            if active_abort is not None:
                active_abort.abort(source="app_quit", reason="Runner shutting down")
            self.abort_controller.abort(source="app_quit", reason="Runner shutting down")
            self.approval_gate.clear()
            if worker is not None and worker.is_alive():
                worker.join(timeout=1.0)
            return False

        return True

    def _run_worker(
        self,
        task_id: str,
        goal: str,
        provider: str,
        language: str,
        max_steps: int,
        task_abort: AbortController,
        target_hwnd: int = 0,
        reference_capture: Any = None,
        steer_channel: TaskSteerChannel | None = None,
    ) -> None:
        def _worker_emit(event: dict[str, Any]) -> None:
            self._emit_for_task(task_id, event)

        try:
            if self.dry_run:
                self._run_dry_task(
                    task_id,
                    goal,
                    language,
                    max_steps,
                    emit_fn=_worker_emit,
                    task_abort=task_abort,
                )
            else:
                run_kwargs: dict[str, Any] = {
                    "task_id": task_id,
                    "goal": goal,
                    "emit_fn": _worker_emit,
                    "provider": provider,
                    "language": language,
                    "max_steps": max_steps,
                    "abort_controller": task_abort,
                }
                try:
                    import inspect
                    sig_params = inspect.signature(self.planner.run_task).parameters
                    if target_hwnd and "preferred_hwnd" in sig_params:
                        run_kwargs["preferred_hwnd"] = target_hwnd
                    if reference_capture is not None and "reference_capture" in sig_params:
                        run_kwargs["reference_capture"] = reference_capture
                    if steer_channel is not None and "steer_channel" in sig_params:
                        run_kwargs["steer_channel"] = steer_channel
                except Exception:
                    pass
                self.planner.run_task(**run_kwargs)
        except Exception as exc:
            sys.stderr.write(
                f"[operator-runner] Worker exception task={task_id}: {exc}\n{traceback.format_exc()}\n"
            )
            sys.stderr.flush()
            if task_abort.is_aborted():
                is_en = language.startswith("en")
                self._emit_for_task(
                    task_id,
                    {
                        "type": "task_stopped",
                        "task_id": task_id,
                        "source": task_abort.source or "stop_button",
                        "reason": task_abort.reason
                        or ("Task stopped by user." if is_en else "Görev kullanıcı tarafından durduruldu."),
                    },
                )
            else:
                self._emit_for_task(
                    task_id,
                    {
                        "type": "task_error",
                        "task_id": task_id,
                        "error": str(exc),
                    },
                )
        finally:
            self.approval_gate.clear_task(task_id)
            with self._task_lock:
                if self._active_task_id == task_id:
                    self._active_task_id = None
                    self._active_abort = None
                    self._active_steer = None

    def _run_dry_task(
        self,
        task_id: str,
        goal: str,
        language: str,
        max_steps: int,
        emit_fn: Any = None,
        task_abort: AbortController | None = None,
    ) -> None:
        emit = emit_fn or self.emitter.emit
        ctrl = task_abort or self.abort_controller
        is_en = language.startswith("en")
        emit({"type": "task_started", "task_id": task_id, "goal": goal})
        emit(
            {
                "type": "step_update",
                "task_id": task_id,
                "step_index": 1,
                "max_steps": max_steps,
                "phase": "observing",
                "label": "Dry-run observation" if is_en else "Deneme gözlemi",
                "strategy": "direct",
            }
        )
        if ctrl.wait(0.05):
            emit(
                {
                    "type": "task_stopped",
                    "task_id": task_id,
                    "source": ctrl.source or "stop_button",
                    "reason": ctrl.reason or "Aborted in dry-run",
                }
            )
            return
        emit(
            {
                "type": "task_completed",
                "task_id": task_id,
                "summary": f"Dry-run completed: {goal}" if is_en else f"Deneme tamamlandı: {goal}",
                "steps_executed": 1,
            }
        )


def _configure_stdio() -> Any:
    raw_stdout = sys.__stdout__ or sys.stdout
    if hasattr(raw_stdout, "reconfigure"):
        raw_stdout.reconfigure(encoding="utf-8", errors="replace")
    if hasattr(sys.stderr, "reconfigure"):
        sys.stderr.reconfigure(encoding="utf-8", errors="replace")
    if hasattr(sys.stdin, "reconfigure"):
        sys.stdin.reconfigure(encoding="utf-8", errors="replace")
    # Redirect stray print() calls to stderr so stdout stays strictly JSONL.
    sys.stdout = sys.stderr
    return raw_stdout


def main(argv: list[str] | None = None) -> int:
    raw_stdout = _configure_stdio()
    ensure_dpi_awareness()

    parser = argparse.ArgumentParser(description="Bedo Operator JSONL Runner")
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Run stdio protocol loop without invoking live desktop actions or LLMs.",
    )
    args = parser.parse_args(argv)

    emitter = StdioJsonEmitter(raw_stdout)
    runner = OperatorRunner(emitter=emitter, dry_run=args.dry_run)

    uia_ok = True if args.dry_run else WindowsUIAProvider().is_available()
    vision_ok = True if args.dry_run else is_vision_capture_available()
    emitter.emit(
        {
            "type": "ready",
            "version": "1.0",
            "uia_available": bool(uia_ok),
            "vision_available": bool(vision_ok),
        }
    )

    for raw_line in sys.stdin:
        line = raw_line.strip()
        if not line:
            continue
        try:
            cmd = json.loads(line)
        except json.JSONDecodeError as exc:
            sys.stderr.write(f"[operator-runner] Invalid JSON line: {exc}\n")
            sys.stderr.flush()
            continue

        if not runner.handle_command(cmd):
            break

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
