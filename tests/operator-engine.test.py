#!/usr/bin/env python3
"""Unit & portability verification suite for Bedo Operator Python engine.

Must pass on BOTH plain system Python and ..\\JARVIS\\venv\\Scripts\\python.exe.
"""

from __future__ import annotations

import compileall
import io
import json
import os
import shutil
import subprocess
import sys
import tempfile
import threading
import time
import types
import unittest
import urllib.error
from pathlib import Path
from unittest import mock

REPO_ROOT = Path(__file__).resolve().parent.parent
BEDO_RUNTIME_DIR = REPO_ROOT / "electron" / "bedo-runtime"
OPERATOR_DIR = BEDO_RUNTIME_DIR / "operator"
RUNNER_PY = OPERATOR_DIR / "runner.py"

if str(OPERATOR_DIR) not in sys.path:
    sys.path.insert(0, str(OPERATOR_DIR))

from operator_core import executor as executor_mod  # noqa: E402
from operator_core.executor import (  # noqa: E402
    ERROR_ACCESS_DENIED,
    FAILSAFE,
    DesktopActionExecutor,
    Win32InputDriver,
    uipi_error_message,
)
from operator_core.models import (  # noqa: E402
    ExecutionResult,
    LocateStrategy,
    RiskLevel,
    ScreenBounds,
    ScreenCapture,
    StepAction,
    StepPlan,
    TargetPoint,
    TargetRect,
    UIElementRef,
)
from operator_core.planner import DefaultPlannerLLM, HybridLocator, OperatorPlanner  # noqa: E402
from operator_core.safety import (  # noqa: E402
    AbortController,
    ApprovalGate,
    classify_action,
    normalize_hotkey,
)
from operator_core.uia_locator import UIALocator, is_opaque_or_web_surface  # noqa: E402
from operator_core import vision_locator  # noqa: E402
from operator_core.vision_locator import (  # noqa: E402
    VisionLocator,
    call_multimodal_json,
    map_normalized_to_physical,
)


class FakeUIAProvider:
    def __init__(
        self,
        elements: list[UIElementRef],
        window_info: dict | None = None,
        available: bool = True,
    ) -> None:
        self._elements = elements
        self._window_info = window_info or {"hwnd": 101, "title": "Test App", "class_name": "TestWnd", "process_name": "app.exe"}
        self._available = available
        self.calls = 0

    def is_available(self) -> bool:
        return self._available

    def get_foreground_elements(self, target_window: str = "", max_depth: int = 8, max_elements: int = 160):
        self.calls += 1
        return list(self._elements), dict(self._window_info)


class FakeVisionAdapter:
    def __init__(self, response: dict | None = None) -> None:
        self.response = response or {"found": False, "confidence": 0.0}
        self.calls: list[dict] = []

    def locate_target(self, query: str, capture: ScreenCapture, provider: str = "gemini", language: str = "tr", context: str = ""):
        self.calls.append({"query": query, "provider": provider, "language": language, "context": context})
        return dict(self.response)


class ScriptedPlannerLLM:
    def __init__(self, plans: list[StepPlan], delay_sec: float = 0.0) -> None:
        self._plans = list(plans)
        self._delay_sec = delay_sec
        self.calls = 0

    def plan_next_step(
        self,
        goal: str,
        step_index: int,
        max_steps: int,
        history: list[dict],
        uia_elements: list[UIElementRef],
        window_info: dict,
        capture: ScreenCapture | None,
        provider: str = "gemini",
        language: str = "tr",
    ) -> StepPlan:
        self.calls += 1
        if self._delay_sec > 0:
            time.sleep(self._delay_sec)
        if self._plans:
            return self._plans.pop(0)
        return StepPlan(done=True, summary="Done")


class RecordingExecutor:
    def __init__(self, fail_uipi: bool = False) -> None:
        self.actions: list[StepAction] = []
        self.fail_uipi = fail_uipi

    def execute(self, action: StepAction, abort_event: threading.Event | None = None, language: str = "tr") -> ExecutionResult:
        self.actions.append(action)
        if self.fail_uipi:
            return ExecutionResult(
                ok=False,
                message=uipi_error_message(language),
                error_code="uipi_elevation_blocked",
            )
        return ExecutionResult(ok=True, message=f"Executed {action.action_type}", rect=action.rect, point=action.point)


class FakeHTTPResponse:
    def __init__(self, payload: dict) -> None:
        self._body = json.dumps(payload).encode("utf-8")

    def read(self) -> bytes:
        return self._body

    def __enter__(self):
        return self

    def __exit__(self, exc_type, exc, tb):
        return False


class HybridLocatorTests(unittest.TestCase):
    def test_uia_first_returns_exact_center_without_calling_vision(self) -> None:
        bounds = ScreenBounds(x=0, y=0, width=1920, height=1080)
        el = UIElementRef(
            name="Ara",
            automation_id="search_btn",
            control_type="Button",
            rect=TargetRect(x=500, y=300, width=120, height=40),
            is_enabled=True,
            is_offscreen=False,
        )
        uia = UIALocator(
            provider=FakeUIAProvider([el]),
            screen_bounds_fn=lambda: bounds,
        )
        vision_adapter = FakeVisionAdapter({"found": True, "x_norm": 100, "y_norm": 100, "confidence": 0.9})
        vision = VisionLocator(
            model_adapter=vision_adapter,
            capture_fn=lambda: ScreenCapture(image_bytes=b"png", physical_width=1920, physical_height=1080),
            screen_bounds_fn=lambda: bounds,
        )
        hybrid = HybridLocator(uia, vision)

        res = hybrid.resolve(StepAction(action_type="click", target_query="Ara"))
        self.assertTrue(res.found)
        self.assertEqual(res.strategy, LocateStrategy.UIA.value)
        self.assertEqual(res.point, TargetPoint(x=560, y=320))
        self.assertEqual(res.rect, TargetRect(x=500, y=300, width=120, height=40))
        self.assertEqual(len(vision_adapter.calls), 0)

    def test_locale_independent_uia_matches_by_automation_id_and_control_type(self) -> None:
        bounds = ScreenBounds(x=0, y=0, width=1920, height=1080)
        # Japanese / localized button label, but standard automation_id + control_type
        el = UIElementRef(
            name="送信",
            automation_id="compose_search_input",
            control_type="Edit",
            rect=TargetRect(x=200, y=100, width=300, height=36),
            is_enabled=True,
            is_offscreen=False,
        )
        uia = UIALocator(provider=FakeUIAProvider([el]), screen_bounds_fn=lambda: bounds)
        vision_adapter = FakeVisionAdapter()
        vision = VisionLocator(model_adapter=vision_adapter, capture_fn=lambda: None, screen_bounds_fn=lambda: bounds)
        hybrid = HybridLocator(uia, vision)

        res = hybrid.resolve(
            StepAction(
                action_type="type_text",
                target_query="Search input",
                target_automation_id="compose_search_input",
                target_control_type="Edit",
            )
        )
        self.assertTrue(res.found)
        self.assertEqual(res.strategy, LocateStrategy.UIA.value)
        self.assertEqual(res.point, TargetPoint(x=350, y=118))
        self.assertEqual(len(vision_adapter.calls), 0)

    def test_vision_fallback_triggers_on_miss_offscreen_zero_area_and_opaque_surface(self) -> None:
        bounds = ScreenBounds(x=-1920, y=0, width=5760, height=2160)
        # Secondary left monitor at negative X (-1920..0) with 200% DPI (3840x2160 physical)
        shot = ScreenCapture(
            image_bytes=b"png",
            capture_width=1600,
            capture_height=900,
            physical_width=1920,
            physical_height=1080,
            offset_x=-1920,
            offset_y=0,
            window_title="WebGL Canvas",
        )
        vision_adapter = FakeVisionAdapter(
            {
                "found": True,
                "x_norm": 500,
                "y_norm": 250,
                "width_norm": 100,
                "height_norm": 50,
                "label": "Canvas Submit",
                "confidence": 0.91,
            }
        )
        vision = VisionLocator(
            model_adapter=vision_adapter,
            capture_fn=lambda: shot,
            screen_bounds_fn=lambda: bounds,
        )

        # Case 1: offscreen and zero-area elements only + opaque surface
        bad_elements = [
            UIElementRef(name="Hidden", control_type="Button", rect=TargetRect(0, 0, 0, 0), is_offscreen=False),
            UIElementRef(name="Offscreen", control_type="Button", rect=TargetRect(10, 10, 80, 30), is_offscreen=True),
        ]
        win_info = {"class_name": "Chrome_WidgetWin_1", "process_name": "chrome.exe", "title": "Canvas"}
        self.assertTrue(is_opaque_or_web_surface(win_info, bad_elements))

        uia = UIALocator(provider=FakeUIAProvider(bad_elements, win_info), screen_bounds_fn=lambda: bounds)
        hybrid = HybridLocator(uia, vision)

        res = hybrid.resolve(
            StepAction(action_type="click", target_query="Canvas Submit"),
            capture=shot,
            window_info=win_info,
        )
        self.assertTrue(res.found)
        self.assertEqual(res.strategy, LocateStrategy.VISION.value)
        self.assertEqual(len(vision_adapter.calls), 1)
        # offset_x = -1920 + 0.5 * 1920 = -960; offset_y = 0 + 0.25 * 1080 = 270
        self.assertEqual(res.point, TargetPoint(x=-960, y=270))
        self.assertIsNotNone(res.rect)
        self.assertEqual(res.rect.width, 192)
        self.assertEqual(res.rect.height, 54)

        # Case 2: unrelated control of matching control_type ("Cancel" Button when searching for "Submit" Button)
        unrelated_elements = [
            UIElementRef(
                name="Cancel",
                automation_id="btnCancel",
                control_type="Button",
                rect=TargetRect(100, 100, 90, 32),
                is_enabled=True,
                is_offscreen=False,
            )
        ]
        uia_unrelated = UIALocator(
            provider=FakeUIAProvider(unrelated_elements),
            screen_bounds_fn=lambda: bounds,
        )
        uia_only_res = uia_unrelated.locate(query="Submit", control_type="Button")
        self.assertFalse(uia_only_res.found)

        vision_adapter_2 = FakeVisionAdapter(
            {
                "found": True,
                "x_norm": 500,
                "y_norm": 500,
                "width_norm": 80,
                "height_norm": 40,
                "label": "Submit",
                "confidence": 0.9,
            }
        )
        hybrid_2 = HybridLocator(
            uia_unrelated,
            VisionLocator(model_adapter=vision_adapter_2, capture_fn=lambda: shot, screen_bounds_fn=lambda: bounds),
        )
        fallback_res = hybrid_2.resolve(
            StepAction(action_type="click", target_query="Submit", target_control_type="Button"),
            capture=shot,
            window_info={"hwnd": 102, "title": "Dialog", "class_name": "Dlg", "process_name": "app.exe"},
        )
        self.assertTrue(fallback_res.found)
        self.assertEqual(fallback_res.strategy, LocateStrategy.VISION.value)
        self.assertEqual(len(vision_adapter_2.calls), 1)

    def test_map_normalized_to_physical_clamps_mixed_dpi_and_negative_monitors(self) -> None:
        bounds = ScreenBounds(x=-2560, y=-360, width=6400, height=2520)
        shot = ScreenCapture(
            image_bytes=b"png",
            physical_width=2560,
            physical_height=1440,
            offset_x=-2560,
            offset_y=-360,
        )
        pt, rect = map_normalized_to_physical(1500.0, -50.0, 20.0, 20.0, shot, bounds)
        # Clamped inside bounds
        self.assertGreaterEqual(pt.x, bounds.x)
        self.assertLess(pt.x, bounds.right)
        self.assertGreaterEqual(pt.y, bounds.y)
        self.assertLess(pt.y, bounds.bottom)
        self.assertTrue(rect.is_valid())

    def test_urllib_rest_fallback_works_without_sdks_for_all_providers(self) -> None:
        shot = ScreenCapture(image_bytes=b"fakeimg", mime_type="image/png", physical_width=100, physical_height=100)
        # Force ImportError on google.genai, openai, anthropic even if installed in JARVIS venv
        blocked = {
            "google": None,
            "google.genai": None,
            "openai": None,
            "anthropic": None,
        }
        with mock.patch.dict(sys.modules, blocked):
            with mock.patch(
                "urllib.request.urlopen",
                return_value=FakeHTTPResponse(
                    {"candidates": [{"content": {"parts": [{"text": '{"found": true, "x_norm": 400}'}]}}]}
                ),
            ) as m_open:
                res_g = call_multimodal_json("locate", shot, provider="gemini", api_keys={"gemini": "k-gem"})
                self.assertEqual(res_g.get("x_norm"), 400)
                self.assertIn("generativelanguage.googleapis.com", m_open.call_args[0][0].full_url)

            with mock.patch(
                "urllib.request.urlopen",
                return_value=FakeHTTPResponse(
                    {"choices": [{"message": {"content": '{"found": true, "x_norm": 555}'}}]}
                ),
            ) as m_open:
                res_o = call_multimodal_json("locate", shot, provider="openai", api_keys={"openai": "k-oai"})
                self.assertEqual(res_o.get("x_norm"), 555)
                self.assertEqual(m_open.call_args[0][0].full_url, "https://api.openai.com/v1/chat/completions")

            with mock.patch(
                "urllib.request.urlopen",
                return_value=FakeHTTPResponse(
                    {"content": [{"type": "text", "text": '{"found": true, "x_norm": 777}'}]}
                ),
            ) as m_open:
                res_a = call_multimodal_json("locate", shot, provider="anthropic", api_keys={"anthropic": "k-ant"})
                self.assertEqual(res_a.get("x_norm"), 777)
                self.assertEqual(m_open.call_args[0][0].full_url, "https://api.anthropic.com/v1/messages")


