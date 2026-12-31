"""Render installed Windows OneCore voices to mono PCM without playing them."""
import asyncio
import io
import subprocess
import wave

import numpy as np


# Windows PowerShell exposes OneCore voices even when SAPI only lists English.
_SYNTH = r"""
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null = [Windows.Media.SpeechSynthesis.SpeechSynthesizer,Windows.Media.SpeechSynthesis,ContentType=WindowsRuntime]
$null = [Windows.Storage.Streams.DataReader,Windows.Storage.Streams,ContentType=WindowsRuntime]
function Wait-Operation($op, $type) {
    $method = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
        $_.Name -eq 'AsTask' -and $_.IsGenericMethod -and $_.GetParameters().Count -eq 1 -and
        $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation' + [char]96 + '1'
    } | Select-Object -First 1
    $task = $method.MakeGenericMethod($type).Invoke($null,@($op))
    $task.GetAwaiter().GetResult()
}
$reader = New-Object IO.StreamReader([Console]::OpenStandardInput(), [Text.Encoding]::UTF8)
$text = $reader.ReadToEnd()
$synth = [Windows.Media.SpeechSynthesis.SpeechSynthesizer]::new()
$voice = [Windows.Media.SpeechSynthesis.SpeechSynthesizer]::AllVoices | Where-Object Language -like 'tr-*' | Select-Object -First 1
if ($voice) { $synth.Voice = $voice }
$audio = Wait-Operation ($synth.SynthesizeTextToStreamAsync($text)) ([Windows.Media.SpeechSynthesis.SpeechSynthesisStream])
$data = [Windows.Storage.Streams.DataReader]::new($audio.GetInputStreamAt(0))
$size = Wait-Operation ($data.LoadAsync([uint32]$audio.Size)) ([uint32])
$bytes = New-Object byte[] $size
$data.ReadBytes($bytes)
[Console]::OpenStandardOutput().Write($bytes,0,$bytes.Length)
"""


async def synthesize(text):
    proc = await asyncio.create_subprocess_exec(
        "powershell.exe", "-NoProfile", "-NonInteractive", "-Command", _SYNTH,
        stdin=asyncio.subprocess.PIPE, stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.PIPE, creationflags=subprocess.CREATE_NO_WINDOW)
    try:
        wav, err = await asyncio.wait_for(proc.communicate(text.encode("utf8")), 20)
    finally:
        if proc.returncode is None:
            proc.kill()
            await proc.wait()
    if proc.returncode or not wav:
        raise RuntimeError("Windows ses sentezi başarısız: " + err.decode(errors="replace")[:260])
    with wave.open(io.BytesIO(wav)) as src:
        if src.getsampwidth() != 2:
            raise ValueError("Windows PCM formatı desteklenmiyor")
        samples = np.frombuffer(src.readframes(src.getnframes()), dtype="<i2")
        mono = samples.reshape(-1, src.getnchannels()).mean(axis=1)
        rate = src.getframerate()
        return np.interp(np.arange(0, len(mono), rate / 24000), np.arange(len(mono)), mono).astype("<i2").tobytes()
