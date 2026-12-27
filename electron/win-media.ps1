param(
    [string]$Action = "status",
    [string]$LastTitle = "",
    [string]$LastSourceApp = "",
    [double]$Position = -1
)

[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

if ($Action -in @('playpause', 'next', 'prev')) {
    try {
        Add-Type -TypeDefinition @'
        using System;
        using System.Runtime.InteropServices;
        public static class WinMediaKey {
            [DllImport("user32.dll")] public static extern void keybd_event(byte bVk, byte bScan, uint dwFlags, uint dwExtraInfo);
            public static void SendNext() {
                keybd_event(0xB0, 0, 0, 0);
                keybd_event(0xB0, 0, 2, 0);
            }
            public static void SendPrev() {
                keybd_event(0xB1, 0, 0, 0);
                keybd_event(0xB1, 0, 2, 0);
            }
            public static void SendPlayPause() {
                keybd_event(0xB3, 0, 0, 0);
                keybd_event(0xB3, 0, 2, 0);
            }
        }
'@
    } catch {}
}

Add-Type -AssemblyName System.Runtime.WindowsRuntime

$asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
    $_.Name -eq 'AsTask' -and
    $_.GetParameters().Count -eq 1 -and
    $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
})[0]

function Await-WinRT($WinRtTask, $ResultType) {
    $asTask = $asTaskGeneric.MakeGenericMethod($ResultType)
    $netTask = $asTask.Invoke($null, @($WinRtTask))
    $netTask.Wait(-1) | Out-Null
    return $netTask.Result
}

$null = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager, Windows.Media.Control, ContentType = WindowsRuntime]
$null = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties, Windows.Media.Control, ContentType = WindowsRuntime]
$null = [Windows.Storage.Streams.DataReader, Windows.Storage.Streams, ContentType = WindowsRuntime]
$null = [Windows.Storage.Streams.IInputStream, Windows.Storage.Streams, ContentType = WindowsRuntime]
$null = [Windows.Storage.Streams.IRandomAccessStream, Windows.Storage.Streams, ContentType = WindowsRuntime]
$null = [Windows.Storage.Streams.IRandomAccessStreamWithContentType, Windows.Storage.Streams, ContentType = WindowsRuntime]

