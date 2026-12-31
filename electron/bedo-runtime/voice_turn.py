"""Audio buffers for one live session, owned by the asyncio event loop."""
import asyncio
from collections import deque

import numpy as np


class VoiceTurn:
    def __init__(self):
        self.queue = asyncio.Queue()
        self.generation = 0
        self.played_bytes = 0
        self.streaming = False
        self.discard = False
        self.reference = np.empty(0, dtype=np.float32)
        self.last_write = -1.0
        self.reset_input()

    def reset_input(self):
        self.pending = deque(maxlen=3)
        self.consecutive = 0
        self.hangover = -1.0

    def enqueue(self, pcm):
        if not self.discard:
            self.streaming = True
            self.queue.put_nowait(pcm)

    def complete(self):
        if not self.discard:
            self.queue.put_nowait(None)
        self.streaming = self.discard = False

    def interrupt(self, *, server=False):
        # A completed server turn can still have seconds of local playback.
        self.discard = self.streaming and not server
        if server:
            self.streaming = False
        self.generation += 1
        while not self.queue.empty():
            self.queue.get_nowait()

    def remember_output(self, pcm, now):
        # Compare post-gain 24 kHz playback and 16 kHz mic at 8 kHz.
        samples = np.frombuffer(pcm, dtype='<i2')[::3].astype(np.float32)
        if now - self.last_write > 0.4:
            self.reference = samples
        else:
            self.reference = np.concatenate((self.reference, samples))[-3200:]
        self.last_write = now

    def is_echo(self, samples, now):
        ref = self.reference
        mic = samples[::2]
        if now - self.last_write > 0.4 or len(ref) < len(mic) or not len(mic):
            return False
        # Normalized cross-correlation over possible device delays.
        energy = np.cumsum(np.r_[0., ref * ref], dtype=np.float64)
        windows = energy[len(mic):] - energy[:-len(mic)]
        scores = np.correlate(ref, mic, mode="valid")
        return bool(np.any(scores**2 > 0.60**2 * windows * (mic @ mic) + 1))

    def capture(self, raw, clean, speech, speaking, now):
        """Return (cut playback, frames to send) for a 60 ms mic block."""
        silent = bytes(len(clean))
        samples = np.frombuffer(raw, dtype='<i2').astype(np.float32)
        if self.is_echo(samples, now):
            self.reset_input()
            return False, [silent]
        if speaking:
            self.hangover = -1.0
            voiced = speech and np.mean(samples**2) >= 140**2
            self.consecutive = self.consecutive + 1 if voiced else 0
            if self.consecutive < 2:
                self.pending.append(clean)
                return False, [silent]
        self.consecutive = 0
        if speech:
            self.hangover = now + 0.34
        if now <= self.hangover:
            frames = [*self.pending, clean]
            self.pending.clear()
            return speaking, frames
        self.pending.append(clean)
        return False, [silent]

    async def write(self, stream, pcm, now):
        generation = self.generation
        # Bound each blocking write to 20 ms of mono int16 at 24 kHz.
        for offset in range(0, len(pcm), 960):
            if generation != self.generation:
                break
            block = pcm[offset:offset + 960]
            self.remember_output(block, now())
            await asyncio.to_thread(stream.write, block)
            if generation == self.generation:
                self.played_bytes += len(block)
