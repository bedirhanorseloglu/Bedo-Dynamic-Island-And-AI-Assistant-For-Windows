"""
Bedo Offline Wake-Word ("Hey Bedo") ve Çift Alkış Yöneticisi.

Vosk ile internet/API kotası harcamadan "Hey Bedo" ifadesini dinler.
Aktif oturum başladığında mikrofonu serbest bırakır (pause) ve uyku moduna
dönüldüğünde tekrar dinlemeye başlar (resume).
"""

from __future__ import annotations

import audioop
from wake_command import complete_utterance
from collections import deque
import gc
import importlib.util
import json
import re
import threading
import time
import urllib.request
import zipfile
from pathlib import Path
from typing import Callable

_DEBUG_LOG_PATH = Path(__file__).resolve().parent / "wake-debug.log"
_MAX_DEBUG_LOG_BYTES = 131072
IDLE_UNLOAD_SEC = 60.0


def _wake_log(msg: str) -> None:
    try:
        ts = time.strftime("%H:%M:%S")
        try:
            if _DEBUG_LOG_PATH.exists() and _DEBUG_LOG_PATH.stat().st_size > _MAX_DEBUG_LOG_BYTES:
                data = _DEBUG_LOG_PATH.read_bytes()[-32768:]
                _DEBUG_LOG_PATH.write_bytes(data)
        except Exception:
            pass
        with open(_DEBUG_LOG_PATH, "a", encoding="utf-8") as f:
            f.write(f"[{ts}] {msg}\n")
    except Exception:
        pass


# Heavy native audio/ML packages are strictly lazy-imported on first active listen
# so starting paused/muted consumes minimal RAM and zero CTranslate2 commit arenas.
PYAUDIO_AVAILABLE = importlib.util.find_spec("pyaudio") is not None
NUMPY_AVAILABLE = importlib.util.find_spec("numpy") is not None
WEBRTCVAD_AVAILABLE = importlib.util.find_spec("webrtcvad") is not None
FASTER_WHISPER_AVAILABLE = importlib.util.find_spec("faster_whisper") is not None
VOSK_AVAILABLE = importlib.util.find_spec("vosk") is not None

pyaudio = None
np = None
webrtcvad = None
WhisperModel = None
RealTimeSpeechDenoiser = None
_DENOISER_IMPORTED = False
KaldiRecognizer = None
Model = None
SetLogLevel = None
WakeGestureListener = None


def _ensure_pyaudio_imported() -> bool:
    global pyaudio
    if pyaudio is not None:
        return True
    if not PYAUDIO_AVAILABLE:
        return False
    try:
        import pyaudio as _pa  # type: ignore[reportMissingModuleSource]
        pyaudio = _pa
        return True
    except Exception:
        return False


def _ensure_whisper_deps_imported() -> bool:
    global np, webrtcvad, WhisperModel
    if WhisperModel is not None and webrtcvad is not None and np is not None:
        return True
    if not (FASTER_WHISPER_AVAILABLE and WEBRTCVAD_AVAILABLE and NUMPY_AVAILABLE):
        return False
    try:
        import numpy as _np
        import webrtcvad as _vad  # type: ignore[reportMissingImports]
        from faster_whisper import WhisperModel as _WM  # type: ignore[reportMissingImports]
        np = _np
        webrtcvad = _vad
        WhisperModel = _WM
        return True
    except Exception:
        return False


def _ensure_denoiser_imported():
    global RealTimeSpeechDenoiser, _DENOISER_IMPORTED
    if _DENOISER_IMPORTED:
        return RealTimeSpeechDenoiser
    _DENOISER_IMPORTED = True
    try:
        from audio_clean import RealTimeSpeechDenoiser as _RSD
        RealTimeSpeechDenoiser = _RSD
    except Exception:
        RealTimeSpeechDenoiser = None
    return RealTimeSpeechDenoiser


def _ensure_vosk_imported() -> bool:
    global KaldiRecognizer, Model, SetLogLevel
    if Model is not None and KaldiRecognizer is not None:
        return True
    try:
        from vosk import (  # type: ignore[reportMissingImports]
            KaldiRecognizer as _KR,
            Model as _M,
            SetLogLevel as _SLL,
        )
        KaldiRecognizer = _KR
        Model = _M
        SetLogLevel = _SLL
        return True
    except Exception:
        return False


