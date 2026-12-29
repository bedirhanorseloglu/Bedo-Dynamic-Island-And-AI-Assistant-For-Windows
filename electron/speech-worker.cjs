'use strict';

const { spawn } = require('child_process');

const WORKER_PYTHON_CODE = [
  'import sys, json',
  'sr = None',
  'sr_rec = None',
  'whisper_model = None',
  'whisper_init_err = None',
  'try:',
  '    import speech_recognition as _sr',
  '    sr = _sr',
  '    sr_rec = _sr.Recognizer()',
  'except Exception:',
  '    pass',
  'def get_whisper():',
  '    global whisper_model, whisper_init_err',
  '    if whisper_model is not None:',
  '        return whisper_model',
  '    if whisper_init_err is not None:',
  '        return None',
  '    try:',
  '        from faster_whisper import WhisperModel',
  '        whisper_model = WhisperModel("tiny", device="cpu", compute_type="int8")',
  '        return whisper_model',
  '    except Exception as e:',
  '        whisper_init_err = str(e)',
  '        return None',
  'for line in sys.stdin:',
  '    line = line.strip()',
  '    if not line:',
  '        continue',
  '    parts = line.split("|", 1)',
  '    wav_path = parts[0]',
  '    lang = parts[1] if len(parts) > 1 else "tr-TR"',
  '    short_lang = lang.split("-")[0].lower() if lang else "tr"',
  '    try:',
  '        wm = get_whisper()',
  '        if wm is not None:',
  '            segs, _ = wm.transcribe(wav_path, language=short_lang, beam_size=1, vad_filter=False)',
  '            txt = " ".join(s.text.strip() for s in segs if s.text).strip()',
  '            if txt:',
  '                print(json.dumps({"ok": True, "text": txt}, ensure_ascii=False), flush=True)',
  '            else:',
  '                print(json.dumps({"ok": False, "error": "Konuşma algılanamadı."}), flush=True)',
  '            continue',
  '        if sr is not None and sr_rec is not None:',
  '            with sr.AudioFile(wav_path) as src:',
  '                audio = sr_rec.record(src)',
  '            txt = sr_rec.recognize_google(audio, language=lang)',
  '            print(json.dumps({"ok": True, "text": txt}, ensure_ascii=False), flush=True)',
  '            continue',
  '        err = whisper_init_err or "faster-whisper veya SpeechRecognition yüklü değil."',
  '        print(json.dumps({"ok": False, "error": err}), flush=True)',
  '    except Exception as e:',
  '        if sr is not None and isinstance(e, sr.UnknownValueError):',
  '            print(json.dumps({"ok": False, "error": "Konuşma algılanamadı."}), flush=True)',
  '        else:',
  '            print(json.dumps({"ok": False, "error": str(e)}), flush=True)',
].join('\n');

function createWarmSpeechWorker({
  resolvePythonExe = () => 'python',
  spawnImpl = spawn,
  onPipeError = () => {},
  timeoutMs = 20000,
} = {}) {
  let proc = null;
  let queue = [];
  let buffer = '';

  function rejectAll(errorMsg) {
    while (queue.length) {
      const item = queue.shift();
      item?.resolve({ ok: false, error: errorMsg });
    }
  }

  function transcribe(wavPath, lang) {
    return new Promise((resolve) => {
      if (!proc || proc.killed || !proc.stdin || !proc.stdin.writable) {
        const pythonCmd = resolvePythonExe() || 'python';
        proc = spawnImpl(pythonCmd, ['-u', '-c', WORKER_PYTHON_CODE], {
          windowsHide: true,
          stdio: ['pipe', 'pipe', 'ignore'],
        });
        buffer = '';
        try { proc.stdin?.on?.('error', onPipeError); } catch {}
        try { proc.stdout?.on?.('error', onPipeError); } catch {}
        proc.stdout?.setEncoding?.('utf8');
        proc.stdout?.on('data', (chunk) => {
          buffer += chunk;
          const lines = buffer.split('\n');
          buffer = lines.pop() || '';
          for (const raw of lines) {
            const item = queue.shift();
            if (!item) continue;
            try {
              item.resolve(JSON.parse(raw));
            } catch {
              item.resolve({ ok: false, error: 'Ses yazıya dökülemedi.' });
            }
          }
        });
        proc.on?.('error', () => {
          proc = null;
          rejectAll('Sesli dikte için sistemde Python bulunamadı.');
        });
        proc.on?.('exit', () => {
          proc = null;
          rejectAll('Ses çalışanı kapandı.');
        });
      }

      let settled = false;
      const entry = {
        resolve: (res) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          resolve(res);
        },
      };

      const timer = setTimeout(() => {
        const idx = queue.indexOf(entry);
        if (idx !== -1) queue.splice(idx, 1);
        entry.resolve({ ok: false, error: 'Ses çözme zaman aşımına uğradı.' });
      }, timeoutMs);

      queue.push(entry);
      try {
        proc.stdin.write(`${wavPath}|${lang}\n`);
      } catch {
        const idx = queue.indexOf(entry);
        if (idx !== -1) queue.splice(idx, 1);
        entry.resolve({ ok: false, error: 'Ses yazıya dökülemedi.' });
      }
    });
  }

  function stop() {
    if (proc) {
      try { proc.kill(); } catch {}
      proc = null;
    }
    rejectAll('Ses çalışanı kapandı.');
  }

  return { transcribe, stop };
}

module.exports = {
  createWarmSpeechWorker,
};
