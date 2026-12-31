import sys
import unittest
from pathlib import Path
from unittest.mock import MagicMock, patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "electron" / "bedo-runtime"))
with patch.dict(sys.modules, {"memory.memory_manager": MagicMock(), "pyautogui": None}):
    from actions import whatsapp as wa


class SelfDraft(unittest.TestCase):
    def test_picker(self):
        with patch.object(wa, "_load_contacts", return_value={}), patch.object(wa.os, "startfile", create=True) as launch:
            result = wa.send_whatsapp_message("a & b", recipient_name="Kendime", send_now=True)
            launch.assert_called_once_with("whatsapp://send?text=a%20%26%20b")
            self.assertIn("gönderilmedi", result)

    def test_known(self):
        contacts = {"self": {"aliases": ["kendime"], "value": "+905550000000"}}
        with patch.object(wa, "_load_contacts", return_value=contacts), patch.object(wa.os, "startfile", create=True) as launch:
            wa.send_whatsapp_message("deneme", recipient_name="myself")
            launch.assert_called_once_with("whatsapp://send?phone=905550000000&text=deneme")


if __name__ == "__main__":
    unittest.main()