try {
    $manager = Await-WinRT ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]::RequestAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager])
    $session = $null
    $sessions = $manager.GetSessions()

    if ($sessions -and $sessions.Count -gt 0) {
        # 1. Prefer last controlled sourceApp if it is actively Playing
        if (-not [string]::IsNullOrWhiteSpace($LastSourceApp)) {
            foreach ($s in $sessions) {
                try {
                    if ([string]$s.SourceAppUserModelId -eq $LastSourceApp) {
                        $pb = $s.GetPlaybackInfo()
                        if ($pb.PlaybackStatus -eq [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionPlaybackStatus]::Playing) {
                            $session = $s
                            break
                        }
                    }
                } catch {}
            }
        }
        # 2. Otherwise pick any actively Playing session
        if ($null -eq $session) {
            foreach ($s in $sessions) {
                try {
                    $pb = $s.GetPlaybackInfo()
                    if ($pb.PlaybackStatus -eq [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionPlaybackStatus]::Playing) {
                        $session = $s
                        break
                    }
                } catch {}
            }
        }
        # 3. Stick to last controlled sourceApp while Changing/Paused instead of hijacking to another tab/app
        if ($null -eq $session -and -not [string]::IsNullOrWhiteSpace($LastSourceApp)) {
            foreach ($s in $sessions) {
                try {
                    if ([string]$s.SourceAppUserModelId -eq $LastSourceApp) {
                        $pb = $s.GetPlaybackInfo()
                        if (
                            $pb.PlaybackStatus -ne [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionPlaybackStatus]::Closed -and
                            $pb.PlaybackStatus -ne [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionPlaybackStatus]::Stopped
                        ) {
                            $session = $s
                            break
                        }
                    }
                } catch {}
            }
        }
    }
    if ($null -eq $session) {
        $session = $manager.GetCurrentSession()
    }

    if ($null -eq $session) {
        Write-Output '{"hasSession":false}'
        exit 0
    }

    if ($Action -eq "playpause") {
        $null = Await-WinRT ($session.TryTogglePlayPauseAsync()) ([bool])
        Start-Sleep -Milliseconds 120
    } elseif ($Action -eq "next") {
        $res = Await-WinRT ($session.TrySkipNextAsync()) ([bool])
        if (-not $res) {
            try { [WinMediaKey]::SendNext() } catch {}
        }
        Start-Sleep -Milliseconds 180
        for ($i = 0; $i -lt 4; $i++) {
            try {
                if ($session.GetPlaybackInfo().PlaybackStatus -ne [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionPlaybackStatus]::Changing) { break }
            } catch { break }
            Start-Sleep -Milliseconds 50
        }
    } elseif ($Action -eq "prev") {
        $res = Await-WinRT ($session.TrySkipPreviousAsync()) ([bool])
        if (-not $res) {
            try { [WinMediaKey]::SendPrev() } catch {}
        }
        Start-Sleep -Milliseconds 180
        for ($i = 0; $i -lt 4; $i++) {
            try {
                if ($session.GetPlaybackInfo().PlaybackStatus -ne [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionPlaybackStatus]::Changing) { break }
            } catch { break }
            Start-Sleep -Milliseconds 50
        }
    } elseif ($Action -eq "seek" -and $Position -ge 0) {
        $ticks = [long]($Position * 10000000)
        $null = Await-WinRT ($session.TryChangePlaybackPositionAsync($ticks)) ([bool])
        Start-Sleep -Milliseconds 80
    }

    $props = Await-WinRT ($session.TryGetMediaPropertiesAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties])
    $playbackInfo = $session.GetPlaybackInfo()
    if (
        $playbackInfo.PlaybackStatus -eq [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionPlaybackStatus]::Closed -or
        $playbackInfo.PlaybackStatus -eq [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionPlaybackStatus]::Stopped
    ) {
        Write-Output '{"hasSession":false}'
        exit 0
    }
    $timeline = $session.GetTimelineProperties()
    $nowUtc = [DateTimeOffset]::UtcNow

    $isPlaying = ($playbackInfo.PlaybackStatus -eq [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionPlaybackStatus]::Playing)
    $titleStr = [string]$props.Title
    if (-not $isPlaying -and [string]::IsNullOrWhiteSpace($titleStr)) {
        Write-Output '{"hasSession":false}'
        exit 0
    }

    $posSec = [math]::Round($timeline.Position.TotalSeconds, 3)
    $endSec = [math]::Round($timeline.EndTime.TotalSeconds, 3)
    if ($null -ne $timeline.LastUpdatedTime -and $timeline.LastUpdatedTime.Year -gt 2000 -and $isPlaying) {
        $elapsed = ($nowUtc - $timeline.LastUpdatedTime).TotalSeconds
        if ($elapsed -gt 0 -and $elapsed -lt 3600) {
            $posSec = [math]::Round($posSec + $elapsed, 3)
        }
    }
    if ($posSec -lt 0) { $posSec = 0 }
    if ($endSec -gt 0 -and $posSec -gt $endSec) { $posSec = $endSec }

    $sourceAppStr = [string]$session.SourceAppUserModelId
    $sameTrackCached = (
        -not [string]::IsNullOrWhiteSpace($LastTitle) -and
        $LastTitle -eq $titleStr -and
        ([string]::IsNullOrWhiteSpace($LastSourceApp) -or $LastSourceApp -eq $sourceAppStr)
    )

    $thumbBase64 = ""
    if (-not $sameTrackCached -and $null -ne $props.Thumbnail) {
        try {
            $stream = Await-WinRT ($props.Thumbnail.OpenReadAsync()) ([Windows.Storage.Streams.IRandomAccessStreamWithContentType])
            $asStreamMethod = [System.IO.WindowsRuntimeStreamExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsStreamForRead' -and $_.GetParameters().Count -eq 1 } | Select-Object -First 1
            $netStream = $asStreamMethod.Invoke($null, @($stream))
            $ms = New-Object System.IO.MemoryStream
            $netStream.CopyTo($ms)
            $bytes = $ms.ToArray()
            if ($bytes.Length -gt 0) {
                $mime = if ($stream.ContentType) { $stream.ContentType } else { "image/jpeg" }
                if ($bytes.Length -ge 8 -and $bytes[0] -eq 0x89 -and $bytes[1] -eq 0x50 -and $bytes[2] -eq 0x4E -and $bytes[3] -eq 0x47) {
                    $mime = "image/png"
                } elseif ($bytes.Length -ge 3 -and $bytes[0] -eq 0xFF -and $bytes[1] -eq 0xD8 -and $bytes[2] -eq 0xFF) {
                    $mime = "image/jpeg"
                } elseif ($bytes.Length -ge 12 -and $bytes[0] -eq 0x52 -and $bytes[1] -eq 0x49 -and $bytes[2] -eq 0x46 -and $bytes[3] -eq 0x46 -and $bytes[8] -eq 0x57 -and $bytes[9] -eq 0x45 -and $bytes[10] -eq 0x42 -and $bytes[11] -eq 0x50) {
                    $mime = "image/webp"
                }
                $thumbBase64 = "data:" + $mime + ";base64," + [Convert]::ToBase64String($bytes)
            }
            $ms.Dispose()
            $netStream.Dispose()
        } catch {
            $thumbBase64 = ""
        }
    }

    $result = @{
        hasSession = $true
        title = $titleStr
        artist = [string]$props.Artist
        album = [string]$props.AlbumTitle
        isPlaying = [bool]$isPlaying
        playbackStatus = [string]$playbackInfo.PlaybackStatus
        position = $posSec
        duration = $endSec
        positionUpdatedAt = $nowUtc.ToUnixTimeMilliseconds()
        sourceApp = [string]$session.SourceAppUserModelId
        thumbnail = $thumbBase64
    }

    Write-Output ($result | ConvertTo-Json -Compress)
} catch {
    Write-Output ('{"hasSession":false,"error":' + ($_.Exception.Message | ConvertTo-Json -Compress) + '}')
}
