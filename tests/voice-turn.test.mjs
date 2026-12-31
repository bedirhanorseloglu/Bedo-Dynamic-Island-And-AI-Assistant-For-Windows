import test from 'node:test';
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';

const runtime = path.resolve(import.meta.dirname, '../electron/bedo-runtime');
const python = [
  process.env.BEDO_BOOTSTRAP_PYTHON,
  path.join(runtime, 'venv/Scripts/python.exe'),
  path.resolve(runtime, '../../../JARVIS/venv/Scripts/python.exe'),
].find(p => p && existsSync(p)) || 'python';

function check(name, code) {
  test(name, () => {
    execFileSync(python, ['-X', 'utf8', '-B', '-c', `
import asyncio
import numpy as np
from voice_turn import VoiceTurn
v = VoiceTurn()
a = np.arange(960, dtype=np.int16).tobytes()
b = np.arange(960, 1920, dtype=np.int16).tobytes()
silence = bytes(len(a))
${code}`], { cwd: runtime, timeout: 15000 });
  });
}

check('barge-in retains onset and ignores a single loud frame', `
assert v.capture(a, a, True, True, 0) == (False, [silence])
assert not v.capture(silence, silence, False, True, .06)[0]
assert not v.capture(a, a, True, True, .12)[0]
cut, frames = v.capture(b, b, True, True, .18)
assert cut and frames[-2:] == [a, b]
assert v.capture(a, a, False, False, .24) == (False, [a])
`);

check('mute clears all pending microphone samples', `
v.capture(a, a, True, True, 0)
v.reset_input()
assert v.capture(b, b, True, False, .1) == (False, [b])
`);

check('delayed speaker echo is filtered without blocking unrelated speech', `
rng = np.random.default_rng(32)
ref = rng.integers(-4000, 4000, 1200, dtype=np.int16)
v.remember_output(np.repeat(ref, 3).tobytes(), 1)
echo = np.repeat(ref[310:790] // 3, 2).tobytes()
for t in (1.1, 1.16):
    assert v.capture(echo, echo, True, True, t) == (False, [silence])
v.capture(a, a, True, True, 1.22)
assert v.capture(b, b, True, True, 1.28) == (True, [a, b])
`);

check('cancel drops late audio and allows the next server turn', `
v.enqueue(a)
v.interrupt()
v.enqueue(b)
assert v.queue.empty()
v.interrupt(server=True)
v.enqueue(a)
assert v.queue.get_nowait() == a
v.complete()
v.interrupt()
v.enqueue(b)
assert v.queue.get_nowait() == b
`);

check('Live keeps the correction across delayed packets and server interruption', `
import main
from types import SimpleNamespace as NS
from unittest.mock import Mock
main.load_memory = lambda: {}
main.format_memory_for_prompt = lambda _: ""
main.remember_conversation_turn = Mock()
live = main.JarvisLive(Mock())
config = live._build_config()
assert config.realtime_input_config.activity_handling.value == "START_OF_ACTIVITY_INTERRUPTS"
assert "araya" in config.system_instruction
def packet(audio=None, text=None, interrupted=False, done=False):
    return NS(data=audio, tool_call=None, server_content=NS(
        interrupted=interrupted, turn_complete=done, output_transcription=None,
        input_transcription=NS(text=text) if text else None))
async def receive():
    yield packet(a, "Istanbul")
    live._interrupt_audio()
    yield packet(a, "Yok ")
    yield packet(interrupted=True, text="Ankara")
    yield packet(b, done=True)
    raise asyncio.CancelledError
live.session = NS(receive=receive)
try:
    asyncio.run(live._receive_audio())
except asyncio.CancelledError:
    pass
assert live.voice.queue.get_nowait() == b
assert live.voice.queue.get_nowait() is None
main.remember_conversation_turn.assert_called_once_with("Yok Ankara", "")
`);

check('interruption during a blocking write stops the current chunk', `
class Stream:
    writes = []
    def write(self, block):
        self.writes.append(block)
        loop.call_soon_threadsafe(v.interrupt)
async def run():
    global loop
    loop = asyncio.get_running_loop()
    await v.write(Stream(), a * 8, loop.time)
    assert Stream.writes == [a[:960]]
asyncio.run(run())
`);
