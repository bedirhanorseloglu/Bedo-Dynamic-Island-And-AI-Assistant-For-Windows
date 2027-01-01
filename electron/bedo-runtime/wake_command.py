"""Complete a wake utterance locally before handing the microphone to live chat."""
import re


_PREFIX = re.compile(
    r"^[\s,!.?…-]*(?:(?:hey|ey|hay|hi|merhaba|selam)[\s,!.?…-]*)?"
    r"(?:bedoo?|beydo|bedu|be\s+do|bi\s+do|be\s+du|beto|vedo|bedom)\b[\s,!.?…:;-]*",
    re.IGNORECASE,
)


def command_after_wake(text):
    match = _PREFIX.match(text or "")
    if not match:
        return ""
    suffix = text[match.end():].strip()
    return suffix if any(c.isalnum() for c in suffix) and not _PREFIX.fullmatch(suffix) else ""


def complete_utterance(initial, prefix, read, transcribe, active, voiced):
    """Read 30 ms blocks until a pause. Never execute a truncated or muted utterance."""
    audio = bytearray(prefix)
    quiet = 0
    for _ in range(400):
        if not active():
            return "", b""
        block = read()
        audio.extend(block)
        quiet = 0 if voiced(block) else quiet + 1
        if quiet >= 17:
            final = transcribe(bytes(audio))
            if not active():
                return "", b""
            if command_after_wake(final):
                return final, bytes(audio)
            # An early partial may omit a negation or a second digit. Only
            # retain the original command if no continuation was heard.
            if len(audio) == len(prefix) + 17 * 960 and command_after_wake(initial):
                return initial, bytes(audio)
            return "Bedo", b""
    return "Bedo", b""


async def send_wake_audio(ui, session):
    audio = getattr(ui, "wake_audio", b"")
    ui.wake_audio = b""
    if not audio:
        return
    # Include enough trailing silence for both providers' server-side VAD.
    audio += bytes(9600)
    for offset in range(0, len(audio), 7680):
        if ui.paused or ui.is_effectively_muted():
            return
        await session.send_realtime_input(media={"data": audio[offset:offset + 7680],
                                                 "mime_type": "audio/pcm;rate=16000"})