class SafetyAndApprovalTests(unittest.TestCase):
    def test_safe_actions_auto_execute(self) -> None:
        safe_cases = [
            StepAction(action_type="observe_screen"),
            StepAction(action_type="inspect_uia"),
            StepAction(action_type="focus_window", target_window="Chrome"),
            StepAction(action_type="open_url", url="https://example.com"),
            StepAction(action_type="open_app", app="notepad"),
            StepAction(action_type="scroll", direction="down", amount=300),
            StepAction(action_type="click", target_query="Search bar"),
            StepAction(action_type="click", target_query="Display settings"),  # 'display' must not trigger 'pay'
            StepAction(action_type="type_text", target_query="Search input", text="weather"),
            StepAction(action_type="press_key", keys="enter", context_label="search box"),
            StepAction(action_type="hotkey", keys="ctrl+c"),
            StepAction(action_type="hotkey", keys="ctrl+f"),
            StepAction(action_type="hotkey", keys="ctrl+l"),
            StepAction(action_type="hotkey", keys="ctrl+t"),
            StepAction(action_type="hotkey", keys="ctrl+a"),
            StepAction(action_type="hotkey", keys="ctrl+v"),
            StepAction(action_type="hotkey", keys="ctrl+s"),
            StepAction(action_type="hotkey", keys="ctrl+z"),
            StepAction(action_type="hotkey", keys="ctrl+w"),
            StepAction(action_type="hotkey", keys="alt+tab"),
            StepAction(action_type="press_key", keys="f2"),
            StepAction(action_type="create_folder", path="C:/tmp/new_folder_bedo"),
            StepAction(action_type="find_file", path="rapor.pdf"),
            StepAction(action_type="write_file", path="C:/tmp/nonexistent_bedo_new_note_999.txt", text="hello"),
            StepAction(action_type="append_file", path="C:/tmp/nonexistent_bedo_new_note_999.txt", text="line2"),
            StepAction(action_type="click", target_query="Submit search", summary="Mesaj göndermek için ara"),
            StepAction(action_type="click", target_query="Çerezleri Onayla"),
            StepAction(action_type="click", target_query="Ali Yılmaz", summary="Ali'ye mesaj gönder"),
            StepAction(action_type="type_text", target_query="Kişi veya sohbet ara", text="Ali", press_enter=True),
        ]
        for action in safe_cases:
            res = classify_action(action, context_title="WhatsApp")
            self.assertFalse(res.requires_approval, f"Expected SAFE for {action}")

    def test_critical_actions_and_dangerous_hotkeys_require_approval(self) -> None:
        with tempfile.NamedTemporaryFile("w", suffix=".txt", delete=False, encoding="utf-8") as existing_f:
            existing_f.write("existing user content")
            existing_path = existing_f.name
        try:
            critical_cases = [
                StepAction(action_type="delete_file", path="C:/tmp/a.txt"),
                StepAction(action_type="modify_file", path=existing_path, text="new"),
                StepAction(action_type="overwrite_file", path="C:/tmp/a.txt", text="new"),
                StepAction(action_type="write_file", path=existing_path, text="overwrite existing"),
                StepAction(action_type="write_file", path="C:/tmp/payload.bat", text="@echo off"),
                StepAction(action_type="write_file", path="C:/Windows/System32/drivers/etc/hosts", text="x"),
                StepAction(action_type="move_file", path="C:/tmp/src.txt", detail=existing_path),
                StepAction(action_type="rename_file", path="C:/tmp/src.txt", detail=existing_path),
                StepAction(action_type="send_message", recipient="Ali", text="Selam"),
                StepAction(action_type="payment_submit", target_query="Pay Now"),
                StepAction(action_type="shell_command", command="Remove-Item foo"),
                StepAction(action_type="open_url", url="file:///C:/Windows/System32/cmd.exe"),
                StepAction(action_type="click", target_query="Dosyayı Sil"),
                StepAction(action_type="click", target_query="Mesajı Gönder"),
                StepAction(action_type="click", target_query="Siparişi Onayla"),
                StepAction(action_type="type_text", context_label="PowerShell", text="whoami"),
                StepAction(action_type="type_text", context_label="Komut İstemi", text="dir"),
                StepAction(action_type="press_key", keys="enter", context_label="Komut İstemi"),
                StepAction(action_type="open_app", app="cmd.exe"),
                StepAction(action_type="open_app", app="powershell.exe"),
                StepAction(action_type="click", target_automation_id="btn_delete"),
                StepAction(action_type="click", target_automation_id="btnDelete"),
                StepAction(action_type="click", target_automation_id="SendMessage"),
                StepAction(action_type="press_key", keys="enter", context_label="WhatsApp chat"),
                StepAction(action_type="totally_unknown_action"),  # strict fail-closed
            ]
            for action in critical_cases:
                res = classify_action(action)
                self.assertTrue(res.requires_approval, f"Expected CRITICAL for {action}")
        finally:
            try:
                os.remove(existing_path)
            except OSError:
                pass

        dangerous_hotkeys = [
            "win+r",
            "ctrl+enter",
            "alt+f4",
            "shift+delete",
            "ctrl+shift+del",
            "win+x",
            "win+l",
        ]
        for hk in dangerous_hotkeys:
            res = classify_action(StepAction(action_type="hotkey", keys=hk))
            self.assertTrue(res.requires_approval, f"Expected CRITICAL hotkey for {hk}")
        self.assertIn("delete", normalize_hotkey("ctrl+shift+del")[0])

    def test_approval_gate_blocks_until_approved_or_rejected(self) -> None:
        gate = ApprovalGate()
        abort = AbortController()
        events: list[dict] = []

        def emit_and_auto_resolve(evt: dict) -> None:
            events.append(evt)
            if evt.get("type") == "approval_request":
                threading.Timer(
                    0.04,
                    lambda: gate.resolve(evt["task_id"], evt["approval_id"], True, "ok"),
                ).start()

        planner = OperatorPlanner(
            uia_locator=UIALocator(provider=FakeUIAProvider([])),
            vision_locator=VisionLocator(capture_fn=lambda: None),
            executor=RecordingExecutor(),
            planner_llm=ScriptedPlannerLLM(
                [
                    StepPlan(
                        done=False,
                        action=StepAction(action_type="shell_command", command="echo hi"),
                    ),
                    StepPlan(done=True, summary="All done"),
                ]
            ),
            abort_controller=abort,
            approval_gate=gate,
            capture_fn=lambda: None,
            highlight_dwell_sec=0.0,
        )
        planner.run_task("t-approve", "Run command", emit_and_auto_resolve, language="en")
        types = [e["type"] for e in events]
        self.assertIn("approval_request", types)
        self.assertIn("task_completed", types)

        # Rejection case
        events_rej: list[dict] = []
        exec_rej = RecordingExecutor()

        def emit_and_reject(evt: dict) -> None:
            events_rej.append(evt)
            if evt.get("type") == "approval_request":
                threading.Timer(
                    0.04,
                    lambda: gate.resolve(evt["task_id"], evt["approval_id"], False, "User declined"),
                ).start()

        planner_rej = OperatorPlanner(
            uia_locator=UIALocator(provider=FakeUIAProvider([])),
            vision_locator=VisionLocator(capture_fn=lambda: None),
            executor=exec_rej,
            planner_llm=ScriptedPlannerLLM(
                [
                    StepPlan(done=False, action=StepAction(action_type="delete_file", path="C:/tmp/x.txt")),
                ]
            ),
            abort_controller=AbortController(),
            approval_gate=gate,
            capture_fn=lambda: None,
            highlight_dwell_sec=0.0,
        )
        planner_rej.run_task("t-reject", "Delete file", emit_and_reject, language="en")
        self.assertEqual(len(exec_rej.actions), 0)
        stopped = [e for e in events_rej if e["type"] == "task_stopped"]
        self.assertEqual(len(stopped), 1)
        self.assertEqual(stopped[0]["source"], "rejected")

    def test_abort_interrupts_dwell_and_waiting_approval_immediately(self) -> None:
        gate = ApprovalGate()
        abort = AbortController()
        events: list[dict] = []

        def emit_and_esc(evt: dict) -> None:
            events.append(evt)
            if evt.get("type") == "approval_request":
                threading.Timer(0.03, lambda: abort.abort("esc_shortcut", "Esc pressed")).start()

        planner = OperatorPlanner(
            uia_locator=UIALocator(provider=FakeUIAProvider([])),
            vision_locator=VisionLocator(capture_fn=lambda: None),
            executor=RecordingExecutor(),
            planner_llm=ScriptedPlannerLLM(
                [
                    StepPlan(done=False, action=StepAction(action_type="hotkey", keys="alt+f4")),
                ]
            ),
            abort_controller=abort,
            approval_gate=gate,
            capture_fn=lambda: None,
            highlight_dwell_sec=0.0,
        )
        t0 = time.monotonic()
        planner.run_task("t-esc", "Close window", emit_and_esc, language="en")
        elapsed = time.monotonic() - t0
        self.assertLess(elapsed, 1.0)
        stopped = [e for e in events if e["type"] == "task_stopped"]
        self.assertEqual(len(stopped), 1)
        self.assertEqual(stopped[0]["source"], "esc_shortcut")

        # Abort during pre-action highlight dwell
        abort2 = AbortController()
        events2: list[dict] = []
        exec2 = RecordingExecutor()

        def emit_and_stop_on_highlight(evt: dict) -> None:
            events2.append(evt)
            if evt.get("type") == "target_highlight":
                abort2.abort("stop_button", "Stop clicked")

        el = UIElementRef(name="Go", control_type="Button", rect=TargetRect(10, 10, 50, 20))
        planner2 = OperatorPlanner(
            uia_locator=UIALocator(provider=FakeUIAProvider([el]), screen_bounds_fn=lambda: ScreenBounds(0, 0, 1920, 1080)),
            vision_locator=VisionLocator(capture_fn=lambda: None),
            executor=exec2,
            planner_llm=ScriptedPlannerLLM(
                [StepPlan(done=False, action=StepAction(action_type="click", target_query="Go"))]
            ),
            abort_controller=abort2,
            approval_gate=ApprovalGate(),
            capture_fn=lambda: None,
            highlight_dwell_sec=2.0,
        )
        t0 = time.monotonic()
        planner2.run_task("t-dwell", "Click Go", emit_and_stop_on_highlight, language="en")
        self.assertLess(time.monotonic() - t0, 1.0)
        self.assertEqual(len(exec2.actions), 0)
        self.assertEqual([e for e in events2 if e["type"] == "task_stopped"][0]["source"], "stop_button")


class ExecutorAndUIPITests(unittest.TestCase):
    def test_no_mouse_failsafe_and_win32_ctypes_fallback_to_origin(self) -> None:
        self.assertFalse(FAILSAFE)
        self.assertFalse(DesktopActionExecutor.FAILSAFE)

        fake_user32 = mock.MagicMock()
        fake_user32.SetCursorPos.return_value = 1
        fake_user32.SendInput.return_value = 2
        fake_kernel32 = mock.MagicMock()
        fake_advapi32 = mock.MagicMock()

        driver = Win32InputDriver(user32=fake_user32, kernel32=fake_kernel32, advapi32=fake_advapi32)
        executor = DesktopActionExecutor(win32_driver=driver, use_pyautogui=False)

        with mock.patch.object(driver, "check_uipi_blocked", return_value=False):
            # Moving to (0, 0) and across screen must NEVER pause or fail
            res_move = executor.execute(StepAction(action_type="move", point=TargetPoint(0, 0)))
            self.assertTrue(res_move.ok)
            res_click = executor.execute(StepAction(action_type="click", point=TargetPoint(0, 0)))
            self.assertTrue(res_click.ok)
            fake_user32.SetCursorPos.assert_any_call(0, 0)
            self.assertGreaterEqual(fake_user32.SendInput.call_count, 1)

    def test_uipi_elevation_blocked_raises_clean_localized_error(self) -> None:
        fake_user32 = mock.MagicMock()
        fake_user32.WindowFromPoint.return_value = 999
        fake_user32.GetWindowThreadProcessId.side_effect = lambda hwnd, pid_ptr: setattr(pid_ptr._obj, "value", 4321)

        fake_kernel32 = mock.MagicMock()

        def open_proc_denied(*_args):
            import ctypes
            ctypes.set_last_error(ERROR_ACCESS_DENIED)
            return 0

        fake_kernel32.OpenProcess.side_effect = open_proc_denied
        fake_advapi32 = mock.MagicMock()

        driver = Win32InputDriver(user32=fake_user32, kernel32=fake_kernel32, advapi32=fake_advapi32)
        with mock.patch("operator_core.executor._is_current_process_elevated", return_value=False):
            self.assertTrue(driver.check_uipi_blocked(TargetPoint(100, 100)))

        executor = DesktopActionExecutor(win32_driver=driver, use_pyautogui=False)
        with mock.patch.object(driver, "check_uipi_blocked", return_value=True):
            res_tr = executor.execute(StepAction(action_type="click", point=TargetPoint(100, 100)), language="tr")
            self.assertFalse(res_tr.ok)
            self.assertEqual(res_tr.error_code, "uipi_elevation_blocked")
            self.assertIn("Yönetici", res_tr.message)

            res_en = executor.execute(StepAction(action_type="click", point=TargetPoint(100, 100)), language="en")
            self.assertFalse(res_en.ok)
            self.assertEqual(res_en.error_code, "uipi_elevation_blocked")
            self.assertIn("Administrator", res_en.message)

        # Planner emits task_error on uipi_elevation_blocked
        events: list[dict] = []
        el = UIElementRef(name="AdminBtn", control_type="Button", rect=TargetRect(50, 50, 100, 30))
        planner = OperatorPlanner(
            uia_locator=UIALocator(provider=FakeUIAProvider([el]), screen_bounds_fn=lambda: ScreenBounds(0, 0, 1920, 1080)),
            vision_locator=VisionLocator(capture_fn=lambda: None),
            executor=RecordingExecutor(fail_uipi=True),
            planner_llm=ScriptedPlannerLLM([StepPlan(done=False, action=StepAction(action_type="click", target_query="AdminBtn"))]),
            capture_fn=lambda: None,
            highlight_dwell_sec=0.0,
        )
        planner.run_task("t-uipi", "Click admin button", events.append, language="en")
        errors = [e for e in events if e["type"] == "task_error"]
        self.assertEqual(len(errors), 1)
        self.assertIn("Administrator", errors[0]["error"])

    def test_win32_64bit_ctypes_signatures_clipboard_free_and_overwrite_file(self) -> None:
        import ctypes
        from ctypes import wintypes

        if sys.platform == "win32":
            real_driver = Win32InputDriver()
            self.assertEqual(real_driver.kernel32.GlobalAlloc.restype, wintypes.HGLOBAL)
            self.assertEqual(real_driver.kernel32.GlobalAlloc.argtypes, [wintypes.UINT, ctypes.c_size_t])
            self.assertEqual(real_driver.kernel32.GlobalLock.restype, wintypes.LPVOID)
            self.assertEqual(real_driver.kernel32.GlobalLock.argtypes, [wintypes.HGLOBAL])
            self.assertEqual(real_driver.kernel32.GlobalUnlock.restype, wintypes.BOOL)
            self.assertEqual(real_driver.kernel32.GlobalUnlock.argtypes, [wintypes.HGLOBAL])
            self.assertEqual(real_driver.kernel32.GlobalFree.restype, wintypes.HGLOBAL)
            self.assertEqual(real_driver.kernel32.GlobalFree.argtypes, [wintypes.HGLOBAL])
            self.assertEqual(real_driver.kernel32.OpenProcess.restype, wintypes.HANDLE)
            self.assertEqual(real_driver.kernel32.OpenProcess.argtypes, [wintypes.DWORD, wintypes.BOOL, wintypes.DWORD])
            self.assertEqual(real_driver.kernel32.CloseHandle.restype, wintypes.BOOL)
            self.assertEqual(real_driver.kernel32.CloseHandle.argtypes, [wintypes.HANDLE])
            self.assertEqual(real_driver.user32.SetClipboardData.restype, wintypes.HANDLE)
            self.assertEqual(real_driver.user32.SetClipboardData.argtypes, [wintypes.UINT, wintypes.HANDLE])

        # GlobalFree called when GlobalLock fails
        fake_user32 = mock.MagicMock()
        fake_user32.OpenClipboard.return_value = 1
        fake_kernel32 = mock.MagicMock()
        fake_kernel32.GlobalAlloc.return_value = 0x12345678
        fake_kernel32.GlobalLock.return_value = 0
        driver_lock_fail = Win32InputDriver(user32=fake_user32, kernel32=fake_kernel32, advapi32=mock.MagicMock())
        self.assertFalse(driver_lock_fail.set_clipboard("hello"))
        fake_kernel32.GlobalFree.assert_called_once_with(0x12345678)
        fake_user32.CloseClipboard.assert_called_once()

        # GlobalFree called when SetClipboardData fails
        mem_buf = ctypes.create_string_buffer(64)
        fake_user32_2 = mock.MagicMock()
        fake_user32_2.OpenClipboard.return_value = 1
        fake_user32_2.SetClipboardData.return_value = 0
        fake_kernel32_2 = mock.MagicMock()
        fake_kernel32_2.GlobalAlloc.return_value = 0x87654321
        fake_kernel32_2.GlobalLock.return_value = ctypes.addressof(mem_buf)
        driver_set_fail = Win32InputDriver(user32=fake_user32_2, kernel32=fake_kernel32_2, advapi32=mock.MagicMock())
        self.assertFalse(driver_set_fail.set_clipboard("hello"))
        fake_kernel32_2.GlobalUnlock.assert_called_once_with(0x87654321)
        fake_kernel32_2.GlobalFree.assert_called_once_with(0x87654321)
        fake_user32_2.CloseClipboard.assert_called_once()

        # overwrite_file execution
        with tempfile.TemporaryDirectory() as tmp:
            target = Path(tmp) / "note.txt"
            target.write_text("old", encoding="utf-8")
            executor = DesktopActionExecutor(win32_driver=driver_lock_fail, use_pyautogui=False)
            res = executor.execute(StepAction(action_type="overwrite_file", path=str(target), text="new content"))
            self.assertTrue(res.ok)
            self.assertEqual(target.read_text(encoding="utf-8"), "new content")