def _ensure_clap_imported():
    global WakeGestureListener
    if WakeGestureListener is not None:
        return WakeGestureListener
    try:
        from wakeup_listener import WakeGestureListener as _WGL
        WakeGestureListener = _WGL
    except Exception:
        WakeGestureListener = None
    return WakeGestureListener


DEFAULT_MODEL_NAME = "vosk-model-small-tr-0.3"
DEFAULT_MODEL_URL = "https://alphacephei.com/vosk/models/vosk-model-small-tr-0.3.zip"

SAMPLE_RATE = 16000
CHUNK_SIZE = 1600  # 100ms (hızlı uyandırma algılama)

# Yalnızca "Bedo" (ve Vosk/Whisper için en yakın fonetik karşılıkları)
WAKE_PHRASES = (
    "bedo",
    "bedoo",
    "beydo",
    "bedu",
    "be do",
    "bi do",
    "be du",
    "bi du",
    "ve do",
    "ve du",
    "bedir",
    "bedirhan",
    "vedat",
    "bede",
    "be de o",
)

# Whisper BPE tabanlı olduğundan "bedo" ve yakın Türkçe BPE bölünmelerini eşleştir
_WHISPER_WAKE_PHRASES = (
    "bedo",
    "bedoo",
    "beydo",
    "bedu",
    "be do",
    "bedoya",
    "bedoyu",
    "bedom",
    "beto",
    "vedo",
    "bedir",
    "bedirhan",
)


def match_whisper_wake_phrase(text: str) -> bool:
    norm = normalize_transcript(text)
    if re.match(r"^heybedo\b", norm):
        return True
    if not norm:
        return False
    for phrase in _WHISPER_WAKE_PHRASES:
        if re.search(rf"(^|\s){re.escape(phrase)}(\s|$)", norm):
            return True
    return False

# vosk-model-small-tr-0.3 sözlüğünde gerçekten bulunan 'Bedo' fonetik karşılıkları
_VOSK_GRAMMAR_PHRASES = [
    "be do",
    "bi do",
    "be du",
    "bi du",
    "ve do",
    "ve du",
    "bedir",
    "bedirhan",
    "vedat",
    "bede",
    "be de o",
    "hey be do",
    "hey bi do",
    "hey bedir",
    "[unk]",
]


def normalize_transcript(text: str) -> str:
    cleaned = re.sub(r"[^\w\sçğıöşü]", " ", (text or "").lower(), flags=re.UNICODE)
    return re.sub(r"\s+", " ", cleaned).strip()


def match_wake_phrase(text: str) -> bool:
    """Verilen transkript içinde 'Hey Bedo' / 'Bedo' uyandırma ifadesi var mı kontrol eder."""
    norm = normalize_transcript(text)
    if not norm:
        return False

    words = norm.split()
    compact = norm.replace(" ", "")
    for phrase in WAKE_PHRASES:
        p_words = phrase.split()
        if len(p_words) == 1:
            if p_words[0] in words:
                return True
        else:
            if phrase in norm or phrase.replace(" ", "") in compact:
                return True
    return False


def ensure_vosk_model(models_dir: Path, model_name: str = DEFAULT_MODEL_NAME) -> Path:
    """Vosk model dizinini doğrular; yoksa indirip çıkarır."""
    models_dir.mkdir(parents=True, exist_ok=True)
    target_dir = models_dir / model_name
    if target_dir.exists() and ((target_dir / "final.mdl").exists() or (target_dir / "conf").exists()):
        return target_dir

    zip_path = models_dir / f"{model_name}.zip"
    if not zip_path.exists():
        urllib.request.urlretrieve(DEFAULT_MODEL_URL, zip_path)

    with zipfile.ZipFile(zip_path, "r") as zf:
        zf.extractall(models_dir)

    if zip_path.exists():
        try:
            zip_path.unlink()
        except OSError:
            pass

    if not target_dir.exists():
        raise FileNotFoundError(f"Vosk modeli bulunamadı: {target_dir}")
    return target_dir


