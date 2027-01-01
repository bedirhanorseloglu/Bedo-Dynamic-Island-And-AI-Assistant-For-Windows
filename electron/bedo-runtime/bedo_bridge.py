#!/usr/bin/env python3
"""
Bedo Headless Bridge — TwoCode Electron Sidecar Giriş Noktası.

Tkinter UI açmadan Bedo (JarvisLive) çekirdeğini ve "Hey Bedo" wake-word
dinleyicisini başlatır; stdin/stdout üzerinden JSON Lines protokolü ile
TwoCode Electron ana sürecine bağlanır.
"""

from __future__ import annotations

import argparse
import asyncio
import codecs
import json
import os
import sys
import threading
import time
from pathlib import Path
from typing import Iterator

BASE_DIR = Path(__file__).resolve().parent
if str(BASE_DIR) not in sys.path:
    sys.path.insert(0, str(BASE_DIR))

from bridge_ui import BridgeUI


def _configure_utf8_stdio(redirect_prints_to_stderr: bool = True) -> None:
    if hasattr(sys.__stdout__, "reconfigure"):
        sys.__stdout__.reconfigure(encoding="utf-8", errors="replace")
    if hasattr(sys.stderr, "reconfigure"):
        sys.stderr.reconfigure(encoding="utf-8", errors="replace")
    if hasattr(sys.stdin, "reconfigure"):
        sys.stdin.reconfigure(encoding="utf-8", errors="replace")
    if redirect_prints_to_stderr:
        sys.stdout = sys.stderr


def _iter_stdin_lines(shutdown_event: threading.Event | None = None) -> Iterator[str]:
    """
    Windows'ta borulanmış stdin üzerinde `for line in sys.stdin` çağrısı UCRT
    stdio kilidini tuttuğu için başka bir thread'de `numpy`/OpenBLAS DLL'i
    yüklenirken (DllMain) kilitlenmeye (deadlock) yol açar.
    Win32 PeekNamedPipe + ReadFile doğrudan kernel32 üzerinden okuyarak UCRT
    kilidine hiç dokunmaz ve `loading_core` süresini saniyelerce kısaltır.
    """
    if os.name == "nt":
        try:
            import ctypes
            import msvcrt

            kernel32 = ctypes.windll.kernel32
            handle = msvcrt.get_osfhandle(sys.stdin.fileno())
            avail = ctypes.c_ulong(0)
            if kernel32.PeekNamedPipe(ctypes.c_void_p(handle), None, 0, None, ctypes.byref(avail), None):
                buf_size = 4096
                buf = ctypes.create_string_buffer(buf_size)
                nread = ctypes.c_ulong(0)
                decoder = codecs.getincrementaldecoder("utf-8")("replace")
                pending = ""
                while not (shutdown_event is not None and shutdown_event.is_set()):
                    ok = kernel32.PeekNamedPipe(
                        ctypes.c_void_p(handle), None, 0, None, ctypes.byref(avail), None
                    )
                    if not ok:
                        break
                    if avail.value > 0:
                        to_read = min(avail.value, buf_size)
                        ok_read = kernel32.ReadFile(
                            ctypes.c_void_p(handle), buf, to_read, ctypes.byref(nread), None
                        )
                        if not ok_read or nread.value == 0:
                            break
                        pending += decoder.decode(buf.raw[: nread.value])
                        while "\n" in pending:
                            line, pending = pending.split("\n", 1)
                            yield line
                    else:
                        time.sleep(0.015)
                tail = pending + decoder.decode(b"", final=True)
                if tail:
                    yield tail
                return
        except Exception:
            pass

    for raw_line in sys.stdin:
        yield raw_line


def _stdin_loop(ui: BridgeUI) -> None:
    for raw_line in _iter_stdin_lines(ui._shutdown_requested):
        line = raw_line.strip()
        if not line:
            continue
        try:
            cmd = json.loads(line)
        except json.JSONDecodeError as exc:
            ui.write_debug(f"Geçersiz JSON komutu: {exc}", level="ERROR")
            continue

        keep_going = ui.handle_command(cmd)
        if not keep_going:
            break