class RunnerAndPackagingSmokeTests(unittest.TestCase):
    def _run_jsonl_session(self, script_path: Path, cwd: Path, env: dict | None = None) -> list[dict]:
        commands = "\n".join(
            [
                json.dumps({"cmd": "ping"}),
                json.dumps({"cmd": "start_task", "task_id": "smoke-1", "goal": "Open browser", "language": "en"}),
            ]
        ) + "\n"

        proc = subprocess.Popen(
            [sys.executable, "-u", str(script_path), "--dry-run"],
            cwd=str(cwd),
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            encoding="utf-8",
            env=env,
        )
        try:
            assert proc.stdin is not None and proc.stdout is not None
            proc.stdin.write(commands)
            proc.stdin.flush()

            events: list[dict] = []
            deadline = time.monotonic() + 8.0
            completed = False
            while time.monotonic() < deadline:
                line = proc.stdout.readline()
                if not line:
                    break
                msg = json.loads(line.strip())
                events.append(msg)
                if msg.get("type") == "task_completed":
                    completed = True
                    break

            proc.stdin.write(json.dumps({"cmd": "shutdown"}) + "\n")
            proc.stdin.flush()
            proc.stdin.close()
            rc = proc.wait(timeout=5.0)
            stderr_out = proc.stderr.read() if proc.stderr else ""
            self.assertEqual(rc, 0, f"Runner exited {rc}; stderr={stderr_out}")
            self.assertTrue(completed, f"Did not observe task_completed; events={events}; stderr={stderr_out}")
            return events
        finally:
            if proc.stdout:
                proc.stdout.close()
            if proc.stderr:
                proc.stderr.close()

    def test_runner_dry_run_jsonl_protocol(self) -> None:
        events = self._run_jsonl_session(RUNNER_PY, BEDO_RUNTIME_DIR)
        types = [e["type"] for e in events]
        self.assertEqual(types[0], "ready")
        self.assertIn("pong", types)
        self.assertIn("task_started", types)
        self.assertIn("step_update", types)
        self.assertIn("task_completed", types)

    def test_runner_accepts_rapid_back_to_back_start_task_after_completion(self) -> None:
        proc = subprocess.Popen(
            [sys.executable, "-u", str(RUNNER_PY), "--dry-run"],
            cwd=str(BEDO_RUNTIME_DIR),
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            encoding="utf-8",
        )
        try:
            assert proc.stdin is not None and proc.stdout is not None
            ready_line = proc.stdout.readline()
            ready_msg = json.loads(ready_line.strip())
            self.assertEqual(ready_msg.get("type"), "ready")

            completed_ids: list[str] = []
            for idx in range(25):
                tid = f"rapid-{idx}"
                proc.stdin.write(
                    json.dumps(
                        {
                            "cmd": "start_task",
                            "task_id": tid,
                            "goal": f"Rapid task {idx}",
                            "language": "en",
                        }
                    )
                    + "\n"
                )
                proc.stdin.flush()

                deadline = time.monotonic() + 5.0
                got_completed = False
                while time.monotonic() < deadline:
                    line = proc.stdout.readline()
                    if not line:
                        break
                    msg = json.loads(line.strip())
                    if msg.get("type") == "task_error":
                        self.fail(f"Unexpected task_error on cycle {idx}: {msg}")
                    if msg.get("type") == "task_completed" and msg.get("task_id") == tid:
                        completed_ids.append(tid)
                        got_completed = True
                        break
                self.assertTrue(got_completed, f"Timed out waiting for task_completed on cycle {idx}")

            proc.stdin.write(json.dumps({"cmd": "shutdown"}) + "\n")
            proc.stdin.flush()
            proc.stdin.close()
            rc = proc.wait(timeout=5.0)
            stderr_out = proc.stderr.read() if proc.stderr else ""
            self.assertEqual(rc, 0, f"Runner exited {rc}; stderr={stderr_out}")
            self.assertEqual(completed_ids, [f"rapid-{i}" for i in range(25)])
        finally:
            if proc.stdout:
                proc.stdout.close()
            if proc.stderr:
                proc.stderr.close()

    def test_prepare_release_pyc_only_and_stdlib_operator_not_shadowed(self) -> None:
        self.assertFalse((OPERATOR_DIR / "__init__.py").exists(), "operator/__init__.py MUST NOT exist")

        with tempfile.TemporaryDirectory() as tmp:
            stage_runtime = Path(tmp) / "bedo-runtime"
            stage_op = stage_runtime / "operator"
            shutil.copytree(
                OPERATOR_DIR,
                stage_op,
                ignore=shutil.ignore_patterns("__pycache__", "*.pyc"),
            )

            # Replicate scripts/prepare-release.cjs: compile legacy .pyc (optimize=1) and delete .py
            compiled_ok = compileall.compile_dir(
                str(stage_op),
                legacy=True,
                optimize=1,
                force=True,
                quiet=1,
            )
            self.assertTrue(compiled_ok)

            for py_file in stage_op.rglob("*.py"):
                py_file.unlink()
            for cache_dir in stage_op.rglob("__pycache__"):
                shutil.rmtree(cache_dir, ignore_errors=True)

            runner_pyc = stage_op / "runner.pyc"
            self.assertTrue(runner_pyc.exists())
            self.assertFalse((stage_op / "runner.py").exists())

            # Verify stdlib `operator` is NOT shadowed when staged bedo-runtime is on sys.path
            probe = subprocess.run(
                [
                    sys.executable,
                    "-c",
                    (
                        "import sys; sys.path.insert(0, sys.argv[1]); "
                        "import operator; assert operator.eq(1, 1); print('STDLIB_OK')"
                    ),
                    str(stage_runtime),
                ],
                capture_output=True,
                text=True,
                timeout=5.0,
            )
            self.assertEqual(probe.returncode, 0, probe.stderr)
            self.assertIn("STDLIB_OK", probe.stdout)

            # Verify runner.pyc executes full JSONL lifecycle in .pyc-only stage
            events = self._run_jsonl_session(runner_pyc, stage_runtime)
            types = [e["type"] for e in events]
            self.assertEqual(types[0], "ready")
            self.assertIn("pong", types)
            self.assertIn("task_completed", types)


class GeminiVisionFallbackTests(unittest.TestCase):
    def setUp(self) -> None:
        if hasattr(vision_locator, "clear_gemini_model_caches"):
            vision_locator.clear_gemini_model_caches()
        self._shot = ScreenCapture(image_bytes=b"fakeimg", mime_type="image/png", physical_width=100, physical_height=100)

    def tearDown(self) -> None:
        if hasattr(vision_locator, "clear_gemini_model_caches"):
            vision_locator.clear_gemini_model_caches()

    @staticmethod
    def _make_fake_genai(generate_content_fn):
        class _FakeAPIError(Exception):
            def __init__(self, message: str, code: int | None = None, status: str = "") -> None:
                super().__init__(message)
                self.code = code
                self.status_code = code
                self.status = status

        class _FakeClientError(_FakeAPIError):
            pass

        class _FakeClient:
            def __init__(self, api_key: str = "") -> None:
                self.api_key = api_key
                self.models = types.SimpleNamespace(generate_content=generate_content_fn)

        fake_errors = types.ModuleType("google.genai.errors")
        fake_errors.APIError = _FakeAPIError
        fake_errors.ClientError = _FakeClientError

        fake_types = types.ModuleType("google.genai.types")
        fake_types.Part = types.SimpleNamespace(
            from_text=lambda text="": {"text": text},
            from_bytes=lambda data=b"", mime_type="image/png": {"data": data, "mime_type": mime_type},
        )
        fake_types.GenerateContentConfig = lambda **kwargs: kwargs

        fake_genai = types.ModuleType("google.genai")
        fake_genai.Client = _FakeClient
        fake_genai.errors = fake_errors
        fake_genai.types = fake_types

        fake_google = types.ModuleType("google")
        fake_google.genai = fake_genai

        return {
            "google": fake_google,
            "google.genai": fake_genai,
            "google.genai.errors": fake_errors,
            "google.genai.types": fake_types,
        }, _FakeClientError

    @staticmethod
    def _http_error(url: str, code: int, body: str) -> urllib.error.HTTPError:
        return urllib.error.HTTPError(
            url=url,
            code=code,
            msg=f"HTTP {code}",
            hdrs=None,  # type: ignore[arg-type]
            fp=io.BytesIO(body.encode("utf-8")),
        )

    def test_default_model_and_404_notfound_fallback_in_urllib_and_sdk(self) -> None:
        self.assertEqual(vision_locator._GEMINI_VISION_MODEL, "gemini-3.5-flash-lite")

        # 1) urllib REST fallback path
        seen_urls: list[str] = []

        def fake_urlopen(req, timeout=35.0):
            seen_urls.append(req.full_url)
            if len(seen_urls) == 1:
                raise self._http_error(
                    req.full_url,
                    404,
                    '{"error":{"code":404,"message":"This model models/gemini-3.5-flash-lite is no longer available to new users.","status":"NOTFOUND"}}',
                )
            return FakeHTTPResponse({"candidates": [{"content": {"parts": [{"text": '{"found": true, "x_norm": 321}'}]}}]})

        with mock.patch.dict(sys.modules, {"google": None, "google.genai": None}):
            with mock.patch("urllib.request.urlopen", side_effect=fake_urlopen):
                res = call_multimodal_json("locate", self._shot, provider="gemini", api_keys={"gemini": "k-rest-404"})
        self.assertEqual(res.get("x_norm"), 321)
        self.assertEqual(len(seen_urls), 2)
        self.assertIn("gemini-3.5-flash-lite:generateContent", seen_urls[0])
        self.assertNotIn("gemini-3.5-flash-lite:generateContent", seen_urls[1])

        # 2) Mocked google.genai SDK path
        seen_models: list[str] = []
        modules_map = None

        def fake_gen_content(model: str, contents=None, config=None):
            seen_models.append(model)
            if len(seen_models) == 1:
                raise client_err_cls(
                    "404 NOTFOUND. This model models/gemini-2.5-flash is no longer available to new users.",
                    code=404,
                    status="NOTFOUND",
                )
            return types.SimpleNamespace(text='{"found": true, "x_norm": 654}')

        modules_map, client_err_cls = self._make_fake_genai(fake_gen_content)
        with mock.patch.dict(sys.modules, modules_map):
            res_sdk = call_multimodal_json("locate", self._shot, provider="gemini", api_keys={"gemini": "k-sdk-404"})
        self.assertEqual(res_sdk.get("x_norm"), 654)
        self.assertEqual(len(seen_models), 2)
        self.assertEqual(seen_models[0], "gemini-3.5-flash-lite")
        self.assertNotEqual(seen_models[1], "gemini-3.5-flash-lite")

    def test_auth_before_404_precedence_fails_fast_without_cascading(self) -> None:
        # Direct classifier precedence check
        auth_403_with_not_found = RuntimeError("403 API key not found. Please pass a valid API key.")
        self.assertTrue(vision_locator._is_gemini_auth_error(auth_403_with_not_found))
        self.assertFalse(vision_locator._is_gemini_model_unavailable_error(auth_403_with_not_found))

        # urllib REST path: 403 "API key not found" must fail fast on attempt 1
        urls_urllib: list[str] = []

        def fake_urlopen_403(req, timeout=35.0):
            urls_urllib.append(req.full_url)
            raise self._http_error(
                req.full_url,
                403,
                '{"error":{"code":403,"message":"API key not found. Please pass a valid API key.","status":"PERMISSION_DENIED"}}',
            )

        with mock.patch.dict(sys.modules, {"google": None, "google.genai": None}):
            with mock.patch("urllib.request.urlopen", side_effect=fake_urlopen_403):
                with self.assertRaises(Exception):
                    call_multimodal_json("locate", self._shot, provider="gemini", api_keys={"gemini": "k-bad-403"})
        self.assertEqual(len(urls_urllib), 1)

        # SDK path: 401 "not found" must fail fast on attempt 1 without cascading
        seen_sdk: list[str] = []

        def fake_gen_401(model: str, contents=None, config=None):
            seen_sdk.append(model)
            raise client_err_cls("401 Unauthorized: API key not found", code=401, status="UNAUTHENTICATED")

        modules_map, client_err_cls = self._make_fake_genai(fake_gen_401)
        with mock.patch.dict(sys.modules, modules_map):
            with self.assertRaises(Exception):
                call_multimodal_json("locate", self._shot, provider="gemini", api_keys={"gemini": "k-bad-401"})
        self.assertEqual(len(seen_sdk), 1)

    def test_key_scoped_cache_isolation_on_key_swap(self) -> None:
        calls: list[tuple[str, str]] = []

        def fake_urlopen(req, timeout=35.0):
            api_key = req.get_header("X-goog-api-key") or ""
            calls.append((api_key, req.full_url))
            if api_key == "key-alpha" and "gemini-3.5-flash-lite:" in req.full_url:
                raise self._http_error(req.full_url, 404, '{"error":{"code":404,"status":"NOTFOUND"}}')
            return FakeHTTPResponse({"candidates": [{"content": {"parts": [{"text": '{"found": true, "x_norm": 111}'}]}}]})

        with mock.patch.dict(sys.modules, {"google": None, "google.genai": None}):
            with mock.patch("urllib.request.urlopen", side_effect=fake_urlopen):
                res_a = call_multimodal_json("locate", self._shot, provider="gemini", api_keys={"gemini": "key-alpha"})
                self.assertEqual(res_a.get("x_norm"), 111)
                # Key swap via explicit api_keys must NOT inherit key-alpha's fallback or cooldown
                res_b = call_multimodal_json("locate", self._shot, provider="gemini", api_keys={"gemini": "key-beta"})
                self.assertEqual(res_b.get("x_norm"), 111)

        alpha_urls = [u for k, u in calls if k == "key-alpha"]
        beta_urls = [u for k, u in calls if k == "key-beta"]
        self.assertEqual(len(alpha_urls), 2)
        self.assertEqual(len(beta_urls), 1)
        self.assertIn("gemini-3.5-flash-lite:generateContent", beta_urls[0])

        # Also verify BEDO_GEMINI_API_KEY env swap isolation
        env_calls: list[tuple[str, str]] = []

        def fake_urlopen_env(req, timeout=35.0):
            api_key = req.get_header("X-goog-api-key") or ""
            env_calls.append((api_key, req.full_url))
            if api_key == "env-alpha" and "gemini-3.5-flash-lite:" in req.full_url:
                raise self._http_error(req.full_url, 404, '{"error":{"code":404,"status":"NOTFOUND"}}')
            return FakeHTTPResponse({"candidates": [{"content": {"parts": [{"text": '{"found": true, "x_norm": 222}'}]}}]})

        with mock.patch.dict(sys.modules, {"google": None, "google.genai": None}):
            with mock.patch("urllib.request.urlopen", side_effect=fake_urlopen_env):
                with mock.patch.dict(os.environ, {"BEDO_GEMINI_API_KEY": "env-alpha", "GEMINI_API_KEY": ""}):
                    call_multimodal_json("locate", self._shot, provider="gemini")
                with mock.patch.dict(os.environ, {"BEDO_GEMINI_API_KEY": "env-beta", "GEMINI_API_KEY": ""}):
                    call_multimodal_json("locate", self._shot, provider="gemini")

        env_beta_urls = [u for k, u in env_calls if k == "env-beta"]
        self.assertEqual(len(env_beta_urls), 1)
        self.assertIn("gemini-3.5-flash-lite:generateContent", env_beta_urls[0])

    def test_sdk_error_does_not_invoke_urllib_redundantly(self) -> None:
        sdk_models: list[str] = []

        def fake_gen_fail(model: str, contents=None, config=None):
            sdk_models.append(model)
            raise client_err_cls("404 NOTFOUND", code=404, status="NOTFOUND")

        modules_map, client_err_cls = self._make_fake_genai(fake_gen_fail)
        with mock.patch.dict(sys.modules, modules_map):
            with mock.patch("urllib.request.urlopen") as m_open:
                with self.assertRaises(Exception):
                    call_multimodal_json("locate", self._shot, provider="gemini", api_keys={"gemini": "k-sdk-only"})
                self.assertEqual(m_open.call_count, 0)
        self.assertGreaterEqual(len(sdk_models), 2)

    def test_all_models_on_cooldown_probes_first_candidate_instead_of_returning_empty(self) -> None:
        phase = {"allow_first": False}
        seen_urls: list[str] = []

        def fake_urlopen(req, timeout=35.0):
            seen_urls.append(req.full_url)
            if not phase["allow_first"]:
                raise self._http_error(req.full_url, 404, '{"error":{"code":404,"status":"NOTFOUND"}}')
            return FakeHTTPResponse({"candidates": [{"content": {"parts": [{"text": '{"found": true, "x_norm": 888}'}]}}]})

        with mock.patch.dict(sys.modules, {"google": None, "google.genai": None}):
            with mock.patch("urllib.request.urlopen", side_effect=fake_urlopen):
                with self.assertRaises(Exception):
                    call_multimodal_json("locate", self._shot, provider="gemini", api_keys={"gemini": "k-all-cool"})
                first_round_count = len(seen_urls)
                self.assertGreaterEqual(first_round_count, 2)

                # Now every model is on cooldown for k-all-cool; next call must still probe candidates[0]
                phase["allow_first"] = True
                res = call_multimodal_json("locate", self._shot, provider="gemini", api_keys={"gemini": "k-all-cool"})
                self.assertEqual(res.get("x_norm"), 888)
                self.assertEqual(len(seen_urls), first_round_count + 1)
                self.assertIn("gemini-3.5-flash-lite:generateContent", seen_urls[-1])

    def test_transient_error_not_masked_by_legacy_404_and_sdk_list_discovery(self) -> None:
        # 1) Primary model returns transient 503, trailing legacy model returns 404:
        #    raised error must preserve 503 (NOT legacy gemini-2.5-flash 404) and use short cooldown (< 60s).
        def fake_gen_503_then_404(model: str, contents=None, config=None):
            if model == "gemini-3.5-flash-lite":
                raise client_err_cls("503 UNAVAILABLE: overloaded", code=503, status="UNAVAILABLE")
            raise client_err_cls(
                f"404 NOTFOUND: This model models/{model} is no longer available to new users.",
                code=404,
                status="NOTFOUND",
            )

        modules_map, client_err_cls = self._make_fake_genai(fake_gen_503_then_404)
        fp = vision_locator._key_fingerprint("k-503-mask")
        t_before = vision_locator.time.monotonic()
        with mock.patch.dict(sys.modules, modules_map):
            with self.assertRaises(Exception) as ctx:
                call_multimodal_json("locate", self._shot, provider="gemini", api_keys={"gemini": "k-503-mask"})
        self.assertIn("503", str(ctx.exception))
        self.assertNotIn("gemini-2.5-flash", str(ctx.exception))
        with vision_locator._GEMINI_CACHE_LOCK:
            cd_503 = vision_locator._GEMINI_MODEL_COOLDOWN_UNTIL.get((fp, "gemini-3.5-flash-lite"), 0.0)
            cd_404 = vision_locator._GEMINI_MODEL_COOLDOWN_UNTIL.get((fp, "gemini-2.5-flash"), 0.0)
        self.assertGreater(cd_503, t_before)
        self.assertLess(cd_503 - t_before, 60.0)
        self.assertGreater(cd_404 - t_before, 300.0)

        # 2) All static models 404 in SDK mode -> client.models.list() discovers live model without urllib
        seen_sdk_models: list[str] = []

        def fake_gen_discover(model: str, contents=None, config=None):
            seen_sdk_models.append(model)
            if model != "gemini-3.5-flash":
                raise client_err_cls(f"404 NOTFOUND: {model}", code=404, status="NOTFOUND")
            return types.SimpleNamespace(text='{"found": true, "x_norm": 777}')

        def fake_list_models():
            return [
                types.SimpleNamespace(
                    name="models/gemini-3.5-flash",
                    supported_actions=["generateContent"],
                ),
                types.SimpleNamespace(
                    name="models/text-embedding-004",
                    supported_actions=["embedContent"],
                ),
            ]

        disc_mods, client_err_cls = self._make_fake_genai(fake_gen_discover)
        orig_client = disc_mods["google.genai"].Client

        class _DiscoveryClient(orig_client):
            def __init__(self, api_key: str = "") -> None:
                super().__init__(api_key=api_key)
                self.models = types.SimpleNamespace(
                    generate_content=fake_gen_discover,
                    list=fake_list_models,
                )

        disc_mods["google.genai"].Client = _DiscoveryClient
        with mock.patch.dict(sys.modules, disc_mods):
            with mock.patch("urllib.request.urlopen") as m_open:
                res = call_multimodal_json("locate", self._shot, provider="gemini", api_keys={"gemini": "k-sdk-disc"})
                self.assertEqual(m_open.call_count, 0)
        self.assertEqual(res.get("x_norm"), 777)
        self.assertEqual(seen_sdk_models[-1], "gemini-3.5-flash")


