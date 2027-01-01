"""Decisions based on observed controls, never on a model-provided approval label."""

from operator_core.models import StepAction


def needs_target(action: StepAction) -> bool:
    if action.action_type.lower() != "type_text":
        return True
    # Plain typing is intentional for a previously focused field.
    return bool(action.target_query or action.target_automation_id or action.som_id is not None
                or action.x_norm is not None or action.y_norm is not None)


def requires_stable_window(action: StepAction) -> bool:
    return action.point is not None or action.rect is not None or action.action_type.lower() in {
        "type_text", "hotkey", "press_key", "scroll", "send_email", "send_message",
        "submit_form", "payment_submit", "purchase", "checkout", "post_message",
    }


def delete_button(action: StepAction, element, hwnd, category: str) -> tuple[int, str] | None:
    if (category != "delete_file" or action.action_type.lower() != "click" or not hwnd
            or not element or element.control_type.lower() != "button"
            or element.is_offscreen or not element.is_enabled):
        return None
    return hwnd, element.name.strip().lower()


def follows_delete(previous, current) -> bool:
    return bool(previous and current and previous[0] == current[0]
                and previous[1] in {"dosyayı sil", "dosyayi sil", "delete file"}
                and current[1] in {"kalıcı olarak sil", "kalici olarak sil", "permanently delete"})
