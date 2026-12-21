"""Shared data models and contracts for Bedo Operator Engine."""

from __future__ import annotations

from dataclasses import dataclass, field
from enum import Enum
from typing import Any


class TaskState(str, Enum):
    IDLE = "idle"
    RUNNING = "running"
    AWAITING_APPROVAL = "awaiting_approval"
    STOPPING = "stopping"
    COMPLETED = "completed"
    STOPPED = "stopped"
    ERROR = "error"


class RiskLevel(str, Enum):
    SAFE = "safe"
    CRITICAL = "critical"


class LocateStrategy(str, Enum):
    UIA = "uia"
    VISION = "vision"
    DIRECT = "direct"


@dataclass(frozen=True)
class TargetPoint:
    x: int
    y: int

    def to_dict(self) -> dict[str, int]:
        return {"x": int(self.x), "y": int(self.y)}

    @classmethod
    def from_dict(cls, data: dict[str, Any] | None) -> "TargetPoint | None":
        if not isinstance(data, dict):
            return None
        if "x" not in data or "y" not in data:
            return None
        try:
            return cls(x=int(round(float(data["x"]))), y=int(round(float(data["y"]))))
        except (TypeError, ValueError):
            return None


@dataclass(frozen=True)
class TargetRect:
    x: int
    y: int
    width: int
    height: int

    @property
    def area(self) -> int:
        return max(0, int(self.width)) * max(0, int(self.height))

    @property
    def right(self) -> int:
        return int(self.x) + int(self.width)

    @property
    def bottom(self) -> int:
        return int(self.y) + int(self.height)

    @property
    def center(self) -> TargetPoint:
        return TargetPoint(
            x=int(self.x) + int(self.width) // 2,
            y=int(self.y) + int(self.height) // 2,
        )

    def is_valid(self) -> bool:
        return int(self.width) > 0 and int(self.height) > 0

    def to_dict(self) -> dict[str, int]:
        return {
            "x": int(self.x),
            "y": int(self.y),
            "width": int(self.width),
            "height": int(self.height),
        }

    @classmethod
    def from_dict(cls, data: dict[str, Any] | None) -> "TargetRect | None":
        if not isinstance(data, dict):
            return None
        if "x" not in data or "y" not in data or "width" not in data or "height" not in data:
            return None
        try:
            return cls(
                x=int(round(float(data["x"]))),
                y=int(round(float(data["y"]))),
                width=int(round(float(data["width"]))),
                height=int(round(float(data["height"]))),
            )
        except (TypeError, ValueError):
            return None


@dataclass(frozen=True)
class ScreenBounds:
    x: int
    y: int
    width: int
    height: int

    @property
    def right(self) -> int:
        return int(self.x) + int(self.width)

    @property
    def bottom(self) -> int:
        return int(self.y) + int(self.height)

    def clamp_point(self, px: int, py: int) -> TargetPoint:
        max_x = self.x + max(1, self.width) - 1
        max_y = self.y + max(1, self.height) - 1
        cx = max(self.x, min(max_x, int(px)))
        cy = max(self.y, min(max_y, int(py)))
        return TargetPoint(x=cx, y=cy)

    def clamp_rect(self, rect: TargetRect) -> TargetRect:
        max_x = self.x + max(1, self.width) - 1
        max_y = self.y + max(1, self.height) - 1
        rx = max(self.x, min(max_x, int(rect.x)))
        ry = max(self.y, min(max_y, int(rect.y)))
        rw = max(1, min(int(rect.width), self.right - rx))
        rh = max(1, min(int(rect.height), self.bottom - ry))
        return TargetRect(x=rx, y=ry, width=rw, height=rh)

    def intersects_rect(self, rect: TargetRect) -> bool:
        if not rect.is_valid():
            return False
        if rect.right <= self.x or rect.x >= self.right:
            return False
        if rect.bottom <= self.y or rect.y >= self.bottom:
            return False
        return True

    def to_dict(self) -> dict[str, int]:
        return {
            "x": int(self.x),
            "y": int(self.y),
            "width": int(self.width),
            "height": int(self.height),
        }


@dataclass
class UIElementRef:
    name: str = ""
    automation_id: str = ""
    control_type: str = ""
    rect: TargetRect | None = None
    is_enabled: bool = True
    is_offscreen: bool = False
    process_name: str = ""
    window_title: str = ""
    class_name: str = ""

    def to_dict(self) -> dict[str, Any]:
        return {
            "name": self.name,
            "automation_id": self.automation_id,
            "control_type": self.control_type,
            "rect": self.rect.to_dict() if self.rect else None,
            "is_enabled": bool(self.is_enabled),
            "is_offscreen": bool(self.is_offscreen),
            "process_name": self.process_name,
            "window_title": self.window_title,
            "class_name": self.class_name,
        }


@dataclass
class LocatorResult:
    found: bool
    strategy: str = LocateStrategy.UIA.value
    rect: TargetRect | None = None
    point: TargetPoint | None = None
    label: str = ""
    confidence: float = 0.0
    element: UIElementRef | None = None
    reason: str = ""