class WakeWordListener:
    """Vosk tabanlı offline 'Hey Bedo' dinleyicisi."""

    def __init__(
        self,
        model_path: Path,
        on_wake: Callable[[str, bytes], None],
        cooldown_sec: float = 2.0,
    ):
        self.model_path = Path(model_path)
        self._on_wake = on_wake
        self._cooldown_sec = cooldown_sec
        self._last_trigger = 0.0
        self._running = False
        self._paused = threading.Event()
        self._whisper_model = None
        self._stream_closed = threading.Event()
        self._stream_closed.set()
        self._thread: threading.Thread | None = None
        self._model = None

    def _to_safe_model_path(self) -> str:
        raw = str(self.model_path.resolve())
        try:
            import ctypes
            buf = ctypes.create_unicode_buffer(512)
            res = ctypes.windll.kernel32.GetShortPathNameW(raw, buf, len(buf))
            if res and buf.value:
                return buf.value
        except Exception:
            pass
        return raw

    def _load_model(self):
        if not _ensure_vosk_imported() or Model is None:
            raise RuntimeError("vosk paketi yüklü değil.")
        if SetLogLevel is not None:
            SetLogLevel(-1)
        if self._model is None:
            self._model = Model(self._to_safe_model_path())
        return self._model

    def _load_whisper_model(self):
        if not _ensure_whisper_deps_imported() or WhisperModel is None or webrtcvad is None or np is None:
            return None
        if self._whisper_model is None:
            self._whisper_model = WhisperModel(
                "tiny",
                device="cpu",
                compute_type="int8",
                cpu_threads=1,
                num_workers=1,
                local_files_only=False,
            )
            try:
                # İlk "Bedo" seslenişinde cold-start gecikmesi olmaması için modeli ısıt
                list(self._whisper_model.transcribe(np.zeros(4800, dtype=np.float32), language="tr", beam_size=1)[0])
            except Exception:
                pass
            gc.collect()
        return self._whisper_model

    @staticmethod
    def _transcribe_whisper(whisper_model, pcm_bytes: bytes, *, complete=False) -> str:
        audio_f32 = np.frombuffer(pcm_bytes, dtype=np.int16).astype(np.float32) / 32768.0
        peak_amp = float(np.max(np.abs(audio_f32))) if audio_f32.size > 0 else 0.0
        if peak_amp < 0.025:
            return ""
        segments, _ = whisper_model.transcribe(
            audio_f32,
            language="tr",
            beam_size=4 if complete else 1,
            initial_prompt="Hey Bedo. Ses, müzik, parlaklık, takvim, hatırlatıcı, zamanlayıcı, notlar." if complete else "Bedo",
            vad_filter=False,
            without_timestamps=True,
            condition_on_previous_text=False,
        )
        valid_texts: list[str] = []
        for seg in segments:
            if getattr(seg, "no_speech_prob", 0.0) >= 0.38:
                continue
            if getattr(seg, "avg_logprob", 0.0) <= -0.95:
                continue
            t = (seg.text or "").strip()
            if t:
                valid_texts.append(t)
        return " ".join(valid_texts).strip()

    def start(self, *, start_paused: bool = False) -> None:
        if self._running:
            return
        self._running = True
        if start_paused:
            self._paused.set()
        else:
            self._paused.clear()
        self._thread = threading.Thread(target=self._loop, daemon=True, name="WakeWordBedo")
        self._thread.start()

    def pause(self) -> None:
        """Aktif Gemini Live oturumu mikrofonu kullanırken dinlemeyi duraklatır ve stream kapanana kadar bekler."""
        _wake_log(f"WakeWordListener.pause() called (same_thread={threading.current_thread() is self._thread})")
        self._paused.set()
        if threading.current_thread() is not self._thread:
            self._stream_closed.wait(timeout=1.2)

    def resume(self) -> None:
        """Uyku moduna dönüldüğünde tekrar 'Hey Bedo' dinlemeye başlar."""
        _wake_log("WakeWordListener.resume() called")
        self._paused.clear()

    def stop(self) -> None:
        self._running = False
        self._paused.set()
        if self._thread and self._thread.is_alive():
            self._thread.join(timeout=1.5)
        self._thread = None

    def _maybe_trigger(self, text: str, *, strict_whisper: bool = False, finish=None) -> bool:
        matched = match_whisper_wake_phrase(text) if strict_whisper else match_wake_phrase(text)
        if not matched:
            return False
        now = time.monotonic()
        if now - self._last_trigger < self._cooldown_sec:
            return False
        audio = b""
        if finish:
            text, audio = finish(text)
        if not text or self._paused.is_set() or not self._running:
            return False
        self._last_trigger = now
        _wake_log("Wake phrase detected")
        self._on_wake(text, audio if strict_whisper else b"")
        return True

    def _loop(self) -> None:
        if not _ensure_pyaudio_imported() or pyaudio is None:
            _wake_log("pyaudio is None, exiting _loop")
            return

        whisper_model = None
        vosk_model = None
        denoiser = None
        pa = None
        paused_since: float | None = None
        startup_grace_until = 0.0

        frame_bytes = 960  # 30ms @ 16kHz int16 mono
        min_speech_bytes = int(0.24 * SAMPLE_RATE * 2)
        early_peek_bytes = int(0.42 * SAMPLE_RATE * 2)
        mid_peek_bytes = int(0.72 * SAMPLE_RATE * 2)
        max_speech_bytes = int(1.08 * SAMPLE_RATE * 2)
        overlap_bytes = int(0.38 * SAMPLE_RATE * 2)
        hangover_frames = 3  # 90ms sessizlik sonrası anında işle
        min_voiced_frames = 5  # En az 150ms gerçek insan konuşması (klavye tıkırtılarını ele)

        def _unload_resources(reason: str) -> None:
            nonlocal whisper_model, vosk_model, denoiser, pa
            had_any = (
                whisper_model is not None
                or self._whisper_model is not None
                or vosk_model is not None
                or self._model is not None
                or denoiser is not None
                or pa is not None
            )
            whisper_model = None
            self._whisper_model = None
            vosk_model = None
            self._model = None
            denoiser = None
            if pa is not None:
                try:
                    pa.terminate()
                except Exception:
                    pass
                pa = None
            if had_any:
                gc.collect()
                _wake_log(f"Unloaded wake-word models ({reason})")

        def _ensure_ready() -> bool:
            nonlocal whisper_model, vosk_model, denoiser, pa, startup_grace_until
            if whisper_model is None and vosk_model is None:
                try:
                    whisper_model = self._load_whisper_model()
                except Exception as exc:
                    _wake_log(f"Whisper load failed: {exc}")
                    whisper_model = None
                if whisper_model is None:
                    try:
                        vosk_model = self._load_model()
                    except Exception as exc:
                        _wake_log(f"Vosk load failed: {exc}")
                        vosk_model = None
                if whisper_model is None and vosk_model is None:
                    return False
                _wake_log(f"_loop models ready: whisper={whisper_model is not None}, vosk={vosk_model is not None}")
                startup_grace_until = time.monotonic() + 2.0
            if whisper_model is not None and denoiser is None:
                denoiser_cls = _ensure_denoiser_imported()
                if denoiser_cls is not None:
                    try:
                        denoiser = denoiser_cls(sample_rate=SAMPLE_RATE)
                    except Exception:
                        denoiser = None
            if pa is None:
                pa = pyaudio.PyAudio()
            return True

        try:
          while self._running:
            if self._paused.is_set():
                if paused_since is None:
                    paused_since = time.monotonic()
                elif (time.monotonic() - paused_since) >= IDLE_UNLOAD_SEC:
                    _unload_resources("idle_timeout")
                time.sleep(0.25)
                continue

            paused_since = None
            # Guard against transient mute/pause flip during startup so we never
            # cold-load the heavy Whisper/CTranslate2 model when already muted.
            if whisper_model is None and vosk_model is None:
                time.sleep(0.35)
                if not self._running or self._paused.is_set():
                    continue
            if not _ensure_ready():
                time.sleep(0.5)
                continue

            stream = None
            rec = None
            vad = None
            if whisper_model is not None and webrtcvad is not None:
                vad = webrtcvad.Vad(2)
            elif vosk_model is not None:
                try:
                    rec = KaldiRecognizer(vosk_model, SAMPLE_RATE, json.dumps(_VOSK_GRAMMAR_PHRASES))
                except Exception:
                    rec = KaldiRecognizer(vosk_model, SAMPLE_RATE)

            try:
                read_frames = 1024 if (whisper_model is not None and vad is not None) else CHUNK_SIZE
                stream = pa.open(
                    format=pyaudio.paInt16,
                    channels=1,
                    rate=SAMPLE_RATE,
                    input=True,
                    frames_per_buffer=read_frames,
                )
                self._stream_closed.clear()
                _wake_log("Mic stream opened for wake-word")
                residual = bytearray()
                speech_buf = bytearray()
                pre_roll: deque[bytes] = deque(maxlen=6)  # ~180ms ön tampon (ilk hece kesilmesin)
                active_speech = False
                silence_frames = 0
                voiced_frames = 0
                early_peeked = False
                mid_peeked = False
                logged_first_audio = False
                recent = deque(maxlen=14)

                def finish(text):
                    def decode(audio):
                        if whisper_model is not None:
                            return self._transcribe_whisper(whisper_model, audio, complete=True)
                        decoder = KaldiRecognizer(vosk_model, SAMPLE_RATE)
                        decoder.AcceptWaveform(audio)
                        return json.loads(decoder.FinalResult() or "{}").get("text", "")

                    tail_vad = webrtcvad.Vad(2) if webrtcvad else None
                    return complete_utterance(
                        text, bytes(speech_buf + residual) if whisper_model else b"".join(recent),
                        lambda: stream.read(480, exception_on_overflow=False), decode,
                        lambda: self._running and not self._paused.is_set(),
                        lambda block: audioop.rms(block, 2) >= 130 and
                        (not tail_vad or tail_vad.is_speech(block, SAMPLE_RATE)),
                    )

                while self._running and not self._paused.is_set():
                    data = stream.read(read_frames, exception_on_overflow=False)
                    rms_val = audioop.rms(data, 2)
                    if (rms_val == 0 and not active_speech) or time.monotonic() < startup_grace_until:
                        continue
                    if not logged_first_audio:
                        logged_first_audio = True
                        _wake_log(f"First non-zero audio frame received (rms={rms_val})")
                    if whisper_model is not None and vad is not None:
                        residual.extend(data)
                        while len(residual) >= frame_bytes:
                            raw_frame = bytes(residual[:frame_bytes])
                            del residual[:frame_bytes]
                            # Çok düşük enerjili ortam gürültüsünde RNNoise/Whisper çalıştırmadan pre-roll güncelle
                            if not active_speech and rms_val < 160:
                                pre_roll.append(raw_frame)
                                continue
                            clean_frame = raw_frame
                            speech_prob = 0.0
                            if denoiser is not None and denoiser.enabled:
                                clean_frame, speech_prob = denoiser.process(raw_frame)
                                if not active_speech and speech_prob < 0.28:
                                    pre_roll.append(clean_frame if len(clean_frame) == frame_bytes else raw_frame)
                                    continue
                            vad_frame = clean_frame if len(clean_frame) == frame_bytes else raw_frame
                            is_speech = vad.is_speech(vad_frame, SAMPLE_RATE) or speech_prob >= 0.48
                            if is_speech:
                                if not active_speech:
                                    for pr in pre_roll:
                                        speech_buf.extend(pr)
                                    pre_roll.clear()
                                    active_speech = True
                                silence_frames = 0
                                voiced_frames += 1
                                speech_buf.extend(clean_frame)
                            elif active_speech:
                                silence_frames += 1
                                speech_buf.extend(clean_frame)
                                if silence_frames >= hangover_frames:
                                    triggered = False
                                    if voiced_frames >= min_voiced_frames and len(speech_buf) >= min_speech_bytes:
                                        text = self._transcribe_whisper(whisper_model, bytes(speech_buf))
                                        triggered = self._maybe_trigger(text, strict_whisper=True, finish=finish)
                                    speech_buf.clear()
                                    active_speech = False
                                    silence_frames = 0
                                    voiced_frames = 0
                                    early_peeked = False
                                    mid_peeked = False
                                    if triggered:
                                        break
                            else:
                                pre_roll.append(clean_frame if len(clean_frame) == frame_bytes else raw_frame)
                            if not early_peeked and voiced_frames >= min_voiced_frames and len(speech_buf) >= early_peek_bytes:
                                early_peeked = True
                                text = self._transcribe_whisper(whisper_model, bytes(speech_buf))
                                if self._maybe_trigger(text, strict_whisper=True, finish=finish):
                                    speech_buf.clear()
                                    active_speech = False
                                    silence_frames = 0
                                    voiced_frames = 0
                                    early_peeked = False
                                    mid_peeked = False
                                    break
                            if not mid_peeked and voiced_frames >= min_voiced_frames and len(speech_buf) >= mid_peek_bytes:
                                mid_peeked = True
                                text = self._transcribe_whisper(whisper_model, bytes(speech_buf))
                                if self._maybe_trigger(text, strict_whisper=True, finish=finish):
                                    speech_buf.clear()
                                    active_speech = False
                                    silence_frames = 0
                                    voiced_frames = 0
                                    early_peeked = False
                                    mid_peeked = False
                                    break
                            if len(speech_buf) >= max_speech_bytes:
                                triggered = False
                                if voiced_frames >= min_voiced_frames:
                                    text = self._transcribe_whisper(whisper_model, bytes(speech_buf))
                                    triggered = self._maybe_trigger(text, strict_whisper=True, finish=finish)
                                if triggered:
                                    speech_buf.clear()
                                    active_speech = False
                                    silence_frames = 0
                                    voiced_frames = 0
                                    early_peeked = False
                                    mid_peeked = False
                                    break
                                # Medya/sürekli ses akışında kelime sınırda bölünmesin diye son 0.38sn'yi koru
                                if len(speech_buf) > overlap_bytes:
                                    del speech_buf[:-overlap_bytes]
                                silence_frames = 0
                                voiced_frames = min_voiced_frames
                                early_peeked = True
                                mid_peeked = False
                    elif rec is not None:
                        recent.append(data)
                        if rec.AcceptWaveform(data):
                            res = json.loads(rec.Result() or "{}")
                            if self._maybe_trigger(res.get("text", ""), finish=finish):
                                rec.Reset()
                        else:
                            partial = json.loads(rec.PartialResult() or "{}")
                            if self._maybe_trigger(partial.get("partial", ""), finish=finish):
                                rec.Reset()
            except Exception as exc:
                _wake_log(f"_loop inner exception: {exc!r}")
                time.sleep(0.4)
            finally:
                if stream is not None:
                    try:
                        stream.stop_stream()
                        stream.close()
                    except Exception:
                        pass
                self._stream_closed.set()
                _wake_log("Mic stream closed for wake-word")
        finally:
            _unload_resources("stop")
            _wake_log("_loop exited")


