"""Local speech recognition and synthesis around Anthropic Messages."""
import asyncio
from functools import lru_cache
import os

import numpy as np

from rag.llm_client import http_json
from voice_sessions import VoiceSession, tools_for
from windows_voice import synthesize


@lru_cache(maxsize=1)
def recognizer():
    from faster_whisper import WhisperModel
    return WhisperModel("tiny", device="cpu", compute_type="int8", cpu_threads=2)


def transcribe(pcm):
    samples = np.frombuffer(pcm, dtype="<i2").astype(np.float32) / 32768
    segments, _ = recognizer().transcribe(samples, language="tr", beam_size=3,
                                          condition_on_previous_text=False)
    return " ".join(s.text.strip() for s in segments if s.no_speech_prob < .75).strip()


class Utterance:
    def __init__(self):
        self.clear()

    def clear(self):
        self.frames = []
        self.voiced = self.quiet = 0

    def add(self, frame):
        samples = np.frombuffer(frame, dtype="<i2").astype(np.float32)
        loud = bool(samples.size and np.mean(samples**2) > 85**2)
        if not loud and not self.frames:
            return False, None
        self.frames.append(frame)
        self.voiced += int(loud)
        self.quiet = 0 if loud else self.quiet + 1
        started = loud and self.voiced == 2
        if self.quiet < 10 and len(self.frames) < 750:
            return started, None
        audio = b"".join(self.frames) if self.voiced >= 2 else None
        self.clear()
        return started, audio


class ClaudeVoice(VoiceSession):
    async def open(self):
        self.key = os.environ["BEDO_ANTHROPIC_API_KEY"]
        self.history = []
        self.input = Utterance()
        self.tools = tools_for("claude")
        await asyncio.to_thread(recognizer)

    async def run(self):
        await asyncio.Future()  # The input task dispatches turns.

    def cancel(self):
        super().cancel()
        self.live.voice.discard = self.live.voice.streaming = False

    def begin(self):
        if self.live._is_speaking or not self.live.voice.queue.empty():
            self.live._interrupt_audio()
        self.cancel()
        self.ui.set_state("LISTENING")

    async def send_realtime_input(self, media=None, audio_stream_end=False):
        if audio_stream_end:
            self.input.clear()
            return
        started, pcm = self.input.add(media["data"])
        if started:
            self.begin()
        if pcm:
            self.work = asyncio.create_task(self.reply(pcm=pcm))

    async def send_client_content(self, *, turns, turn_complete):
        self.input.clear()
        self.begin()
        self.work = asyncio.create_task(self.reply(text=turns[0].parts[0].text))

    def request(self, messages):
        return http_json("https://api.anthropic.com/v1/messages",
                         {"x-api-key": self.key, "anthropic-version": "2023-06-01",
                          "Content-Type": "application/json"},
                         {"model": os.getenv("BEDO_CLAUDE_VOICE_MODEL", "claude-sonnet-5-6"),
                          "system": self.instructions, "max_tokens": 1200,
                          "messages": messages, "tools": self.tools}, timeout=45)

    async def reply(self, pcm=None, text=""):
        self.ui.set_state("THINKING")
        try:
            if pcm:
                text = await asyncio.to_thread(transcribe, pcm)
                if not text:
                    self.ui.set_state("LISTENING")
                    return
                self.user(text)
            messages = [*self.history, {"role": "user", "content": text}]
            for _ in range(6):
                response = await asyncio.to_thread(self.request, messages)
                blocks = response["content"]
                calls = [b for b in blocks if b["type"] == "tool_use"]
                if not calls:
                    break
                messages.append({"role": "assistant", "content": blocks})
                results = []
                for call in calls:
                    result = await self.tool(call["id"], call["name"], call["input"])
                    results.append({"type": "tool_result", "tool_use_id": call["id"], "content": result})
                messages.append({"role": "user", "content": results})
            else:
                raise RuntimeError("Tool limit")
            answer = " ".join(b["text"] for b in blocks if b["type"] == "text").strip()
            if not answer:
                self.ui.set_state("LISTENING")
                return
            self.answer(answer)
            audio = None if self.ui.speaker_muted else await synthesize(answer)
            self.history = [*self.history[-18:], {"role": "user", "content": text},
                            {"role": "assistant", "content": answer}]
            if audio:
                self.live.voice.enqueue(audio)
            self.live.voice.complete()
        except Exception as exc:
            self.error(f"Claude sesli yanıt veremedi ({getattr(exc, 'code', type(exc).__name__)}).")