@dataclass
class StepAction:
    action_type: str
    target_query: str = ""
    target_automation_id: str = ""
    target_control_type: str = ""
    target_window: str = ""
    locate_mode: str = "auto"
    text: str = ""
    keys: str = ""
    url: str = ""
    app: str = ""
    command: str = ""
    path: str = ""
    recipient: str = ""
    amount: int = 0
    direction: str = "down"
    duration_ms: int = 950
    point: TargetPoint | None = None
    rect: TargetRect | None = None
    som_id: int | None = None
    x_norm: float | None = None
    y_norm: float | None = None
    width_norm: float | None = None
    height_norm: float | None = None
    to_x_norm: float | None = None
    to_y_norm: float | None = None
    to_point: TargetPoint | None = None
    clear_first: bool = False
    press_enter: bool = False
    context_label: str = ""
    label_tr: str = ""
    label_en: str = ""
    summary: str = ""
    detail: str = ""
    raw: dict[str, Any] = field(default_factory=dict)

    @staticmethod
    def _parse_optional_int(val: Any) -> int | None:
        if val is None or val == "" or isinstance(val, bool):
            return None
        try:
            parsed = int(val)
            return parsed if parsed > 0 else None
        except (TypeError, ValueError):
            return None

    @staticmethod
    def _parse_optional_float(val: Any) -> float | None:
        if val is None or val == "" or isinstance(val, bool):
            return None
        try:
            return float(val)
        except (TypeError, ValueError):
            return None

    @classmethod
    def from_dict(cls, data: dict[str, Any] | None) -> "StepAction":
        if not isinstance(data, dict):
            return cls(action_type="unknown_destructive", raw={})
        raw_amount = data.get("amount", 0)
        try:
            amount_val = int(raw_amount or 0)
        except (TypeError, ValueError):
            amount_val = 0
        raw_dur = data.get("duration_ms", 950)
        try:
            dur_val = max(100, int(raw_dur or 950))
        except (TypeError, ValueError):
            dur_val = 950

        return cls(
            action_type=str(data.get("action_type") or data.get("type") or "").strip(),
            target_query=str(data.get("target_query") or data.get("target") or "").strip(),
            target_automation_id=str(data.get("target_automation_id") or data.get("automation_id") or "").strip(),
            target_control_type=str(data.get("target_control_type") or data.get("control_type") or "").strip(),
            target_window=str(data.get("target_window") or "").strip(),
            locate_mode=str(data.get("locate_mode") or "auto").strip().lower() or "auto",
            text=str(data.get("text") or ""),
            keys=str(data.get("keys") or data.get("hotkey") or "").strip(),
            url=str(data.get("url") or "").strip(),
            app=str(data.get("app") or "").strip(),
            command=str(data.get("command") or "").strip(),
            path=str(data.get("path") or "").strip(),
            recipient=str(data.get("recipient") or "").strip(),
            amount=amount_val,
            direction=str(data.get("direction") or "down").strip().lower(),
            duration_ms=dur_val,
            point=TargetPoint.from_dict(data.get("point")),
            rect=TargetRect.from_dict(data.get("rect")),
            som_id=cls._parse_optional_int(data.get("som_id")),
            x_norm=cls._parse_optional_float(data.get("x_norm")),
            y_norm=cls._parse_optional_float(data.get("y_norm")),
            width_norm=cls._parse_optional_float(data.get("width_norm")),
            height_norm=cls._parse_optional_float(data.get("height_norm")),
            to_x_norm=cls._parse_optional_float(data.get("to_x_norm")),
            to_y_norm=cls._parse_optional_float(data.get("to_y_norm")),
            to_point=TargetPoint.from_dict(data.get("to_point")),
            clear_first=bool(data.get("clear_first", False)),
            press_enter=bool(data.get("press_enter", False)),
            context_label=str(data.get("context_label") or "").strip(),
            label_tr=str(data.get("label_tr") or data.get("label") or "").strip(),
            label_en=str(data.get("label_en") or data.get("label") or "").strip(),
            summary=str(data.get("summary") or "").strip(),
            detail=str(data.get("detail") or "").strip(),
            raw=dict(data),
        )


@dataclass
class RiskAssessment:
    risk_level: RiskLevel
    requires_approval: bool
    action_type: str
    reason: str = ""
    summary: str = ""
    detail: str = ""


@dataclass
class StepPlan:
    done: bool = False
    summary: str = ""
    action: StepAction | None = None
    reasoning: str = ""
    raw: dict[str, Any] = field(default_factory=dict)


@dataclass
class ScreenCapture:
    image_bytes: bytes
    mime_type: str = "image/png"
    capture_width: int = 0
    capture_height: int = 0
    physical_width: int = 0
    physical_height: int = 0
    offset_x: int = 0
    offset_y: int = 0
    scale_x: float = 1.0
    scale_y: float = 1.0
    window_title: str = ""


@dataclass
class ExecutionResult:
    ok: bool
    message: str = ""
    strategy: str = LocateStrategy.DIRECT.value
    rect: TargetRect | None = None
    point: TargetPoint | None = None
    error_code: str = ""
