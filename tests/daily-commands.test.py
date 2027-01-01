import sys
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock, patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "electron/bedo-runtime"))
from bridge_ui import BridgeUI
from actions.island import handle_island_control
from actions.system_control import system_control
from wake_command import command_after_wake, complete_utterance, send_wake_audio
from wake_word import match_whisper_wake_phrase
from voice_sessions import tools_for


class DailyCommands(unittest.IsolatedAsyncioTestCase):
    def test_trigger_and_tail(self):
        for text in ("Hey Bedo, müziği durdur.", "Heybedo müziği durdur.", "Hey Be Do! müziği durdur."):
            self.assertTrue(match_whisper_wake_phrase(text))
            self.assertEqual(command_after_wake(text), "müziği durdur.")
        for text in ("Hey Bedo!", "Bedo", "Başka biri Bedo diyor", "Hey Bedo, Bedo."):
            self.assertEqual(command_after_wake(text), "")

    async def test_complete_once(self):
        sound = b'x' * 960
        silence = bytes(960)
        blocks = iter([sound] * 10 + [silence] * 17)
        text, audio = complete_utterance("Hey Bedo", sound, lambda:next(blocks),
            lambda _: "Hey Bedo, ekran parlaklığını yüzde kırk yap", lambda:True, lambda b:b==sound)
        self.assertIn("kırk", text)
        ui = BridgeUI(lambda event:None)
        ui.wake_audio = audio
        session = AsyncMock()
        await send_wake_audio(ui, session)
        await send_wake_audio(ui, session)
        data = b''.join(call.kwargs["media"]["data"] for call in session.send_realtime_input.call_args_list)
        self.assertEqual(data, sound * 11 + silence * 17 + bytes(9600))

    async def test_muting_discards_all_audio(self):
        ui = BridgeUI(lambda event:None)
        ui.wake_audio = b'abc'
        ui.system_mic_muted = True
        session = AsyncMock()
        await send_wake_audio(ui, session)
        session.send_realtime_input.assert_not_awaited()
        self.assertFalse(ui.wake_audio)
        self.assertEqual(complete_utterance("Bedo", b'', None, None, lambda:False, None), ("", b""))

    async def test_agenda_tool_roundtrip(self):
        from main import JarvisLive
        def emit(event):
            if event['type'] == 'agenda_request':
                self.assertEqual(event['args']['delay_seconds'], 1200)
                ui.handle_command(dict(cmd="agenda_result", token=event["token"], result="kaydedildi."))
        ui = BridgeUI(emit)
        live = JarvisLive(ui)
        response = await live._execute_tool(SimpleNamespace(name="add_reminder", id="a", args={"delay_seconds":1200}))
        self.assertEqual(response.response["result"], "kaydedildi.")
        self.assertFalse(ui.agenda_requests.pending)
        for provider in ["claude", "openai"]:
            self.assertIn("manage_schedule", [tool["name"] for tool in tools_for(provider)])

    def test_media_pause_clears_auto_resume_even_when_already_paused(self):
        ui = Mock(island_state={"media":{"hasSession":True, "isPlaying":False}})
        handle_island_control(ui, "media_pause")
        ui.send_island_action.assert_called_once_with("media_pause", "")

    @patch('actions.system_control._set_brightness_percent', return_value="ok")
    def test_percentage(self, setter):
        self.assertEqual(system_control("brightness_set", "yüzde 40"), "ok")
        for bad in ("-3", "40.5", "40 50", "150", ""):
            self.assertNotEqual(system_control("brightness_set", bad), "ok")
        setter.assert_called_once_with(40)


if __name__ == '__main__':
    unittest.main()