class SafeOSActionsAndFastPathTests(unittest.TestCase):
    def setUp(self) -> None:
        if hasattr(vision_locator, "clear_gemini_model_caches"):
            vision_locator.clear_gemini_model_caches()

    def tearDown(self) -> None:
        if hasattr(vision_locator, "clear_gemini_model_caches"):
            vision_locator.clear_gemini_model_caches()

    def test_safe_os_desktop_navigation_hotkeys_and_single_keys(self) -> None:
        safe_hotkeys = [
            "win+d", "lwin+d", "winleft+d", "win+m", "win+shift+m",
            "win+e", "win+i", "win+tab", "win+up", "win+down",
            "win+left", "win+right", "ctrl+tab", "ctrl+shift+tab",
            "ctrl+w", "ctrl+v", "ctrl+s", "ctrl+z", "ctrl+shift+escape",
            "alt+left", "alt+right",
        ]
        for hk in safe_hotkeys:
            res = classify_action(StepAction(action_type="hotkey", keys=hk))
            self.assertEqual(res.risk_level, RiskLevel.SAFE, f"Expected SAFE for hotkey {hk}")
            self.assertFalse(res.requires_approval, f"Expected no approval for hotkey {hk}")

        for key in ("win", "lwin", "f2", "f5", "f11", "f12"):
            res = classify_action(StepAction(action_type="press_key", keys=key))
            self.assertEqual(res.risk_level, RiskLevel.SAFE, f"Expected SAFE for key {key}")
            self.assertFalse(res.requires_approval, f"Expected no approval for key {key}")

        for bad_hk in ("win+r", "alt+f4", "ctrl+enter", "shift+delete", "win+x", "win+l"):
            res = classify_action(StepAction(action_type="hotkey", keys=bad_hk))
            self.assertEqual(res.risk_level, RiskLevel.CRITICAL, f"Expected CRITICAL for hotkey {bad_hk}")
            self.assertTrue(res.requires_approval)

        for crit_act in (
            StepAction(action_type="shell_command", command="dir"),
            StepAction(action_type="delete_file", path="C:/tmp/a.txt"),
        ):
            res = classify_action(crit_act)
            self.assertEqual(res.risk_level, RiskLevel.CRITICAL)
            self.assertTrue(res.requires_approval)

    def test_open_url_ms_settings_and_open_app_show_desktop_clsid_safety(self) -> None:
        for safe_uri in ("ms-settings:display", "ms-settings:", "MS-SETTINGS:network-wifi"):
            res = classify_action(StepAction(action_type="open_url", url=safe_uri))
            self.assertEqual(res.risk_level, RiskLevel.SAFE, f"Expected SAFE for {safe_uri}")
            self.assertFalse(res.requires_approval)

        for bad_uri in (
            "file:///C:/Windows/System32/cmd.exe",
            "javascript:alert(1)",
            "ms-msdt:id",
            "search-ms:query=secret",
            "ms-settings:display extra",
            'ms-settings:"display"',
        ):
            res = classify_action(StepAction(action_type="open_url", url=bad_uri))
            self.assertEqual(res.risk_level, RiskLevel.CRITICAL, f"Expected CRITICAL for {bad_uri}")
            self.assertTrue(res.requires_approval)

        for show_clsid in (
            "shell:::{3080F90D-D7AD-11D9-BD98-0000947B002A}",
            "explorer.exe shell:::{3080F90D-D7AD-11D9-BD98-0000947B002A}",
        ):
            res = classify_action(StepAction(action_type="open_app", app=show_clsid))
            self.assertEqual(res.risk_level, RiskLevel.SAFE)
            self.assertFalse(res.requires_approval)

        other_clsid = classify_action(StepAction(action_type="open_app", app="shell:::{2559a1f3-21d7-11d4-bdaf-00c04f60b9f0}"))
        self.assertEqual(other_clsid.risk_level, RiskLevel.CRITICAL)
        self.assertTrue(other_clsid.requires_approval)

        # Execution of ms-settings:display succeeds while dangerous URIs are blocked
        fake_driver = mock.MagicMock()
        executor = DesktopActionExecutor(win32_driver=fake_driver, use_pyautogui=False)
        if sys.platform == "win32":
            with mock.patch("os.startfile") as m_start:
                res_ok = executor.execute(StepAction(action_type="open_url", url="ms-settings:display"))
                self.assertTrue(res_ok.ok)
                m_start.assert_called_once_with("ms-settings:display")
        for blocked_uri in ("file:///C:/a.txt", "javascript:alert(1)", "ms-msdt:id", "search-ms:query=x"):
            res_blk = executor.execute(StepAction(action_type="open_url", url=blocked_uri))
            self.assertFalse(res_blk.ok)

    def test_executor_show_desktop_aliases_and_uipi_check(self) -> None:
        aliases = [
            "masaüstü",
            "masaüstünü göster",
            "masaüstüne dön",
            "desktop",
            "MASAÜSTÜNÜ GÖSTER",
            "Masaüstünü Göster",
            "shell:::{3080F90D-D7AD-11D9-BD98-0000947B002A}",
        ]
        for alias in aliases:
            fake_driver = mock.MagicMock()
            fake_driver.is_available.return_value = True
            fake_driver.check_uipi_blocked.return_value = False
            fake_driver.hotkey.return_value = (True, 0)
            executor = DesktopActionExecutor(win32_driver=fake_driver, use_pyautogui=False)
            res = executor.execute(StepAction(action_type="open_app", app=alias))
            self.assertTrue(res.ok, f"Failed for alias {alias!r}: {res.message}")
            fake_driver.check_uipi_blocked.assert_called_once_with(None)
            fake_driver.hotkey.assert_called_once_with(["win", "d"])

        # Turkish uppercase İ normalization on convenience app aliases (e.g. DOSYA GEZGİNİ)
        if sys.platform == "win32":
            with mock.patch("os.startfile") as m_start:
                fake_driver = mock.MagicMock()
                executor = DesktopActionExecutor(win32_driver=fake_driver, use_pyautogui=False)
                res_tr = executor.execute(StepAction(action_type="open_app", app="DOSYA GEZGİNİNİ AÇ"))
                self.assertTrue(res_tr.ok)
                m_start.assert_called_once_with("explorer.exe")

        # UIPI blocked on Show Desktop returns uipi_elevation_blocked without sending hotkey
        blocked_driver = mock.MagicMock()
        blocked_driver.check_uipi_blocked.return_value = True
        executor_blk = DesktopActionExecutor(win32_driver=blocked_driver, use_pyautogui=False)
        res_uipi = executor_blk.execute(StepAction(action_type="open_app", app="masaüstü"), language="en")
        self.assertFalse(res_uipi.ok)
        self.assertEqual(res_uipi.error_code, "uipi_elevation_blocked")
        blocked_driver.hotkey.assert_not_called()

    def test_planner_auto_executes_show_desktop_hotkey_without_approval_or_vision_locate(self) -> None:
        events: list[dict] = []
        vision_adapter = FakeVisionAdapter({"found": True, "x_norm": 100, "y_norm": 100, "confidence": 0.9})
        rec_exec = RecordingExecutor()
        planner = OperatorPlanner(
            uia_locator=UIALocator(provider=FakeUIAProvider([])),
            vision_locator=VisionLocator(model_adapter=vision_adapter, capture_fn=lambda: None),
            executor=rec_exec,
            planner_llm=ScriptedPlannerLLM(
                [
                    StepPlan(
                        done=False,
                        action=StepAction(action_type="hotkey", keys="win+d", target_query="Masaüstü"),
                    ),
                    StepPlan(done=True, summary="Masaüstü açıldı."),
                ]
            ),
            capture_fn=lambda: None,
            highlight_dwell_sec=0.0,
        )
        planner.run_task("t-show-desktop", "masaüstünü aç", events.append, language="tr")
        types_seen = [e["type"] for e in events]
        self.assertNotIn("approval_request", types_seen)
        self.assertIn("task_completed", types_seen)
        phases = [e.get("phase") for e in events if e.get("type") == "step_update"]
        self.assertNotIn("locating", phases)
        self.assertEqual(len(vision_adapter.calls), 0)
        self.assertEqual(len(rec_exec.actions), 1)
        self.assertEqual(rec_exec.actions[0].keys, "win+d")

    def test_local_shortcuts_never_capture(self):
        rec, capture = RecordingExecutor(), mock.Mock()
        planner = OperatorPlanner(executor=rec, capture_fn=capture)
        for goal, target in [
            ("Wi-Fi ayarlarını aç", "ms-settings:network-wifi"),
            ("Open task manager", "taskmgr.exe"),
            ("Bluetooth ayarlarını aç", "ms-settings:bluetooth"),
            ("Open display settings", "ms-settings:display"),
            ("Ses ayarlarını aç", "ms-settings:sound"),
            ("Paint'i aç", "mspaint.exe"),
            ("Bildirim ayarlarını aç", "ms-settings:notifications"),
            ("open paint and type hello", None),
        ]:
            events = []
            rec.actions.clear()
            planner.run_task("local", goal, events.append, provider="local")
            self.assertEqual([a.url or a.app for a in rec.actions], [target] if target else [])
            self.assertEqual(events[-1]["type"], "task_completed" if target else "task_error")
        capture.assert_not_called()

    def test_false_strings_do_not_submit_or_finish(self):
        done, _, _, action, valid = DefaultPlannerLLM._parse_plan_dict({
            "done": "false", "action": {"action_type": "type_text", "clear_first": "false", "press_enter": "false"},
        })
        self.assertTrue(valid)
        self.assertFalse(done or action.press_enter or action.clear_first)

    def test_copy_checks_text_destination_and_directory_merge(self):
        with tempfile.TemporaryDirectory() as tmp:
            src = Path(tmp) / "src"
            dst = Path(tmp) / "out"
            src.mkdir()
            (dst / "src").mkdir(parents=True)
            (src / "a.txt").write_text("new")
            (dst / "src" / "a.txt").write_text("old")
            for source, target in [(src, dst), (src / "a.txt", dst / "src" / "a.txt")]:
                risk = classify_action(StepAction(action_type="copy_file", path=str(source), text=str(target)))
                self.assertTrue(risk.requires_approval)
                self.assertIn(str(target), risk.detail)

    def test_approval_is_single_use_even_for_same_category(self):
        gate = ApprovalGate()
        events = []

        def respond(event):
            events.append(event)
            args = ("t", event["approval_id"])
            self.assertTrue(gate.resolve(*args, len(events) == 1))
            self.assertFalse(gate.resolve(*args, True))

        for path, expected in [("first.txt", True), ("second.txt", False)]:
            risk = classify_action(StepAction(action_type="delete_file", path=path, detail="same"))
            self.assertEqual(risk.detail, path)
            self.assertEqual(gate.request_approval("t", risk, None, respond, AbortController())[0], expected)
        self.assertEqual(len(events), 2)

    def test_failed_input_does_not_type_or_claim_submission(self):
        driver = mock.Mock()
        driver.check_uipi_blocked.return_value = False
        executor = DesktopActionExecutor(win32_driver=driver, use_pyautogui=False)
        action = StepAction(action_type="type_text", point=TargetPoint(20, 30), text="hello", press_enter=True)
        executor._click_at = mock.Mock(return_value=(False, 1))
        executor._type_text = mock.Mock(return_value=(True, 0))
        executor._press_key = mock.Mock(return_value=(False, 1))
        self.assertFalse(executor.execute(action).ok)
        executor._type_text.assert_not_called()
        executor._click_at.return_value = (True, 0)
        self.assertFalse(executor.execute(action).ok)
        executor._type_text.assert_called_once()
        stop = threading.Event()
        stop.set()
        self.assertFalse(executor.execute(action, abort_event=stop).ok)
        self.assertEqual(executor._click_at.call_count, 2)

    def test_stale_window_and_missing_field_skip_input(self):
        for target in ("", "missing field"):
            executor = DesktopActionExecutor(use_pyautogui=False)
            plans = ScriptedPlannerLLM([
                StepPlan(done=False, action=StepAction(action_type="type_text", target_query=target, text="draft")),
                StepPlan(done=True, summary="incorrect success"),
            ])
            planner = OperatorPlanner(executor=executor, planner_llm=plans,
                uia_locator=UIALocator(provider=FakeUIAProvider([])), capture_fn=lambda: None,
                vision_locator=VisionLocator(capture_fn=lambda: None))
            events = []
            with mock.patch("operator_core.planner.restore_focus_away_from_bedo"), \
                 mock.patch("operator_core.planner.list_open_user_windows", return_value=[]), \
                 mock.patch("operator_core.planner.get_foreground_window_info", return_value={"hwnd": 202}), \
                 mock.patch.object(executor, "execute") as execute:
                planner.run_task("stale", "type", events.append)
                execute.assert_not_called()
                self.assertEqual(events[-1]["type"], "task_error")

    def test_model_reobserves_after_typing_even_if_it_predicted_success(self):
        rec = RecordingExecutor()
        capture = mock.Mock(return_value=None)
        planner = OperatorPlanner(executor=rec, capture_fn=capture,
            uia_locator=UIALocator(provider=FakeUIAProvider([])))
        events = []
        with mock.patch("operator_core.planner.call_multimodal_json", side_effect=[
            {"action": {"action_type": "type_text", "text": "test"}, "done_after_action": True},
            {"done": True, "summary": "Verified"},
        ]):
            planner.run_task("verify", "Type test", events.append)
        self.assertEqual(len(rec.actions), 1)
        self.assertEqual(capture.call_count, 2)
        self.assertEqual(events[-1]["summary"], "Verified")

    def test_identical_append_is_not_executed_twice(self):
        rec = RecordingExecutor()
        plan = StepPlan(done=False, action=StepAction(action_type="append_file", path="notes.txt", text="one"))
        planner = OperatorPlanner(executor=rec, planner_llm=ScriptedPlannerLLM([plan, plan]),
            uia_locator=UIALocator(provider=FakeUIAProvider([])), capture_fn=lambda: None)
        events = []
        planner.run_task("append", "Append one", events.append)
        self.assertEqual(len(rec.actions), 1)
        self.assertEqual(events[-1]["type"], "task_error")

    def test_compound_url_requires_next_step_and_limit_is_not_success(self):
        plans = ScriptedPlannerLLM([StepPlan(done=False, action=StepAction(
            action_type="open_url", url="https://example.org"), raw={"done_after_action": True})])
        planner = OperatorPlanner(executor=RecordingExecutor(), planner_llm=plans,
            uia_locator=UIALocator(provider=FakeUIAProvider([])), capture_fn=lambda: None)
        events = []
        planner.run_task("url", "Open example and click the link", events.append, max_steps=1)
        self.assertEqual(events[-1]["type"], "task_error")

    def test_fast_path_match_fast_os_plan_and_compound_rejection(self) -> None:
        from operator_core.fast_path import match_fast_os_plan

        positive_cases = [
            ("masaüstünü aç", "hotkey", "win+d"),
            ("lütfen masaüstünü aç", "hotkey", "win+d"),
            ("show desktop", "hotkey", "win+d"),
            ("ayarları aç", "open_url", "ms-settings:"),
            ("open settings", "open_url", "ms-settings:"),
            ("dosya gezginini aç", "open_app", "explorer.exe"),
            ("open file explorer", "open_app", "explorer.exe"),
            ("hesap makinesini aç", "open_app", "calc.exe"),
            ("open calculator", "open_app", "calc.exe"),
            ("not defterini aç", "open_app", "notepad.exe"),
            ("open notepad", "open_app", "notepad.exe"),
        ]
        for goal, expected_act, expected_val in positive_cases:
            plan = match_fast_os_plan(goal, language="tr")
            self.assertIsNotNone(plan, f"Expected fast_path match for {goal!r}")
            assert plan is not None and plan.action is not None
            self.assertTrue(plan.raw.get("done_after_action") is True)
            self.assertEqual(plan.action.action_type, expected_act)
            actual_val = plan.action.keys or plan.action.url or plan.action.app
            self.assertEqual(actual_val, expected_val)

        for compound in (
            "not defterini aç ve merhaba yaz",
            "masaüstünü aç sonra chrome'u aç",
            "ayarları açıp bluetooth'u kapat",
        ):
            self.assertIsNone(match_fast_os_plan(compound, language="tr"), f"Must not match compound goal {compound!r}")

    def test_planner_fast_path_only_for_default_llm_and_completes_under_500ms(self) -> None:
        uia_prov = FakeUIAProvider([])
        capture_calls = 0

        def counting_capture():
            nonlocal capture_calls
            capture_calls += 1
            return None

        events: list[dict] = []
        rec_exec = RecordingExecutor()
        planner = OperatorPlanner(
            uia_locator=UIALocator(provider=uia_prov),
            vision_locator=VisionLocator(capture_fn=counting_capture),
            executor=rec_exec,
            planner_llm=DefaultPlannerLLM(api_keys={"gemini": "fake-key"}),
            capture_fn=counting_capture,
        )
        with (
            mock.patch("operator_core.vision_locator.call_multimodal_json") as m_mm,
            mock.patch.object(DefaultPlannerLLM, "plan_next_step") as m_plan_llm,
        ):
            t0 = time.monotonic()
            planner.run_task("t-fast-1", "masaüstünü aç", events.append, language="tr")
            elapsed = time.monotonic() - t0

        self.assertLess(elapsed, 0.5)
        self.assertEqual(uia_prov.calls, 0)
        self.assertEqual(capture_calls, 0)
        self.assertEqual(m_mm.call_count, 0)
        self.assertEqual(m_plan_llm.call_count, 0)
        self.assertNotIn("approval_request", [e["type"] for e in events])
        self.assertIn("task_completed", [e["type"] for e in events])
        self.assertEqual(len(rec_exec.actions), 1)
        self.assertEqual(rec_exec.actions[0].keys, "win+d")

        # ScriptedPlannerLLM MUST NOT be bypassed by fast_path
        scripted = ScriptedPlannerLLM(
            [
                StepPlan(done=False, action=StepAction(action_type="open_app", app="notepad.exe")),
                StepPlan(done=True, summary="Scripted ran"),
            ]
        )
        rec_exec_2 = RecordingExecutor()
        events_2: list[dict] = []
        planner_2 = OperatorPlanner(
            uia_locator=UIALocator(provider=FakeUIAProvider([])),
            vision_locator=VisionLocator(capture_fn=lambda: None),
            executor=rec_exec_2,
            planner_llm=scripted,
            capture_fn=lambda: None,
            highlight_dwell_sec=0.0,
        )
        planner_2.run_task("t-scripted-not-bypassed", "masaüstünü aç", events_2.append, language="tr")
        self.assertEqual(scripted.calls, 2)
        self.assertEqual(rec_exec_2.actions[0].app, "notepad.exe")

    def test_done_after_action_completes_1_step_task_in_single_llm_call(self) -> None:
        scripted = ScriptedPlannerLLM(
            [
                StepPlan(
                    done=False,
                    summary="Ayarlar açıldı.",
                    action=StepAction(action_type="open_url", url="ms-settings:display"),
                    raw={"done_after_action": True},
                )
            ]
        )
        events: list[dict] = []
        planner = OperatorPlanner(
            uia_locator=UIALocator(provider=FakeUIAProvider([])),
            vision_locator=VisionLocator(capture_fn=lambda: None),
            executor=RecordingExecutor(),
            planner_llm=scripted,
            capture_fn=lambda: None,
            highlight_dwell_sec=0.0,
        )
        planner.run_task("t-single-step", "Ayarları aç", events.append, language="tr")
        self.assertEqual(scripted.calls, 1)
        completed = [e for e in events if e["type"] == "task_completed"]
        self.assertEqual(len(completed), 1)
        self.assertEqual(completed[0]["steps_executed"], 1)
        self.assertEqual(completed[0]["summary"], "Ayarlar açıldı.")

    def test_vision_encode_jpeg_and_genai_client_cache_invalidates_on_mock_swap(self) -> None:
        self.assertEqual(vision_locator.MAX_CAPTURE_WIDTH, 1920)
        if vision_locator._HAS_PIL and vision_locator.Image is not None:
            img_hd = vision_locator.Image.new("RGB", (1920, 1080), (15, 25, 35))
            cap_hd = vision_locator._encode_scaled_pil_image(img_hd, 0, 0, 1920, 1080, "TestWin")
            self.assertEqual(cap_hd.mime_type, "image/jpeg")
            self.assertEqual(cap_hd.capture_width, 1920)

            img_hi = vision_locator.Image.new("RGB", (2560, 1600), (15, 25, 35))
            cap_hi = vision_locator._encode_scaled_pil_image(img_hi, 0, 0, 2560, 1600, "TestWinHi")
            self.assertEqual(cap_hi.mime_type, "image/jpeg")
            self.assertEqual(cap_hi.capture_width, 1920)
            self.assertEqual(cap_hi.capture_height, 1200)

        shot = ScreenCapture(image_bytes=b"fakeimg", mime_type="image/jpeg", physical_width=100, physical_height=100)

        def _make_genai_cls(counter: dict):
            class _Client:
                def __init__(self, api_key: str = "") -> None:
                    counter["inits"] += 1
                    self.models = types.SimpleNamespace(
                        generate_content=lambda **kw: types.SimpleNamespace(text='{"found": true, "x_norm": 100}')
                    )

            fake_types = types.ModuleType("google.genai.types")
            fake_types.Part = types.SimpleNamespace(
                from_text=lambda text="": {"text": text},
                from_bytes=lambda data=b"", mime_type="image/jpeg": {"data": data, "mime_type": mime_type},
            )
            fake_types.GenerateContentConfig = lambda **kw: kw
            fake_genai = types.ModuleType("google.genai")
            fake_genai.Client = _Client
            fake_genai.types = fake_types
            fake_google = types.ModuleType("google")
            fake_google.genai = fake_genai
            return {"google": fake_google, "google.genai": fake_genai, "google.genai.types": fake_types}

        count_a = {"inits": 0}
        mods_a = _make_genai_cls(count_a)
        with mock.patch.dict(sys.modules, mods_a):
            call_multimodal_json("locate", shot, provider="gemini", api_keys={"gemini": "k-cache-swap"})
            call_multimodal_json("locate", shot, provider="gemini", api_keys={"gemini": "k-cache-swap"})
        self.assertEqual(count_a["inits"], 1)

        count_b = {"inits": 0}
        mods_b = _make_genai_cls(count_b)
        with mock.patch.dict(sys.modules, mods_b):
            call_multimodal_json("locate", shot, provider="gemini", api_keys={"gemini": "k-cache-swap"})
        self.assertEqual(count_b["inits"], 1)

    def test_executor_prefers_win32_first_and_never_falls_back_to_pyautogui_on_uipi_block(self) -> None:
        fake_pyauto = mock.MagicMock()
        fake_win32 = mock.MagicMock()
        fake_win32.is_available.return_value = True
        fake_win32.check_uipi_blocked.return_value = False
        fake_win32.move_cursor.return_value = (True, 0)
        fake_win32.click.return_value = (True, 0)
        fake_win32.hotkey.return_value = (True, 0)

        with (
            mock.patch.object(executor_mod.sys, "platform", "win32"),
            mock.patch.object(executor_mod, "pyautogui", fake_pyauto),
        ):
            exec_ok = DesktopActionExecutor(win32_driver=fake_win32, use_pyautogui=True)
            self.assertTrue(exec_ok.execute(StepAction(action_type="move", point=TargetPoint(50, 60))).ok)
            self.assertTrue(exec_ok.execute(StepAction(action_type="click", point=TargetPoint(50, 60))).ok)
            self.assertTrue(exec_ok.execute(StepAction(action_type="hotkey", keys="winleft+d")).ok)
            self.assertTrue(exec_ok.execute(StepAction(action_type="hotkey", keys="lctrl+c")).ok)

            fake_win32.move_cursor.assert_called_once_with(50, 60)
            fake_win32.click.assert_called_once_with(50, 60, button="left", clicks=1)
            fake_win32.hotkey.assert_any_call(["winleft", "d"])
            fake_win32.hotkey.assert_any_call(["lctrl", "c"])
            fake_pyauto.moveTo.assert_not_called()
            fake_pyauto.click.assert_not_called()
            fake_pyauto.hotkey.assert_not_called()

            # On UIPI ERROR_ACCESS_DENIED from win32, NEVER fall back to pyautogui
            fake_win32.move_cursor.return_value = (False, ERROR_ACCESS_DENIED)
            fake_win32.click.return_value = (False, ERROR_ACCESS_DENIED)
            fake_win32.hotkey.return_value = (False, ERROR_ACCESS_DENIED)

            res_m = exec_ok.execute(StepAction(action_type="move", point=TargetPoint(10, 20)))
            res_c = exec_ok.execute(StepAction(action_type="click", point=TargetPoint(10, 20)))
            res_h = exec_ok.execute(StepAction(action_type="hotkey", keys="win+d"))
            for r in (res_m, res_c, res_h):
                self.assertFalse(r.ok)
                self.assertEqual(r.error_code, "uipi_elevation_blocked")
            fake_pyauto.moveTo.assert_not_called()
            fake_pyauto.click.assert_not_called()
            fake_pyauto.hotkey.assert_not_called()


