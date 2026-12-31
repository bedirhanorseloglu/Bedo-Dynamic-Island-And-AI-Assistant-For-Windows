"""OpenAI Realtime WebSocket adapter for Bedo's 16 kHz input and 24 kHz output."""
import asyncio
import base64
import json
import os
from urllib.parse import quote

import numpy as np

from voice_sessions import VoiceSession, tools_for


def resample(pcm):
    source = np.frombuffer(pcm, dtype="<i2")
    return np.interp(np.arange(len(source) * 3 // 2) * (2 / 3),
                     np.arange(len(source)), source).astype("<i2").tobytes()


class RealtimeVoice(VoiceSession):
    socket = None
    active = False
    item = None
    transcript = ""
    cut = None

    async def send(self, event, **data):
        await self.socket.send(json.dumps({"type": event, **data}))

    async def open(self):
        from websockets.asyncio.client import connect
        key = os.environ["BEDO_OPENAI_API_KEY"]
        model = os.getenv("BEDO_OPENAI_VOICE_MODEL", "gpt-realtime")
        self.socket = await connect("wss://api.openai.com/v1/realtime?model=" + quote(model, safe=""),
                                    additional_headers={"Authorization": "Bearer " + key}, open_timeout=15)
        pcm = {"type": "audio/pcm", "rate": 24000}
        await self.send("session.update", session={
            "type": "realtime", "instructions": self.instructions,
            "tools": tools_for("openai"), "output_modalities": ["audio"],
            "audio": {"input": {"format": pcm,
                                "transcription": {"model": "gpt-4o-mini-transcribe"},
                                "turn_detection": {"type": "server_vad", "prefix_padding_ms": 240,
                                                   "silence_duration_ms": 600, "interrupt_response": True,
                                                   "create_response": True}},
                      "output": {"format": pcm, "voice": "marin"}}})
        while True:
            event = json.loads(await asyncio.wait_for(self.socket.recv(), 15))
            if event["type"] == "session.updated":
                break
            if event["type"] == "error":
                raise RuntimeError("GPT Realtime: " + str(event["error"].get("code")))

    async def close(self):
        await super().close()
        if self.socket:
            await self.socket.close()

    def cancel(self):
        super().cancel()
        if self.item:
            self.cut = (self.item, self.live.voice.played_bytes // 48)
            self.item = None
        self.transcript = ""

    async def flush_cut(self, cancel=True):
        if self.cut:
            item, ms = self.cut
            self.cut = None
            if self.active and cancel:
                await self.send("response.cancel")
            await self.send("conversation.item.truncate", item_id=item, content_index=0, audio_end_ms=ms)

    async def send_realtime_input(self, media=None, audio_stream_end=False):
        await self.flush_cut()
        if audio_stream_end:
            await self.send("input_audio_buffer.clear")
            return
        await self.send("input_audio_buffer.append",
                        audio=base64.b64encode(resample(media["data"])).decode("ascii"))

    async def send_client_content(self, *, turns, turn_complete):
        if self.live._is_speaking or self.active:
            self.live._interrupt_audio()
            if self.active:
                await self.send("response.cancel")
            await self.flush_cut(cancel=False)
        await self.send("conversation.item.create", item={
            "type": "message", "role": "user",
            "content": [{"type": "input_text", "text": turns[0].parts[0].text}]})
        await self.send("response.create")

    async def run_tools(self, calls):
        try:
            for call in calls:
                result = await self.tool(call["call_id"], call["name"], json.loads(call["arguments"]))
                await self.send("conversation.item.create", item={
                    "type": "function_call_output", "call_id": call["call_id"], "output": result})
            await self.send("response.create")
        except Exception:
            self.error("GPT araç sonucunu alamadı.")

    async def run(self):
        async for raw in self.socket:
            await self.handle(json.loads(raw))
        raise ConnectionError("GPT Realtime bağlantısı kapandı.")

    async def handle(self, event):
        name = event["type"]
        voice = self.live.voice
        if name == "input_audio_buffer.speech_started":
            if self.active or self.live._is_speaking or not voice.queue.empty():
                self.live._interrupt_audio()
                await self.flush_cut(cancel=False)
            else:
                super().cancel()
            self.ui.mark_user_activity(True)
        elif name == "conversation.item.input_audio_transcription.completed":
            self.user(event["transcript"])
        elif name == "response.created":
            self.active = True
            self.transcript = ""
            self.item = None
            self.ui.set_state("THINKING")
        elif name == "response.output_audio.delta" and not voice.discard:
            if event["item_id"] != self.item:
                self.item = event["item_id"]
                voice.played_bytes = 0
            voice.enqueue(base64.b64decode(event["delta"]))
        elif name == "response.output_audio_transcript.delta" and not voice.discard:
            self.transcript += event["delta"]
            self.ui.update_assistant_transcript(self.transcript, final=False)
        elif name == "response.done":
            self.active = False
            response = event["response"]
            if response["status"] != "completed" or voice.discard:
                self.live._interrupt_audio(server=True)
                if response["status"] == "failed":
                    self.error("GPT Realtime yanıt veremedi.")
                return
            if self.transcript:
                self.answer(self.transcript)
            calls = [o for o in response["output"] if o["type"] == "function_call"]
            if calls:
                self.work = asyncio.create_task(self.run_tools(calls))
            else:
                voice.complete()
        elif name == "error" and event["error"].get("code") != "response_cancel_not_active":
            self.error("GPT Realtime: " + str(event["error"].get("code", "error")))