class WakeManager:
    """'Hey Bedo' (Vosk) ve opsiyonel Çift Alkış tetikleyicilerini birlikte yönetir."""

    def __init__(
        self,
        models_dir: Path,
        on_wake: Callable[[str, str, bytes], None],
        enable_voice: bool = True,
        enable_clap: bool = True,
    ):
        self.models_dir = Path(models_dir)
        self._on_wake = on_wake
        self.enable_voice = enable_voice
        self.enable_clap = enable_clap
        self._voice: WakeWordListener | None = None
        self._clap: WakeGestureListener | None = None
        self._paused = False
        self._muted = False

    def _sync_state(self) -> None:
        should_pause = self._paused or self._muted
        if should_pause:
            if self._voice:
                self._voice.pause()
            if self._clap:
                self._clap.stop()
        else:
            if self._voice:
                self._voice.resume()
            if self._clap and self.enable_clap:
                self._clap.start()

    def start(self, *, start_muted: bool = False, start_paused: bool = False) -> dict[str, bool]:
        if start_muted:
            self._muted = True
        if start_paused:
            self._paused = True
        status = {"voice": False, "clap": False}
        has_whisper = FASTER_WHISPER_AVAILABLE and WEBRTCVAD_AVAILABLE and NUMPY_AVAILABLE
        if self.enable_voice and PYAUDIO_AVAILABLE and (has_whisper or VOSK_AVAILABLE):
            model_dir = self.models_dir if has_whisper else ensure_vosk_model(self.models_dir)
            self._voice = WakeWordListener(
                model_path=model_dir,
                on_wake=lambda txt, pcm: self._on_wake("wake_word", txt, pcm),
            )
            self._voice.start(start_paused=self._paused or self._muted)
            status["voice"] = True

        clap_cls = _ensure_clap_imported() if self.enable_clap else None
        if self.enable_clap and clap_cls is not None:
            self._clap = clap_cls(
                on_wake=lambda: self._on_wake("clap", "", b""),
            )
            self._clap.start()
            status["clap"] = True

        self._sync_state()
        return status

    def pause(self) -> None:
        self._paused = True
        self._sync_state()

    def resume(self) -> None:
        self._paused = False
        self._sync_state()

    def set_muted(self, muted: bool) -> None:
        self._muted = bool(muted)
        self._sync_state()

    def stop(self) -> None:
        if self._voice:
            self._voice.stop()
        if self._clap:
            self._clap.stop()