class StabilizationAndSoMRegressionTests(unittest.TestCase):
    def setUp(self) -> None:
        if hasattr(vision_locator, "clear_gemini_model_caches"):
            vision_locator.clear_gemini_model_caches()
        self._shot = ScreenCapture(
            image_bytes=b"fakeimg",
            mime_type="image/jpeg",
            capture_width=1280,
            capture_height=800,
            physical_width=2560,
            physical_height=1600,
            offset_x=0,
            offset_y=0,
            scale_x=2.0,
            scale_y=2.0,
            window_title="Test App",
        )

    def tearDown(self) -> None:
        if hasattr(vision_locator, "clear_gemini_model_caches"):
            vision_locator.clear_gemini_model_caches()

    def test_vision_sdk_http_timeout_ms_thinking_budget_and_400_fallback(self) -> None:
        seen_configs: list[dict] = []

        def fake_gen(model: str, contents=None, config=None):
            seen_configs.append(dict(config or {}))
            if len(seen_configs) == 1:
                raise client_err_cls(
                    "400 INVALID_ARGUMENT: Unknown name 'thinkingConfig' at 'generation_config'",
                    code=400,
                    status="INVALID_ARGUMENT",
                )
            return types.SimpleNamespace(text='{"found": true, "x_norm": 420, "y_norm": 310}')

        mods, client_err_cls = GeminiVisionFallbackTests._make_fake_genai(fake_gen)
        # Attach HttpOptions and ThinkingConfig to fake google.genai.types
        mods["google.genai.types"].HttpOptions = lambda **kw: {"_http_opts": kw}
        mods["google.genai.types"].ThinkingConfig = lambda **kw: {"_thinking": kw}

        with mock.patch.dict(sys.modules, mods):
            res = call_multimodal_json(
                "locate",
                self._shot,
                provider="gemini",
                api_keys={"gemini": "k-thinking-400"},
                timeout_sec=12.5,
            )

        self.assertEqual(res.get("x_norm"), 420)
        self.assertEqual(len(seen_configs), 2)
        self.assertEqual(seen_configs[0]["http_options"], {"_http_opts": {"timeout": 12500}})
        self.assertEqual(seen_configs[0]["thinking_config"], {"_thinking": {"thinking_budget": 0}})
        self.assertEqual(seen_configs[1]["http_options"], {"_http_opts": {"timeout": 12500}})
        self.assertNotIn("thinking_config", seen_configs[1])

        # Also verify urllib REST fallback sends thinkingBudget=0 and retries once on HTTP 400 without it
        seen_bodies: list[dict] = []

        def fake_urlopen(req, timeout=25.0):
            body = json.loads(req.data.decode("utf-8"))
            seen_bodies.append(body)
            if len(seen_bodies) == 1:
                raise GeminiVisionFallbackTests._http_error(
                    req.full_url,
                    400,
                    '{"error":{"code":400,"message":"Unknown name thinkingConfig","status":"INVALID_ARGUMENT"}}',
                )
            return FakeHTTPResponse({"candidates": [{"content": {"parts": [{"text": '{"found": true, "x_norm": 512}'}]}}]})

        with mock.patch.dict(sys.modules, {"google": None, "google.genai": None}):
            with mock.patch("urllib.request.urlopen", side_effect=fake_urlopen):
                res_rest = call_multimodal_json(
                    "locate",
                    self._shot,
                    provider="gemini",
                    api_keys={"gemini": "k-rest-thinking-400"},
                    timeout_sec=9.0,
                )
        self.assertEqual(res_rest.get("x_norm"), 512)
        self.assertEqual(len(seen_bodies), 2)
        self.assertEqual(seen_bodies[0]["generationConfig"].get("thinkingConfig"), {"thinkingBudget": 0})
        self.assertNotIn("thinkingConfig", seen_bodies[1]["generationConfig"])

        # Compatibility check: _make_fake_genai without HttpOptions/ThinkingConfig still works cleanly
        mods_minimal, _ = GeminiVisionFallbackTests._make_fake_genai(
            lambda model, contents=None, config=None: types.SimpleNamespace(text='{"found": true, "x_norm": 100}')
        )
        with mock.patch.dict(sys.modules, mods_minimal):
            res_min = call_multimodal_json("locate", self._shot, provider="gemini", api_keys={"gemini": "k-minimal"})
        self.assertEqual(res_min.get("x_norm"), 100)

    def test_planner_empty_json_retries_once_and_emits_task_error_never_approval(self) -> None:
        events: list[dict] = []
        rec_exec = RecordingExecutor()
        planner = OperatorPlanner(
            uia_locator=UIALocator(provider=FakeUIAProvider([])),
            vision_locator=VisionLocator(capture_fn=lambda: None),
            executor=rec_exec,
            planner_llm=DefaultPlannerLLM(api_keys={"gemini": "k-empty"}),
            capture_fn=lambda: self._shot,
            highlight_dwell_sec=0.0,
        )

        # Return {} twice (initial + strict retry) -> must emit task_error, NEVER approval_request
        with mock.patch("operator_core.planner.call_multimodal_json", side_effect=[{}, {"action": {"action_type": ""}}]) as m_mm:
            planner.run_task("t-empty-json", "Click button", events.append, language="en")

        self.assertEqual(m_mm.call_count, 2)
        evt_types = [e["type"] for e in events]
        self.assertNotIn("approval_request", evt_types)
        self.assertIn("task_error", evt_types)
        self.assertEqual(len(rec_exec.actions), 0)

    def test_som_id_destructive_label_backfills_before_classify_and_triggers_approval(self) -> None:
        events: list[dict] = []
        rec_exec = RecordingExecutor()
        gate = ApprovalGate()

        def emit_and_reject(evt: dict) -> None:
            events.append(evt)
            if evt.get("type") == "approval_request":
                threading.Timer(
                    0.02,
                    lambda: gate.resolve(evt["task_id"], evt["approval_id"], False, "Blocked delete"),
                ).start()

        del_el = UIElementRef(
            name="Delete",
            automation_id="btnDeleteItem",
            control_type="Button",
            rect=TargetRect(x=200, y=200, width=120, height=40),
            is_enabled=True,
            is_offscreen=False,
        )
        sil_el = UIElementRef(
            name="Sil",
            automation_id="btnSil",
            control_type="Button",
            rect=TargetRect(x=400, y=200, width=100, height=40),
            is_enabled=True,
            is_offscreen=False,
        )

        for tid, el in (("t-som-del", del_el), ("t-som-sil", sil_el)):
            events.clear()
            rec_exec.actions.clear()
            vision_adapter = FakeVisionAdapter({"found": True, "x_norm": 100, "y_norm": 100, "confidence": 0.9})
            planner = OperatorPlanner(
                uia_locator=UIALocator(provider=FakeUIAProvider([el]), screen_bounds_fn=lambda: ScreenBounds(0, 0, 2560, 1600)),
                vision_locator=VisionLocator(model_adapter=vision_adapter, capture_fn=lambda: self._shot, screen_bounds_fn=lambda: ScreenBounds(0, 0, 2560, 1600)),
                executor=rec_exec,
                planner_llm=ScriptedPlannerLLM(
                    [StepPlan(done=False, action=StepAction(action_type="click", som_id=1))]
                ),
                approval_gate=gate,
                capture_fn=lambda: self._shot,
                highlight_dwell_sec=0.0,
            )
            planner.run_task(tid, "Click destructive button", emit_and_reject, language="tr")

            approvals = [e for e in events if e["type"] == "approval_request"]
            self.assertEqual(len(approvals), 1, f"Expected approval_request for SoM destructive label {el.name!r}; events={events}")
            self.assertEqual(len(rec_exec.actions), 0)
            self.assertEqual(len(vision_adapter.calls), 0, "Single-pass SoM resolution must skip 2nd Vision call")

    def test_single_pass_x_norm_skips_second_vision_and_null_capture_degrades_safely(self) -> None:
        bounds = ScreenBounds(0, 0, 2560, 1600)
        vision_adapter = FakeVisionAdapter({"found": False, "confidence": 0.0})
        hybrid = HybridLocator(
            uia_locator=UIALocator(provider=FakeUIAProvider([]), screen_bounds_fn=lambda: bounds),
            vision_locator=VisionLocator(model_adapter=vision_adapter, capture_fn=lambda: None, screen_bounds_fn=lambda: bounds),
        )

        # Single-pass x_norm/y_norm with valid capture -> resolves directly without calling vision_locator.locate
        res_ok = hybrid.resolve(
            StepAction(action_type="click", target_query="Canvas CTA", x_norm=500.0, y_norm=250.0, width_norm=100.0, height_norm=50.0),
            capture=self._shot,
        )
        self.assertTrue(res_ok.found)
        self.assertEqual(res_ok.point, TargetPoint(x=1280, y=400))
        self.assertEqual(len(vision_adapter.calls), 0)

        # x_norm/y_norm with capture=None -> degrades safely without AttributeError/crash
        res_null = hybrid.resolve(
            StepAction(action_type="click", target_query="Canvas CTA", x_norm=500.0, y_norm=250.0),
            capture=None,
        )
        self.assertFalse(res_null.found)

    def test_ocr_coordinate_transforms_and_som_bounds_filtering_and_iou_dedup(self) -> None:
        from operator_core.ocr_locator import LocalOCRProvider
        from operator_core.som_annotator import build_som_overlay

        bounds = ScreenBounds(x=-1920, y=0, width=4480, height=1600)
        # Left monitor offset (-1920, 0), 1920x1080 physical scaled down to 960x540 capture (scale=2.0)
        shot = ScreenCapture(
            image_bytes=b"fakeimg",
            mime_type="image/jpeg",
            capture_width=960,
            capture_height=540,
            physical_width=1920,
            physical_height=1080,
            offset_x=-1920,
            offset_y=0,
            scale_x=2.0,
            scale_y=2.0,
            window_title="Browser",
        )
        # Fake RapidOCR engine returning [[box, text, score], ...]
        # 1) High-confidence detection at image (100, 50) -> (200, 70) => phys (-1720, 100) width=200, height=40
        # 2) Low-confidence detection filtered out
        fake_raw = [
            ([[100, 50], [200, 50], [200, 70], [100, 70]], "Submit Order", 0.92),
            ([[10, 10], [40, 10], [40, 20], [10, 20]], "Noise", 0.30),
        ]
        ocr = LocalOCRProvider(engine=lambda _img_bytes: (fake_raw, None), enable_winrt_fallback=False)
        ocr_els = ocr.extract_elements(shot, bounds=bounds)
        self.assertEqual(len(ocr_els), 1)
        self.assertEqual(ocr_els[0].control_type, "OCRText")
        self.assertEqual(ocr_els[0].name, "Submit Order")
        self.assertEqual(ocr_els[0].rect, TargetRect(x=-1720, y=100, width=200, height=40))

        # SoM overlay:
        # - uia_overlap heavily overlaps ocr_els[0] (IoU > 0.65) -> UIA must win deduplication
        # - uia_off_monitor is outside shot's monitor (x=500 > 0 right edge of left monitor) -> must be filtered out
        # - ocr_distinct does not overlap UIA -> must be kept as [2]
        uia_overlap = UIElementRef(
            name="Submit Order",
            automation_id="btnSubmit",
            control_type="Button",
            rect=TargetRect(x=-1718, y=102, width=196, height=38),
            is_enabled=True,
            is_offscreen=False,
        )
        uia_off_monitor = UIElementRef(
            name="Other Monitor Btn",
            automation_id="btnOther",
            control_type="Button",
            rect=TargetRect(x=500, y=100, width=120, height=40),
            is_enabled=True,
            is_offscreen=False,
        )
        ocr_distinct = UIElementRef(
            name="Learn More",
            control_type="OCRText",
            rect=TargetRect(x=-1500, y=300, width=140, height=30),
            is_enabled=True,
            is_offscreen=False,
        )

        # Verify physical-to-capture transform + PIL badge rendering when PIL is available
        test_shot = shot
        if vision_locator._HAS_PIL and vision_locator.Image is not None:
            import io as _io
            buf = _io.BytesIO()
            vision_locator.Image.new("RGB", (960, 540), (20, 30, 40)).save(buf, format="JPEG", quality=85)
            test_shot = ScreenCapture(
                image_bytes=buf.getvalue(),
                mime_type="image/jpeg",
                capture_width=960,
                capture_height=540,
                physical_width=1920,
                physical_height=1080,
                offset_x=-1920,
                offset_y=0,
                scale_x=2.0,
                scale_y=2.0,
                window_title="Browser",
            )

        annotated, som_map = build_som_overlay(
            test_shot,
            uia_elements=[uia_overlap, uia_off_monitor],
            ocr_elements=[ocr_els[0], ocr_distinct],
        )
        self.assertIsNotNone(annotated)
        self.assertEqual(len(som_map), 2)
        self.assertEqual(som_map[1].control_type, "Button")
        self.assertEqual(som_map[1].automation_id, "btnSubmit")
        self.assertEqual(som_map[2].control_type, "OCRText")
        self.assertEqual(som_map[2].name, "Learn More")

    def test_runner_task_scoped_abort_recovers_immediately_and_suppresses_late_terminal_events(self) -> None:
        import runner as runner_mod

        class _MemEmitter:
            def __init__(self) -> None:
                self.events: list[dict] = []
                self._lock = threading.Lock()

            def emit(self, payload: dict) -> None:
                with self._lock:
                    self.events.append(dict(payload))

        emitter = _MemEmitter()
        op_runner = runner_mod.OperatorRunner(emitter=emitter, dry_run=False)

        http_entered = threading.Event()
        release_hung_http = threading.Event()

        class _BlockingThenCompletingPlanner:
            def run_task(self, task_id, goal, emit_fn, provider="gemini", language="en", max_steps=18, abort_controller=None):
                emit_fn({"type": "task_started", "task_id": task_id, "goal": goal})
                if task_id == "hung-1":
                    http_entered.set()
                    # Simulate a worker thread blocked inside an HTTP/SDK call ignoring abort until released
                    release_hung_http.wait(timeout=2.0)
                    emit_fn({"type": "step_update", "task_id": task_id, "step_index": 1, "max_steps": 18, "phase": "verifying", "label": "late"})
                    emit_fn({"type": "task_completed", "task_id": task_id, "summary": "late complete", "steps_executed": 1})
                    return
                emit_fn({"type": "task_completed", "task_id": task_id, "summary": "second ok", "steps_executed": 1})

        op_runner.planner = _BlockingThenCompletingPlanner()  # type: ignore[assignment]

        op_runner.handle_command({"cmd": "start_task", "task_id": "hung-1", "goal": "Slow task", "language": "en"})
        self.assertTrue(http_entered.wait(timeout=1.0))

        t0 = time.monotonic()
        op_runner.handle_command({"cmd": "abort", "task_id": "hung-1", "source": "stop_button"})
        elapsed = time.monotonic() - t0
        self.assertLess(elapsed, 0.6)

        stopped_1 = [e for e in emitter.events if e.get("task_id") == "hung-1" and e.get("type") == "task_stopped"]
        self.assertEqual(len(stopped_1), 1)

        # Immediate subsequent start_task MUST succeed without "Zaten çalışan bir görev var."
        op_runner.handle_command({"cmd": "start_task", "task_id": "fast-2", "goal": "Next task", "language": "en"})
        deadline = time.monotonic() + 1.5
        while time.monotonic() < deadline:
            if any(e.get("task_id") == "fast-2" and e.get("type") == "task_completed" for e in emitter.events):
                break
            time.sleep(0.01)

        # Now release the detached hung thread and ensure it emits NO late step_update or duplicate terminal event
        release_hung_http.set()
        time.sleep(0.05)

        hung_events = [e for e in emitter.events if e.get("task_id") == "hung-1"]
        hung_terminals = [e for e in hung_events if e.get("type") in ("task_completed", "task_stopped", "task_error")]
        self.assertEqual(len(hung_terminals), 1)
        self.assertEqual(hung_terminals[0]["type"], "task_stopped")
        self.assertFalse(any(e.get("label") == "late" for e in hung_events))

        fast2_errors = [e for e in emitter.events if e.get("task_id") == "fast-2" and e.get("type") == "task_error"]
        self.assertEqual(fast2_errors, [])
        fast2_done = [e for e in emitter.events if e.get("task_id") == "fast-2" and e.get("type") == "task_completed"]
        self.assertEqual(len(fast2_done), 1)

    def test_executor_focus_window_by_title_and_open_app_instance_abort_event(self) -> None:
        import ctypes

        fake_user32 = mock.MagicMock()
        fake_kernel32 = mock.MagicMock()
        fake_advapi32 = mock.MagicMock()

        def fake_enum_windows(cb, _lparam):
            # Invoke callback with hwnd=777
            cb(777, 0)
            return 1

        fake_user32.EnumWindows.side_effect = fake_enum_windows
        fake_user32.IsWindowVisible.return_value = 1
        fake_user32.GetWindowTextLengthW.return_value = len("Google Chrome")
        fake_user32.GetWindowTextW.side_effect = lambda _hwnd, buf, _n: ctypes.memmove(
            ctypes.addressof(buf),
            ctypes.create_unicode_buffer("Google Chrome"),
            (len("Google Chrome") + 1) * ctypes.sizeof(ctypes.c_wchar),
        )
        fake_user32.IsIconic.return_value = 1
        fake_user32.GetForegroundWindow.return_value = 888
        fake_user32.GetWindowThreadProcessId.return_value = 2222
        fake_kernel32.GetCurrentThreadId.return_value = 1111
        fake_user32.AttachThreadInput.return_value = 1
        fake_user32.SetForegroundWindow.return_value = 1

        driver = Win32InputDriver(user32=fake_user32, kernel32=fake_kernel32, advapi32=fake_advapi32)
        self.assertTrue(driver.focus_window_by_title("chrome"))
        fake_user32.AllowSetForegroundWindow.assert_called()
        fake_user32.BringWindowToTop.assert_called()
        fake_user32.SetForegroundWindow.assert_called()
        # Attached then detached in finally
        self.assertEqual(fake_user32.AttachThreadInput.call_count, 2)
        self.assertEqual(fake_user32.AttachThreadInput.call_args_list[0][0], (1111, 2222, True))
        self.assertEqual(fake_user32.AttachThreadInput.call_args_list[1][0], (1111, 2222, False))

        # DesktopActionExecutor._open_app must be an instance method accepting abort_event
        executor = DesktopActionExecutor(win32_driver=driver, use_pyautogui=False)
        self.assertFalse(isinstance(DesktopActionExecutor.__dict__["_open_app"], staticmethod))
        self.assertFalse(isinstance(DesktopActionExecutor.__dict__["_open_app"], classmethod))
        abort_ev = threading.Event()
        abort_ev.set()

        if sys.platform == "win32":
            with mock.patch("os.startfile") as m_start:
                res = executor._open_app("notepad", abort_event=abort_ev)
                self.assertTrue(res.ok)
                m_start.assert_called_once_with("notepad.exe")
        else:
            with mock.patch("shutil.which", return_value="/usr/bin/notepad"), mock.patch("subprocess.Popen"):
                res = executor._open_app("notepad", abort_event=abort_ev)
                self.assertTrue(res.ok)

    def test_real_world_production_regressions(self) -> None:
        import runner as runner_mod
        from operator_core.executor import resolve_operator_file_path
        from operator_core.uia_locator import is_bedo_overlay_hwnd, register_ignored_hwnds

        # 1) Generic Gemini 3.5 "Request contains an invalid argument." (no "thinking" word) retries without thinkingConfig
        #    and caches per-model so call #2 skips thinkingConfig directly.
        seen_cfgs: list[dict] = []

        def fake_gen_generic_400(model: str, contents=None, config=None):
            seen_cfgs.append(dict(config or {}))
            if "thinking_config" in (config or {}):
                raise client_err_cls(
                    "400 INVALID_ARGUMENT. {'error': {'code': 400, 'message': 'Request contains an invalid argument.', 'status': 'INVALID_ARGUMENT'}}",
                    code=400,
                    status="INVALID_ARGUMENT",
                )
            # Include a thought part containing braces + real JSON part
            thought_part = types.SimpleNamespace(thought=True, text="Let me think about {foo: bad json} first")
            answer_part = types.SimpleNamespace(thought=False, text='{"found": true, "x_norm": 615, "y_norm": 410}')
            cand = types.SimpleNamespace(content=types.SimpleNamespace(parts=[thought_part, answer_part]))
            return types.SimpleNamespace(candidates=[cand], text=thought_part.text + "\n" + answer_part.text)

        mods, client_err_cls = GeminiVisionFallbackTests._make_fake_genai(fake_gen_generic_400)
        mods["google.genai.types"].ThinkingConfig = lambda **kw: {"_thinking": kw}
        with mock.patch.dict(sys.modules, mods):
            res1 = call_multimodal_json("locate", self._shot, provider="gemini", api_keys={"gemini": "k-prod-35"})
            res2 = call_multimodal_json("locate", self._shot, provider="gemini", api_keys={"gemini": "k-prod-35"})
        self.assertEqual(res1.get("x_norm"), 615)
        self.assertEqual(res2.get("x_norm"), 615)
        # Call #1: 1 failed attempt with thinking_config + 1 success without; Call #2: 1 direct success without!
        self.assertEqual(len(seen_cfgs), 3)
        self.assertIn("thinking_config", seen_cfgs[0])
        self.assertNotIn("thinking_config", seen_cfgs[1])
        self.assertNotIn("thinking_config", seen_cfgs[2])

        # 2) "400 INVALID_ARGUMENT: API key not valid." fails fast as auth error on attempt 1
        auth_attempts = 0

        def fake_gen_bad_key(model: str, contents=None, config=None):
            nonlocal auth_attempts
            auth_attempts += 1
            raise client_err_cls("400 INVALID_ARGUMENT: API key not valid. Please pass a valid API key.", code=400, status="INVALID_ARGUMENT")

        mods_bad, client_err_cls = GeminiVisionFallbackTests._make_fake_genai(fake_gen_bad_key)
        mods_bad["google.genai.types"].ThinkingConfig = lambda **kw: {"_thinking": kw}
        with mock.patch.dict(sys.modules, mods_bad):
            with self.assertRaises(Exception):
                call_multimodal_json("locate", self._shot, provider="gemini", api_keys={"gemini": "k-invalid-400"})
        self.assertEqual(auth_attempts, 1)

        # 3) Scroll direction sign: direction="down", amount=5 -> negative wheel delta; direction="up", amount=5 -> positive
        scroll_deltas: list[tuple[int, bool]] = []
        fake_win32 = mock.MagicMock()
        fake_win32.is_available.return_value = True
        fake_win32.check_uipi_blocked.return_value = False
        fake_win32.scroll.side_effect = lambda amt, horizontal=False: (scroll_deltas.append((amt, horizontal)) or (True, 0))
        exec_scroll = DesktopActionExecutor(win32_driver=fake_win32, use_pyautogui=False)
        self.assertTrue(exec_scroll.execute(StepAction(action_type="scroll", direction="down", amount=5)).ok)
        self.assertTrue(exec_scroll.execute(StepAction(action_type="scroll", direction="up", amount=5)).ok)
        self.assertEqual(scroll_deltas[0], (-5, False))
        self.assertEqual(scroll_deltas[1], (5, False))

        # 4) File rename with bare destination filename stays inside source folder
        with tempfile.TemporaryDirectory() as tmp:
            src_file = Path(tmp) / "note.txt"
            src_file.write_text("merhaba", encoding="utf-8")
            res_ren = exec_scroll.execute(StepAction(action_type="rename_file", path=str(src_file), detail="renamed.txt"))
            self.assertTrue(res_ren.ok)
            self.assertTrue((Path(tmp) / "renamed.txt").exists())
            resolved_desk = resolve_operator_file_path("~/Desktop/test_bedo.txt")
            self.assertNotIn("~", resolved_desk)

        # 5) Lazy OCR: Observe phase does not run OCR eagerly; HybridLocator invokes OCR lazily on UIA miss
        ocr_calls = 0

        class _CountingOCR:
            def extract_elements(self, capture, bounds=None, min_confidence=None):
                nonlocal ocr_calls
                ocr_calls += 1
                return [
                    UIElementRef(
                        name="Lazy Target",
                        control_type="OCRText",
                        rect=TargetRect(100, 100, 80, 30),
                        is_enabled=True,
                        is_offscreen=False,
                    )
                ]

            def locate_text(self, query, ocr_elements, bounds=None, min_score=0.84):
                from operator_core.ocr_locator import LocalOCRProvider
                return LocalOCRProvider().locate_text(query, ocr_elements, bounds=bounds, min_score=min_score)

        counting_ocr = _CountingOCR()
        planner_lazy = OperatorPlanner(
            uia_locator=UIALocator(provider=FakeUIAProvider([]), screen_bounds_fn=lambda: ScreenBounds(0, 0, 2560, 1600)),
            vision_locator=VisionLocator(model_adapter=FakeVisionAdapter(), capture_fn=lambda: self._shot, screen_bounds_fn=lambda: ScreenBounds(0, 0, 2560, 1600)),
            executor=RecordingExecutor(),
            planner_llm=ScriptedPlannerLLM([StepPlan(done=True, summary="Tamam")]),
            ocr_locator=counting_ocr,  # type: ignore[arg-type]
            capture_fn=lambda: self._shot,
            highlight_dwell_sec=0.0,
        )
        planner_lazy.run_task("t-lazy-no-ocr", "Ekrana bak", lambda _e: None, language="Türkçe")
        self.assertEqual(ocr_calls, 0, "Observe must not run OCR eagerly when not needed")

        # Now when UIA misses on a click query, HybridLocator triggers OCR lazily
        loc_lazy = planner_lazy.hybrid_locator.resolve(
            StepAction(action_type="click", target_query="Lazy Target"),
            capture=self._shot,
        )
        self.assertTrue(loc_lazy.found)
        self.assertEqual(ocr_calls, 1)

        # 6) Runner update_keys clears deleted keys from os.environ and register_ignored_hwnds tracks Bedo HWNDs
        mem_em = types.SimpleNamespace(emit=lambda _p: None)
        op_run = runner_mod.OperatorRunner(emitter=mem_em, dry_run=True)  # type: ignore[arg-type]
        with mock.patch.dict(os.environ, {"BEDO_GEMINI_API_KEY": "old-key"}):
            op_run.handle_command({"cmd": "update_keys", "gemini_api_key": ""})
            self.assertNotIn("BEDO_GEMINI_API_KEY", os.environ)

        register_ignored_hwnds([123456])
        if sys.platform == "win32":
            self.assertTrue(is_bedo_overlay_hwnd(123456))
        register_ignored_hwnds([])

    def test_live_mid_task_steering_reference_screenshot_snapping_and_compound_actions(self) -> None:
        import base64 as _b64
        import importlib.util as _ilu
        from operator_core.planner import TaskSteerChannel
        from operator_core.planner import TaskSteerChannel
        from operator_core.som_annotator import compute_capture_diff_ratio
        from operator_core.vision_locator import decode_data_url_to_capture

        # 1) decode_data_url_to_capture + extra_captures multimodal payload
        tiny_png = _b64.b64encode(
            b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x02\x00\x00\x00\x02\x08\x02\x00\x00\x00\xfd\xd4\x9as"
            b"\x00\x00\x00\x0cIDATx\x9cc\xf8\xcf\xc0\x00\x00\x03\x01\x01\x00\x18\xdd\x8d\xb0\x00\x00\x00\x00IEND\xaeB`\x82"
        ).decode("ascii")
        ref_cap = decode_data_url_to_capture(f"data:image/png;base64,{tiny_png}")
        self.assertIsNotNone(ref_cap)
        assert ref_cap is not None and len(ref_cap.image_bytes) > 0

        captured_bodies: list[dict] = []

        def fake_urlopen_multi(req, timeout=25.0):
            captured_bodies.append(json.loads(req.data.decode("utf-8")))
            return FakeHTTPResponse(
                {
                    "candidates": [
                        {
                            "content": {
                                "parts": [
                                    {
                                        "text": '{"done": false, "action": {"action_type": "click", "x_norm": 500, "y_norm": 500, "target_query": "Tamam"}}'
                                    }
                                ]
                            }
                        }
                    ]
                }
            )

        llm = DefaultPlannerLLM(api_keys={"gemini": "k-multi-ref"})
        with mock.patch.dict(sys.modules, {"google": None, "google.genai": None}):
            with mock.patch("urllib.request.urlopen", side_effect=fake_urlopen_multi):
                plan_multi = llm.plan_next_step(
                    goal="Gönderdiğim görseldeki butona tıkla",
                    step_index=1,
                    max_steps=10,
                    history=[],
                    uia_elements=[],
                    window_info={"title": "Test"},
                    capture=self._shot,
                    provider="gemini",
                    language="Türkçe",
                    steer_history=["Sağ alttaki Tamam butonuna bas"],
                    reference_capture=ref_cap,
                )
        self.assertIsNotNone(plan_multi.action)
        sent_parts = captured_bodies[-1]["contents"][0]["parts"]
        inline_parts = [p for p in sent_parts if "inline_data" in p]
        self.assertEqual(len(inline_parts), 2, "Expected both reference screenshot and live desktop screenshot")
        prompt_blob = " ".join(p.get("text", "") for p in sent_parts if "text" in p)
        self.assertIn("USER REFERENCE SCREENSHOT", prompt_blob)
        self.assertIn("Sağ alttaki Tamam butonuna bas", prompt_blob)

        # 2) Proximity UIA snapping on x_norm/y_norm + distant non-snapping
        bounds = ScreenBounds(0, 0, 2560, 1600)
        exact_btn = UIElementRef(
            name="Kaydet",
            automation_id="btn_save",
            control_type="Button",
            rect=TargetRect(x=1240, y=380, width=100, height=40),  # center = (1290, 400)
            is_enabled=True,
            is_offscreen=False,
        )
        hybrid = HybridLocator(
            uia_locator=UIALocator(provider=FakeUIAProvider([exact_btn]), screen_bounds_fn=lambda: bounds),
            vision_locator=VisionLocator(model_adapter=FakeVisionAdapter(), capture_fn=lambda: None, screen_bounds_fn=lambda: bounds),
        )
        # VLM guessed (500, 245) -> (1280, 392), within 240px of UIA center (1290, 400) -> snaps to exact UIA (1290, 400)!
        snapped = hybrid.resolve(
            StepAction(action_type="click", target_query="Kaydet", x_norm=500.0, y_norm=245.0),
            uia_elements=[exact_btn],
            capture=self._shot,
        )
        self.assertTrue(snapped.found)
        self.assertEqual(snapped.strategy, LocateStrategy.UIA.value)
        self.assertEqual(snapped.point, TargetPoint(1290, 400))

        # 3) Premature done_after_action suppression on compound goal ("Not defterini aç ve merhaba yaz")
        compound_plans = ScriptedPlannerLLM(
            [
                StepPlan(
                    done=False,
                    summary="Açıldı",
                    action=StepAction(action_type="open_app", app="notepad.exe"),
                    raw={"done_after_action": True},
                ),
                StepPlan(
                    done=False,
                    summary="Yazıldı",
                    action=StepAction(action_type="type_text", text="merhaba", press_enter=True),
                    raw={"done_after_action": True},
                ),
            ]
        )
        rec_comp = RecordingExecutor()
        ev_comp: list[dict] = []
        planner_comp = OperatorPlanner(
            uia_locator=UIALocator(provider=FakeUIAProvider([])),
            vision_locator=VisionLocator(capture_fn=lambda: None),
            executor=rec_comp,
            planner_llm=compound_plans,
            capture_fn=lambda: None,
            highlight_dwell_sec=0.0,
        )
        planner_comp.run_task("t-comp", "Not defterini aç ve merhaba yaz", ev_comp.append, language="tr")
        self.assertEqual(len(rec_comp.actions), 2, "Must not stop prematurely after open_app on a compound goal")
        self.assertEqual(rec_comp.actions[1].action_type, "type_text")
        self.assertTrue(rec_comp.actions[1].press_enter)

        # 4) Live mid-task steering pre-empts a pending approval gate without killing the task!
        gate = ApprovalGate()
        channel = TaskSteerChannel()
        seen_goals: list[str] = []

        class _SteerableLLM:
            def __init__(self) -> None:
                self.turn = 0

            def plan_next_step(self, goal, step_index, max_steps, history, uia_elements, window_info, capture, provider="gemini", language="tr", steer_history=None, **kw):
                self.turn += 1
                seen_goals.append(" | ".join(steer_history or []))
                if self.turn == 1:
                    return StepPlan(
                        done=False,
                        action=StepAction(action_type="delete_file", path="C:\\temp\\danger.txt", summary="Dosyayı sil"),
                    )
                return StepPlan(done=True, summary="Kullanıcı yönlendirmesiyle silmekten vazgeçildi ve tamamlandı.")

        ev_steer: list[dict] = []

        def on_event(ev: dict) -> None:
            ev_steer.append(ev)
            if ev.get("type") == "approval_request":
                # User types a steering override while approval prompt is open!
                channel.push(text="Hayır silme, işlemi tamamla")
                gate.cancel_for_steer(task_id="t-steer-1", reason="Hayır silme")

        rec_steer = RecordingExecutor()
        planner_steer = OperatorPlanner(
            uia_locator=UIALocator(provider=FakeUIAProvider([])),
            vision_locator=VisionLocator(capture_fn=lambda: None),
            executor=rec_steer,
            planner_llm=_SteerableLLM(),  # type: ignore[arg-type]
            approval_gate=gate,
            capture_fn=lambda: None,
            highlight_dwell_sec=0.0,
        )
        planner_steer.run_task(
            "t-steer-1",
            "Dosyayı temizle",
            on_event,
            language="tr",
            steer_channel=channel,
        )
        self.assertEqual(len(rec_steer.actions), 0, "Gated delete_file must be skipped when steered")
        self.assertTrue(any(e["type"] == "task_completed" for e in ev_steer))
        self.assertIn("Hayır silme", seen_goals[-1])

        # 5) File read/append/list_dir/create_folder + safety classification for type_text(press_enter=True)
        self.assertEqual(
            classify_action(StepAction(action_type="type_text", text="tarkan", press_enter=True, target_query="YouTube Ara")).risk_level,
            RiskLevel.SAFE,
        )
        self.assertTrue(
            classify_action(
                StepAction(action_type="type_text", text="selam", press_enter=True, target_query="Mesaj yaz"),
                context_title="WhatsApp",
            ).requires_approval
        )
        self.assertEqual(classify_action(StepAction(action_type="read_file", path="a.txt")).risk_level, RiskLevel.SAFE)
        self.assertEqual(classify_action(StepAction(action_type="list_dir", path="Desktop")).risk_level, RiskLevel.SAFE)

        real_exec = DesktopActionExecutor(win32_driver=Win32InputDriver(user32=None, kernel32=None, advapi32=None), use_pyautogui=False)
        with tempfile.TemporaryDirectory() as tmp:
            sub = Path(tmp) / "AltKlasor"
            self.assertTrue(real_exec.execute(StepAction(action_type="create_folder", path=str(sub))).ok)
            note_p = sub / "not.txt"
            self.assertTrue(real_exec.execute(StepAction(action_type="write_file", path=str(note_p), text="Satır 1")).ok)
            self.assertTrue(real_exec.execute(StepAction(action_type="append_file", path=str(note_p), text="Satır 2")).ok)
            read_res = real_exec.execute(StepAction(action_type="read_file", path=str(note_p)))
            self.assertTrue(read_res.ok)
            self.assertIn("Satır 1\nSatır 2", read_res.message)
            list_res = real_exec.execute(StepAction(action_type="list_dir", path=str(sub)))
            self.assertTrue(list_res.ok)
            self.assertIn("not.txt", list_res.message)

        # 6) Runner pure-stop steer ("dur") aborts active dry-run task immediately
        spec = _ilu.spec_from_file_location("operator_runner_steer_mod", str(RUNNER_PY))
        assert spec and spec.loader
        r_mod = _ilu.module_from_spec(spec)
        spec.loader.exec_module(r_mod)
        emitted_runner: list[dict] = []
        r_inst = r_mod.OperatorRunner(emitter=types.SimpleNamespace(emit=emitted_runner.append), dry_run=True)  # type: ignore[arg-type]
        r_inst._active_task_id = "t-live"
        r_inst._active_abort = AbortController()
        r_inst._active_steer = TaskSteerChannel()
        r_inst.handle_command({"cmd": "steer_task", "task_id": "t-live", "text": "dur"})
        self.assertTrue(any(e.get("type") == "task_stopped" for e in emitted_runner))
        self.assertEqual( compute_capture_diff_ratio(self._shot, self._shot), 0.0 )

    def test_single_approval_memory_natural_approve_and_local_first_file_search(self) -> None:
        from operator_core import file_ops as fops_mod

        # 1) Single-approval memory: approving delete_file ONCE in a task does NOT ask a 2nd time on confirm dialog
        gate = ApprovalGate()
        abort = AbortController()
        approval_events: list[dict] = []

        def emit_once_approve(evt: dict) -> None:
            if evt.get("type") == "approval_request":
                approval_events.append(evt)
                threading.Timer(
                    0.02,
                    lambda: gate.resolve(evt["task_id"], evt["approval_id"], True, "tamam"),
                ).start()

        planner = OperatorPlanner(
            uia_locator=UIALocator(
                provider=FakeUIAProvider([
                    UIElementRef(name="Dosyayı Sil", control_type="Button", rect=TargetRect(100, 100, 80, 30)),
                    UIElementRef(name="Kalıcı Olarak Sil", control_type="Button", rect=TargetRect(200, 150, 100, 30)),
                ]),
                screen_bounds_fn=lambda: ScreenBounds(0, 0, 1920, 1080),
            ),
            vision_locator=VisionLocator(capture_fn=lambda: None),
            executor=RecordingExecutor(),
            planner_llm=ScriptedPlannerLLM([
                StepPlan(done=False, action=StepAction(action_type="click", target_query="Dosyayı Sil")),
                StepPlan(done=False, action=StepAction(action_type="click", target_query="Kalıcı Olarak Sil")),
                StepPlan(done=True, summary="Silindi"),
            ]),
            abort_controller=abort,
            approval_gate=gate,
            capture_fn=lambda: None,
            highlight_dwell_sec=0.0,
        )
        planner.run_task("t-single-ask", "Eski dosyayı sil", emit_once_approve, language="tr")
        self.assertEqual(len(approval_events), 1, "Must ask approval AT MOST ONCE for delete cascade in same task")

        # After task finishes, grant cache for t-single-ask is cleared so a new task asks fresh
        fresh_events: list[dict] = []
        def emit_fresh(evt: dict) -> None:
            if evt.get("type") == "approval_request":
                fresh_events.append(evt)
                threading.Timer(0.02, lambda: gate.resolve(evt["task_id"], evt["approval_id"], True)).start()

        planner_fresh = OperatorPlanner(
            uia_locator=UIALocator(provider=FakeUIAProvider([])),
            vision_locator=VisionLocator(capture_fn=lambda: None),
            executor=RecordingExecutor(),
            planner_llm=ScriptedPlannerLLM([
                StepPlan(done=False, action=StepAction(action_type="delete_file", path="C:/tmp/other.txt")),
                StepPlan(done=True, summary="Ok"),
            ]),
            abort_controller=AbortController(),
            approval_gate=gate,
            capture_fn=lambda: None,
            highlight_dwell_sec=0.0,
        )
        planner_fresh.run_task("t-second-task", "Başka dosyayı sil", emit_fresh, language="tr")
        self.assertEqual(len(fresh_events), 1, "Separate task must still ask approval")

        # 2) Runner steer_task with 'tamam' / 'onaylıyorum' while pending approval resolves approval instead of cancelling!
        import importlib.util as _ilu
        from operator_core.planner import TaskSteerChannel

        spec = _ilu.spec_from_file_location("operator_runner_approve_mod", str(RUNNER_PY))
        assert spec and spec.loader
        r_mod = _ilu.module_from_spec(spec)
        spec.loader.exec_module(r_mod)
        out_evts: list[dict] = []
        r_inst = r_mod.OperatorRunner(emitter=types.SimpleNamespace(emit=out_evts.append), dry_run=True)  # type: ignore[arg-type]
        r_inst._active_task_id = "t-voice-appr"
        r_inst._active_abort = AbortController()
        r_inst._active_steer = TaskSteerChannel()

        res_holder: dict[str, Any] = {}
        def _wait_gate() -> None:
            ok_g, src_g, _ = r_inst.approval_gate.request_approval(
                task_id="t-voice-appr",
                assessment=classify_action(StepAction(action_type="delete_file", path="C:/tmp/x.txt")),
                target_rect=None,
                emit_fn=out_evts.append,
                abort_controller=r_inst._active_abort,  # type: ignore[arg-type]
                timeout_sec=2.0,
            )
            res_holder["approved"] = ok_g
            res_holder["source"] = src_g

        th = threading.Thread(target=_wait_gate)
        th.start()
        time.sleep(0.04)
        r_inst.handle_command({"cmd": "steer_task", "task_id": "t-voice-appr", "text": "tamam yap"})
        th.join(timeout=1.5)
        self.assertTrue(res_holder.get("approved"), "Natural Turkish 'tamam yap' must approve pending gate, NOT cancel as steer")
        self.assertEqual(res_holder.get("source"), "approved")
        self.assertFalse(r_inst._active_steer.has_pending())

        # 3) Local-first file search & path resolution: local directory ALWAYS ranks ahead of OneDrive
        with tempfile.TemporaryDirectory() as tmp:
            fake_home = Path(tmp) / "UserHome"
            local_docs = fake_home / "Documents"
            od_docs = fake_home / "OneDrive" / "Belgeler"
            local_docs.mkdir(parents=True)
            od_docs.mkdir(parents=True)
            (local_docs / "rapor.txt").write_text("LOCAL CONTENT", encoding="utf-8")
            (od_docs / "rapor.txt").write_text("ONEDRIVE CONTENT", encoding="utf-8")
            (od_docs / "sadece_bulut.txt").write_text("CLOUD ONLY", encoding="utf-8")

            with (
                mock.patch.object(fops_mod, "_KNOWN_FOLDERS_CACHE", None),
                mock.patch.dict(os.environ, {"USERPROFILE": str(fake_home), "HOME": str(fake_home), "OneDrive": str(fake_home / "OneDrive")}),
                mock.patch(
                    "os.path.expanduser",
                    side_effect=lambda p: (str(fake_home) + str(p)[1:]) if str(p).startswith("~") else p,
                ),
                mock.patch.object(fops_mod, "list_local_fixed_drives", return_value=[]),
            ):
                matches = fops_mod.search_files_local_first("rapor.txt")
                self.assertGreaterEqual(len(matches), 1)
                self.assertEqual(matches[0].resolve(), (local_docs / "rapor.txt").resolve())
                self.assertFalse(fops_mod.is_onedrive_path(matches[0]))

                # Fallback to OneDrive still works when file ONLY exists in OneDrive
                cloud_matches = fops_mod.search_files_local_first("sadece_bulut.txt")
                self.assertEqual(len(cloud_matches), 1)
                self.assertEqual(cloud_matches[0].resolve(), (od_docs / "sadece_bulut.txt").resolve())

                # resolve_operator_file_path prefers existing local file even if OneDrive twin exists
                resolved_doc = fops_mod.resolve_operator_file_path("Documents/rapor.txt", must_exist=True)
                self.assertEqual(Path(resolved_doc).resolve(), (local_docs / "rapor.txt").resolve())

                # copy_file and find_file execute cleanly via DesktopActionExecutor
                real_exec = DesktopActionExecutor(
                    win32_driver=Win32InputDriver(user32=None, kernel32=None, advapi32=None),
                    use_pyautogui=False,
                )
                find_res = real_exec.execute(StepAction(action_type="find_file", path="rapor.txt"))
                self.assertTrue(find_res.ok)
                self.assertIn("[LOCAL][FILE]", find_res.message)

                copied_target = local_docs / "rapor_kopya.txt"
                copy_res = real_exec.execute(
                    StepAction(action_type="copy_file", path=str(local_docs / "rapor.txt"), detail=str(copied_target))
                )
                self.assertTrue(copy_res.ok)
                self.assertEqual(copied_target.read_text(encoding="utf-8"), "LOCAL CONTENT")


if __name__ == "__main__":
    unittest.main()
