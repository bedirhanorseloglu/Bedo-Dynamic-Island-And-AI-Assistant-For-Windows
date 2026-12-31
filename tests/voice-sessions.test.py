import asyncio
import base64
import json
import os
import sys
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock, patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'electron/bedo-runtime'))
from claude_voice import ClaudeVoice, Utterance
from openai_voice import RealtimeVoice, resample
from rag.config import RagConfig
from voice_sessions import connect_voice, tools_for
from voice_turn import VoiceTurn


class SessionTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.live = Mock(voice=VoiceTurn(), _is_speaking=False)
        self.live.ui.speaker_muted = False
        self.live._execute_tool = AsyncMock(return_value=SimpleNamespace(response={"result": "Mayıs"}))
        self.live._interrupt_audio.side_effect = self.live.voice.interrupt
        self.frame = b'\x00\x04' * 960

    def test_audio_and_turn_boundaries(self):
        self.assertEqual(len(resample(self.frame)), 2880)
        buf = Utterance()
        quiet = bytes(1920)
        self.assertEqual(buf.add(quiet), (False, None))
        buf.add(self.frame)
        self.assertTrue(buf.add(self.frame)[0])
        for _ in range(9):
            self.assertIsNone(buf.add(quiet)[1])
        self.assertEqual(buf.add(quiet)[1], self.frame * 2 + quiet * 10)
        self.assertFalse(buf.frames)

    def test_tools(self):
        for provider, field in [('claude', 'input_schema'), ('openai', 'parameters')]:
            tools = {t['name']: t for t in tools_for(provider)}
            self.assertEqual(tools['local_rag_query'][field]['type'], 'object')
            self.assertNotIn('toggle_webcam', tools)

    def test_rag_scoped_to_selected_provider(self):
        env = dict(BEDO_GEMINI_API_KEY='test-g', BEDO_OPENAI_API_KEY='test-o',
                   BEDO_ANTHROPIC_API_KEY='test-a')
        for provider, expected in [('openai', ('test-o', '')), ('claude', ('', 'test-a'))]:
            keys = RagConfig.from_env(explicit_env={**env, 'BEDO_VOICE_PROVIDER': provider}).keys
            self.assertFalse(keys.gemini)
            self.assertEqual((keys.openai, keys.anthropic), expected)

    @patch.dict(os.environ, BEDO_VOICE_PROVIDER='openai', BEDO_OPENAI_API_KEY='test')
    async def test_openai_session_and_interruption(self):
        socket = AsyncMock()
        socket.recv.return_value = json.dumps({'type': 'session.updated'})
        with patch('websockets.asyncio.client.connect', AsyncMock(return_value=socket)):
            async with connect_voice(self.live, SimpleNamespace(system_instruction='Bedo'), '', '') as s:
                self.assertIsInstance(s, RealtimeVoice)
                await s.handle({'type': 'response.created'})
                packet = {'type': 'response.output_audio.delta', 'item_id': 'answer',
                          'delta': base64.b64encode(self.frame).decode()}
                await s.handle(packet)
                self.assertEqual(self.live.voice.queue.get_nowait(), self.frame)
                self.live.voice.played_bytes = 960
                self.live.voice.interrupt()
                s.cancel()
                await s.send_realtime_input({'data': self.frame})
                await s.handle(packet)
                self.assertTrue(self.live.voice.queue.empty())
                events = [json.loads(call.args[0]) for call in socket.send.call_args_list]
                self.assertEqual(events[1]['type'], 'response.cancel')
                self.assertEqual(events[2]['audio_end_ms'], 20)
                self.assertEqual(events[3]['type'], 'input_audio_buffer.append')
                await s.handle({'type': 'response.done', 'response': {'status': 'cancelled'}})
                self.assertFalse(self.live.voice.discard)
        socket.close.assert_awaited_once()

    async def test_openai_tool(self):
        session = RealtimeVoice(self.live, 'Bedo')
        session.socket = AsyncMock()
        await session.run_tools([{'call_id': 'a', 'name': 'local_rag_query', 'arguments': '{}'}])
        event = json.loads(session.socket.send.call_args_list[0].args[0])
        self.assertEqual(event['item']['output'], 'Mayıs')
        self.assertEqual(event['item']['call_id'], 'a')

    @patch.dict(os.environ, BEDO_VOICE_PROVIDER='claude', BEDO_ANTHROPIC_API_KEY='test')
    @patch('claude_voice.recognizer')
    @patch('claude_voice.transcribe', return_value='Teslim ne zaman?')
    @patch('claude_voice.synthesize', new_callable=AsyncMock)
    @patch('claude_voice.http_json')
    async def test_claude_tool_speech_and_history(self, request, speech, *_):
        request.side_effect = [
            {'content': [{'type': 'tool_use', 'id': 'q', 'name': 'local_rag_query', 'input': {}}]},
            {'content': [{'type': 'text', 'text': 'Mayıs ayında.'}]},
        ]
        speech.return_value = self.frame
        async with connect_voice(self.live, SimpleNamespace(system_instruction='Bedo'), '', '') as s:
            self.assertIsInstance(s, ClaudeVoice)
            await s.reply(pcm=self.frame)
            payload = request.call_args.args[2]
            self.assertEqual(payload['messages'][-1]['content'][0]['tool_use_id'], 'q')
            self.assertEqual(s.history[-1]['content'], 'Mayıs ayında.')
            speech.assert_awaited_once_with('Mayıs ayında.')
            self.assertEqual(self.live.voice.queue.get_nowait(), self.frame)
            self.assertIsNone(self.live.voice.queue.get_nowait())

    async def test_claude_cancel_drops_unfinished_answer(self):
        s = ClaudeVoice(self.live, 'Bedo')
        s.work = asyncio.create_task(asyncio.sleep(30))
        s.begin()
        await s.close()
        self.assertTrue(s.work.cancelled())


if __name__ == '__main__':
    unittest.main()