def main(argv: list[str] | None = None) -> int:
    _configure_utf8_stdio()

    # Keep BLAS/OpenMP/CTranslate2 single-threaded to avoid 30+ idle threads & ~800MB commit arenas
    os.environ.setdefault("OMP_NUM_THREADS", "1")
    os.environ.setdefault("MKL_NUM_THREADS", "1")
    os.environ.setdefault("OPENBLAS_NUM_THREADS", "1")
    os.environ.setdefault("NUMEXPR_NUM_THREADS", "1")
    os.environ.setdefault("CT2_INTER_THREADS", "1")
    os.environ.setdefault("CT2_INTRA_THREADS", "1")
    os.environ.setdefault("TOKENIZERS_PARALLELISM", "false")

    parser = argparse.ArgumentParser(description="Bedo Headless Bridge")
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Gemini Live bağlantısı açmadan sadece bridge stdin/stdout döngüsünü çalıştırır.",
    )
    parser.add_argument(
        "--start-paused",
        action="store_true",
        help="Başlangıçta Gemini Live oturumunu duraklatılmış (wake-word bekler) başlatır.",
    )
    parser.add_argument(
        "--start-muted",
        action="store_true",
        help="Sistem mikrofonu kapalıysa wake-word modelini RAM'e yüklemeden sessiz başlatır.",
    )
    parser.add_argument(
        "--no-wake",
        action="store_true",
        help="Offline 'Hey Bedo' dinleyicisini devre dışı bırakır.",
    )
    parser.add_argument(
        "--enable-clap",
        action="store_true",
        help="Çift alkış tetikleyicisini açar (varsayılan kapalı).",
    )
    args = parser.parse_args(argv)

    ui = BridgeUI()
    if args.start_paused:
        ui.paused = True
    if args.start_muted or os.environ.get("BEDO_START_MUTED") == "1":
        ui.system_mic_muted = True

    ui.emit(
        "ready",
        dry_run=args.dry_run,
        paused=ui.paused,
        wake_enabled=not args.no_wake,
        speaker_volume=round(ui.speaker_volume, 3),
        speaker_muted=ui.speaker_muted,
    )

    if args.dry_run:
        _stdin_loop(ui)
        return 0

    from app_config import get_app_config_value
    from wake_word import WakeManager, _wake_log

    def _lightweight_get_api_key() -> str:
        provider = os.getenv("BEDO_VOICE_PROVIDER")
        if provider in ("openai", "claude"):
            return os.getenv("BEDO_OPENAI_API_KEY" if provider == "openai" else "BEDO_ANTHROPIC_API_KEY", "").strip()
        env_key = (os.environ.get("BEDO_GEMINI_API_KEY") or os.environ.get("GEMINI_API_KEY") or "").strip()
        if env_key:
            return env_key
        return str(get_app_config_value("gemini_api_key", "") or "").strip()

    stdin_thread = threading.Thread(target=_stdin_loop, args=(ui,), daemon=True, name="BedoStdin")
    stdin_thread.start()

    ui.wait_for_api_key(check_fn=_lightweight_get_api_key)
    if ui._shutdown_requested.is_set():
        return 0

    lifecycle_lock = threading.RLock()
    activation_needed = threading.Event()
    bedo_holder: dict[str, object | None] = {"instance": None}
    queued_text_commands: list[str] = []
    pending_webcam: dict[str, bool | None] = {"active": None}
    wake_manager = None

    def _on_mute_change(effectively_muted: bool) -> None:
        if effectively_muted:
            ui.wake_audio = b""
        _wake_log(f"bridge._on_mute_change(effectively_muted={effectively_muted})")
        if wake_manager:
            wake_manager.set_muted(effectively_muted)

    ui.on_mute_change = _on_mute_change

    def _pre_init_text_command(text: str) -> None:
        clean = str(text or "").strip()
        if not clean:
            return
        with lifecycle_lock:
            live = bedo_holder["instance"]
            if live is not None:
                live._on_text_command(clean)  # type: ignore[attr-defined]
                return
            queued_text_commands.append(clean)
        if ui.paused:
            ui.handle_command({"cmd": "set_paused", "paused": False})
        else:
            activation_needed.set()

    def _pre_init_webcam_toggle(active: bool) -> None:
        with lifecycle_lock:
            live = bedo_holder["instance"]
            if live is not None:
                live._on_webcam_toggle_ui(active)  # type: ignore[attr-defined]
                return
            pending_webcam["active"] = bool(active)
        if active:
            if ui.paused:
                ui.handle_command({"cmd": "set_paused", "paused": False})
            else:
                activation_needed.set()

    def _dispatch_pause_toggle(paused: bool) -> None:
        if paused:
            ui.wake_audio = b""
        _wake_log(f"bridge._dispatch_pause_toggle(paused={paused})")
        with lifecycle_lock:
            live = bedo_holder["instance"]
        if live is not None:
            live._on_pause_toggle(paused)  # type: ignore[attr-defined]
            if wake_manager:
                if paused:
                    def _resume_after_mic_release() -> None:
                        live.wait_mic_released(timeout=1.5)  # type: ignore[attr-defined]
                        if ui.paused:
                            wake_manager.resume()
                    threading.Thread(target=_resume_after_mic_release, daemon=True, name="WakeResumeHandoff").start()
                else:
                    wake_manager.pause()
        else:
            if wake_manager:
                if paused:
                    wake_manager.resume()
                else:
                    wake_manager.pause()
            if not paused:
                activation_needed.set()

    ui.on_text_command = _pre_init_text_command
    ui.on_webcam_toggle = _pre_init_webcam_toggle
    ui.on_pause_toggle = _dispatch_pause_toggle

    def _on_wake(source: str, transcript: str, audio: bytes = b"") -> None:
        from wake_command import command_after_wake
        if ui.is_effectively_muted():
            return
        if wake_manager:
            wake_manager.pause()
        command = command_after_wake(transcript) if source == "wake_word" else ""
        if command and audio and os.getenv("BEDO_VOICE_PROVIDER") != "claude":
            ui.wake_audio = audio
        ui.wake_up(source=source)
        if command and not getattr(ui, "wake_audio", b""):
            _pre_init_text_command(command)
            return
        if ui.paused:
            ui.handle_command({"cmd": "set_paused", "paused": False})
        else:
            activation_needed.set()

    if not args.no_wake:
        try:
            wake_manager = WakeManager(
                models_dir=BASE_DIR / "models",
                on_wake=_on_wake,
                enable_voice=True,
                enable_clap=bool(args.enable_clap),
            )
            wake_status = wake_manager.start(
                start_muted=ui.is_effectively_muted(),
                start_paused=not ui.paused,
            )
            ui.emit("wake_status", **wake_status)
        except Exception as exc:
            ui.write_debug(f"WakeManager başlatılamadı: {exc}", level="WARN")
            wake_manager = None

    try:
        # --start-paused modunda kullanıcı "Bedo" diyene veya adadan uyandırana kadar
        # ağır Gemini Live / aksiyon kütüphanelerini (main.py) RAM'e yükleme!
        if not ui.paused or queued_text_commands:
            activation_needed.set()

        while not ui._shutdown_requested.is_set() and not activation_needed.is_set():
            activation_needed.wait(timeout=0.35)
            if not ui.paused or queued_text_commands:
                break

        if ui._shutdown_requested.is_set():
            return 0

        ui.set_state("INITIALISING")
        ui.set_init_stage("loading_core")

        from main import JarvisLive

        ui.set_init_stage("loading_memory")
        with lifecycle_lock:
            bedo = JarvisLive(ui)
            # JarvisLive.__init__ ui callback'lerini kendi metodlarına bağlar;
            # wake_manager koordinasyonunu korumak için _dispatch_pause_toggle'ı geri bağla.
            ui.on_pause_toggle = _dispatch_pause_toggle
            bedo._paused = ui.paused
            bedo_holder["instance"] = bedo
            initial_texts = list(queued_text_commands)
            queued_text_commands.clear()
            initial_webcam = pending_webcam["active"]
            pending_webcam["active"] = None

        if ui.paused and wake_manager:
            wake_manager.resume()
        if initial_webcam is not None:
            bedo._on_webcam_toggle_ui(initial_webcam)
        for pending_txt in initial_texts:
            bedo._on_text_command(pending_txt)

        asyncio.run(bedo.run())
    except KeyboardInterrupt:
        pass
    finally:
        if wake_manager:
            wake_manager.stop()
        ui.emit("stopped")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
