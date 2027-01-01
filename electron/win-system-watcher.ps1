param(
    [int]$ElectronPid = 0,
    [long]$OverlayHwnd = 0
)

[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$ErrorActionPreference = 'SilentlyContinue'
$ghelperBridgeLoaded = $false
try {
    Import-Module (Join-Path $PSScriptRoot 'ghelper-notification-bridge.psm1') -ErrorAction Stop
    $ghelperBridgeLoaded = [bool](Start-GHelperNotificationBridge)
} catch {}

Add-Type -TypeDefinition @'
using System;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;

[Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IAudioEndpointVolume {
    int RegisterControlChangeNotify(IntPtr pNotify);
    int UnregisterControlChangeNotify(IntPtr pNotify);
    int GetChannelCount(out int pnChannelCount);
    int SetMasterVolumeLevel(float fLevelDB, Guid pguidEventContext);
    int SetMasterVolumeLevelScalar(float fLevel, Guid pguidEventContext);
    int GetMasterVolumeLevel(out float pfLevelDB);
    int GetMasterVolumeLevelScalar(out float pfLevel);
    int SetChannelVolumeLevel(uint nChannel, float fLevelDB, Guid pguidEventContext);
    int SetChannelVolumeLevelScalar(uint nChannel, float fLevel, Guid pguidEventContext);
    int GetChannelVolumeLevel(uint nChannel, out float pfLevelDB);
    int GetChannelVolumeLevelScalar(uint nChannel, out float pfLevel);
    int SetMute([MarshalAs(UnmanagedType.Bool)] bool bMute, Guid pguidEventContext);
    int GetMute(out bool pbMute);
}

[Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IMMDevice {
    int Activate(ref Guid id, int clsCtx, int activationParams, out IAudioEndpointVolume aev);
    int OpenPropertyStore(int stgmAccess, out IntPtr ppProperties);
    int GetId([MarshalAs(UnmanagedType.LPWStr)] out string ppstrId);
}

[Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IMMDeviceEnumerator {
    int EnumAudioEndpoints(int dataFlow, int dwStateMask, out IntPtr ppDevices);
    int GetDefaultAudioEndpoint(int dataFlow, int role, out IMMDevice endpoint);
}

[ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")]
class MMDeviceEnumeratorComObject { }

public class WinAudioHelper {
    private static IMMDeviceEnumerator sharedEnumerator;
    private static IAudioEndpointVolume renderEndpoint;
    private static string cachedRenderDeviceId;
    private static long lastRenderDeviceCheckTicks;

    private static IAudioEndpointVolume captureEndpoint;
    private static string cachedCaptureDeviceId;
    private static long lastCaptureDeviceCheckTicks;

    private const long DEVICE_RECHECK_INTERVAL_TICKS = 30000000L; // 3 seconds

    private static IMMDeviceEnumerator GetEnumerator() {
        if (sharedEnumerator == null) {
            sharedEnumerator = new MMDeviceEnumeratorComObject() as IMMDeviceEnumerator;
        }
        return sharedEnumerator;
    }

    private static void ReleaseEnumerator() {
        if (sharedEnumerator != null) {
            try { Marshal.ReleaseComObject(sharedEnumerator); } catch {}
            sharedEnumerator = null;
        }
    }

    public static void InvalidateRenderEndpoint() {
        if (renderEndpoint != null) {
            try { Marshal.ReleaseComObject(renderEndpoint); } catch {}
            renderEndpoint = null;
        }
        cachedRenderDeviceId = null;
        lastRenderDeviceCheckTicks = 0;
    }

    public static void InvalidateCaptureEndpoint() {
        if (captureEndpoint != null) {
            try { Marshal.ReleaseComObject(captureEndpoint); } catch {}
            captureEndpoint = null;
        }
        cachedCaptureDeviceId = null;
        lastCaptureDeviceCheckTicks = 0;
    }

    public static void InvalidateAudioEndpoint() {
        InvalidateRenderEndpoint();
        InvalidateCaptureEndpoint();
        ReleaseEnumerator();
    }

    private static bool EnsureRenderEndpoint(bool forceCheck) {
        long nowTicks = DateTime.UtcNow.Ticks;
        if (renderEndpoint != null && !forceCheck && (nowTicks - lastRenderDeviceCheckTicks) < DEVICE_RECHECK_INTERVAL_TICKS) {
            return true;
        }
        lastRenderDeviceCheckTicks = nowTicks;
        IMMDevice dev = null;
        try {
            var enumerator = GetEnumerator();
            if (enumerator == null) {
                InvalidateRenderEndpoint();
                return false;
            }
            enumerator.GetDefaultAudioEndpoint(0, 1, out dev);
            if (dev == null) {
                enumerator.GetDefaultAudioEndpoint(0, 0, out dev);
            }
            if (dev == null) {
                InvalidateRenderEndpoint();
                return false;
            }
            string devId = null;
            try { dev.GetId(out devId); } catch {}
            if (renderEndpoint != null && devId != null && devId == cachedRenderDeviceId) {
                return true;
            }
            InvalidateRenderEndpoint();
            Guid epvId = typeof(IAudioEndpointVolume).GUID;
            dev.Activate(ref epvId, 23, 0, out renderEndpoint);
            if (renderEndpoint == null) return false;
            cachedRenderDeviceId = devId;
            return true;
        } catch {
            InvalidateRenderEndpoint();
            ReleaseEnumerator();
            return false;
        } finally {
            if (dev != null) try { Marshal.ReleaseComObject(dev); } catch {}
        }
    }

    private static bool EnsureCaptureEndpoint(bool forceCheck) {
        long nowTicks = DateTime.UtcNow.Ticks;
        if (captureEndpoint != null && !forceCheck && (nowTicks - lastCaptureDeviceCheckTicks) < DEVICE_RECHECK_INTERVAL_TICKS) {
            return true;
        }
        lastCaptureDeviceCheckTicks = nowTicks;
        IMMDevice dev = null;
        try {
            var enumerator = GetEnumerator();
            if (enumerator == null) {
                InvalidateCaptureEndpoint();
                return false;
            }
            enumerator.GetDefaultAudioEndpoint(1, 1, out dev);
            if (dev == null) {
                enumerator.GetDefaultAudioEndpoint(1, 0, out dev);
            }
            if (dev == null) {
                enumerator.GetDefaultAudioEndpoint(1, 2, out dev);
            }
            if (dev == null) {
                InvalidateCaptureEndpoint();
                return false;
            }
            string devId = null;
            try { dev.GetId(out devId); } catch {}
            if (captureEndpoint != null && devId != null && devId == cachedCaptureDeviceId) {
                return true;
            }
            InvalidateCaptureEndpoint();
            Guid epvId = typeof(IAudioEndpointVolume).GUID;
            dev.Activate(ref epvId, 23, 0, out captureEndpoint);
            if (captureEndpoint == null) return false;
            cachedCaptureDeviceId = devId;
            return true;
        } catch {
            InvalidateCaptureEndpoint();
            ReleaseEnumerator();
            return false;
        } finally {
            if (dev != null) try { Marshal.ReleaseComObject(dev); } catch {}
        }
    }

    public static int GetVolume(out bool muted) {
        muted = false;
        for (int attempt = 0; attempt < 2; attempt++) {
            try {
                if (!EnsureRenderEndpoint(attempt > 0)) return -1;
                float v = 0;
                int hrVol = renderEndpoint.GetMasterVolumeLevelScalar(out v);
                int hrMute = renderEndpoint.GetMute(out muted);
                if (hrVol < 0 || hrMute < 0) {
                    InvalidateRenderEndpoint();
                    continue;
                }
                return (int)Math.Round(v * 100);
            } catch {
                InvalidateRenderEndpoint();
            }
        }
        return -1;
    }

    public static int GetMicMuted(out bool muted) {
        muted = false;
        for (int attempt = 0; attempt < 2; attempt++) {
            try {
                if (!EnsureCaptureEndpoint(attempt > 0)) return -1;
                int hrMute = captureEndpoint.GetMute(out muted);
                if (hrMute < 0) {
                    InvalidateCaptureEndpoint();
                    continue;
                }
                return 0;
            } catch {
                InvalidateCaptureEndpoint();
            }
        }
        return -1;
    }

    public static bool SetMicMuted(bool mute) {
        try {
            var enumerator = GetEnumerator();
            if (enumerator == null) return false;
            Guid epvId = typeof(IAudioEndpointVolume).GUID;
            bool anySucceeded = false;
            for (int role = 0; role < 3; role++) {
                IMMDevice dev = null;
                IAudioEndpointVolume ep = null;
                try {
                    enumerator.GetDefaultAudioEndpoint(1, role, out dev);
                    if (dev != null) {
                        dev.Activate(ref epvId, 23, 0, out ep);
                        if (ep != null && ep.SetMute(mute, Guid.Empty) >= 0) {
                            anySucceeded = true;
                        }
                    }
                } finally {
                    if (ep != null) try { Marshal.ReleaseComObject(ep); } catch {}
                    if (dev != null) try { Marshal.ReleaseComObject(dev); } catch {}
                }
            }
            return anySucceeded;
        } catch {
            InvalidateCaptureEndpoint();
            ReleaseEnumerator();
            return false;
        }
    }

    public static bool SetVolume(int percent) {
        int clamped = Math.Max(0, Math.Min(100, percent));
        for (int attempt = 0; attempt < 2; attempt++) {
            try {
                if (!EnsureRenderEndpoint(attempt > 0)) return false;
                int hr1 = renderEndpoint.SetMasterVolumeLevelScalar(clamped / 100.0f, Guid.Empty);
                int hr2 = renderEndpoint.SetMute(clamped <= 0, Guid.Empty);
                if (hr1 < 0 || hr2 < 0) {
                    InvalidateRenderEndpoint();
                    continue;
                }
                return true;
            } catch {
                InvalidateRenderEndpoint();
            }
        }
        return false;
    }

    public static bool SetMuted(bool mute) {
        for (int attempt = 0; attempt < 2; attempt++) {
            try {
                if (!EnsureRenderEndpoint(attempt > 0)) return false;
                int hr = renderEndpoint.SetMute(mute, Guid.Empty);
                if (hr < 0) {
                    InvalidateRenderEndpoint();
                    continue;
                }
                return true;
            } catch {
                InvalidateRenderEndpoint();
            }
        }
        return false;
    }

    public static bool ToggleMute() {
        for (int attempt = 0; attempt < 2; attempt++) {
            try {
                bool muted = false;
                if (GetVolume(out muted) < 0 || renderEndpoint == null) return false;
                int hr = renderEndpoint.SetMute(!muted, Guid.Empty);
                if (hr < 0) {
                    InvalidateRenderEndpoint();
                    continue;
                }
                return true;
            } catch {
                InvalidateRenderEndpoint();
            }
        }
        return false;
    }
}

public static class WinWindowHelper {
    [StructLayout(LayoutKind.Sequential)] public struct RECT {
        public int Left, Top, Right, Bottom;
    }
    [StructLayout(LayoutKind.Sequential)] public struct MONITORINFO {
        public int cbSize;
        public RECT rcMonitor;
        public RECT rcWork;
        public uint dwFlags;
    }
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll", SetLastError = true)] static extern bool GetWindowRect(IntPtr hWnd, out RECT rect);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr hWnd, StringBuilder lpString, int nMaxCount);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern bool SetWindowText(IntPtr hWnd, string lpString);
    [DllImport("user32.dll")] static extern bool IsWindow(IntPtr hWnd);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr hWnd);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint processId);
    [DllImport("dwmapi.dll")] static extern int DwmSetWindowAttribute(IntPtr hwnd, int dwAttribute, ref uint pvAttribute, int cbAttribute);
    [DllImport("user32.dll")] static extern IntPtr MonitorFromWindow(IntPtr hWnd, uint flags);
    [DllImport("user32.dll", CharSet = CharSet.Auto)] static extern bool GetMonitorInfo(IntPtr hMonitor, ref MONITORINFO info);
    [DllImport("kernel32.dll", SetLastError = true)] static extern IntPtr OpenProcess(uint dwDesiredAccess, bool bInheritHandle, uint dwProcessId);
    [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)] static extern bool QueryFullProcessImageName(IntPtr hProcess, uint dwFlags, StringBuilder lpExeName, ref uint lpdwSize);
    [DllImport("kernel32.dll", SetLastError = true)] static extern uint WaitForSingleObject(IntPtr hHandle, uint dwMilliseconds);
    [DllImport("kernel32.dll", SetLastError = true)] static extern bool CloseHandle(IntPtr hObject);
    [DllImport("shell32.dll")] static extern int SHQueryUserNotificationState(out int pquns);

    const uint PROCESS_QUERY_LIMITED_INFORMATION = 0x1000;
    const uint SYNCHRONIZE = 0x00100000;
    const uint WAIT_OBJECT_0 = 0x00000000;
    const int QUNS_RUNNING_D3D_FULL_SCREEN = 3;
    const int DWMWA_WINDOW_CORNER_PREFERENCE = 33;
    const int DWMWA_BORDER_COLOR = 34;
    const int DWMWA_CAPTION_COLOR = 35;
    const uint DWMWCP_DONOTROUND = 1;
    const uint DWMWA_COLOR_NONE = 0xFFFFFFFE;

    static IntPtr watchedParentHandle = IntPtr.Zero;
    static int watchedParentPid = 0;
    static long configuredOverlayHwnd = 0;

    public static bool EnforceFramelessOverlay(long hwndValue, bool forceRefresh) {
        if (hwndValue == 0) return false;
        IntPtr hwnd = new IntPtr(hwndValue);
        if (!IsWindow(hwnd)) return false;
        if (!forceRefresh && configuredOverlayHwnd == hwndValue) {
            return true;
        }
        try {
            SetWindowText(hwnd, "");
            // Suppress Windows 11 DWM 1px accent/white border, caption color, and outer frame corner rounding
            uint cornerPref = DWMWCP_DONOTROUND;
            DwmSetWindowAttribute(hwnd, DWMWA_WINDOW_CORNER_PREFERENCE, ref cornerPref, sizeof(uint));
            uint colorNone = DWMWA_COLOR_NONE;
            DwmSetWindowAttribute(hwnd, DWMWA_BORDER_COLOR, ref colorNone, sizeof(uint));
            DwmSetWindowAttribute(hwnd, DWMWA_CAPTION_COLOR, ref colorNone, sizeof(uint));
            configuredOverlayHwnd = hwndValue;
            return true;
        } catch {
            return false;
        }
    }

    static uint cachedPid = 0;
    static string cachedProcName = "";
    static bool cachedIsGame = false;
    static bool cachedIsExcluded = false;
    static bool cachedPathDenied = false;

    public static bool IsParentProcessAlive(int parentPid) {
        if (parentPid <= 0) return true;
        if (watchedParentPid != parentPid) {
            if (watchedParentHandle != IntPtr.Zero) {
                try { CloseHandle(watchedParentHandle); } catch {}
                watchedParentHandle = IntPtr.Zero;
            }
            watchedParentPid = parentPid;
            watchedParentHandle = OpenProcess(SYNCHRONIZE, false, (uint)parentPid);
        }
        if (watchedParentHandle == IntPtr.Zero) {
            // If SYNCHRONIZE handle could not be opened, try QueryLimitedInformation once
            IntPtr hCheck = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, (uint)parentPid);
            if (hCheck == IntPtr.Zero) {
                return Marshal.GetLastWin32Error() == 5; // Access denied means still alive
            }
            CloseHandle(hCheck);
            return true;
        }
        uint waitRes = WaitForSingleObject(watchedParentHandle, 0);
        if (waitRes == WAIT_OBJECT_0) {
            try { CloseHandle(watchedParentHandle); } catch {}
            watchedParentHandle = IntPtr.Zero;
            return false;
        }
        return true;
    }

    static string GetProcessImagePath(uint processId, out bool accessDenied) {
        accessDenied = false;
        IntPtr hProc = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, processId);
        if (hProc == IntPtr.Zero) {
            int err = Marshal.GetLastWin32Error();
            if (err == 5) accessDenied = true;
            return null;
        }
        try {
            StringBuilder sb = new StringBuilder(1024);
            uint size = (uint)sb.Capacity;
            if (QueryFullProcessImageName(hProc, 0, sb, ref size)) {
                return sb.ToString();
            }
            return null;
        } finally {
            CloseHandle(hProc);
        }
    }

    static readonly string[] NonGameProcesses = {
        "chrome", "chromium", "chrome_proxy", "msedge", "msedgewebview2", "firefox",
        "brave", "opera", "opera_gx", "vivaldi", "arc", "librewolf", "waterfox",
        "thorium", "yandex", "duckduckgo", "zen", "comet", "browser", "applicationframehost",
        "vlc", "mpc-hc", "mpc-hc64", "mpc-be", "potplayer", "potplayermini64", "wmplayer", "moviesandtv",
        "netflix", "spotify", "steam", "steamwebhelper", "epicgameslauncher", "battle.net", "eadesktop",
        "explorer", "lockapp", "searchhost", "shellexperiencehost", "startmenuexperiencehost",
        "textinputhost", "dwm", "mstsc", "rdpclip", "taskmgr", "code", "cursor", "windsurf",
        "antigravity", "windowsterminal", "wt", "powershell", "pwsh", "cmd", "discord", "zoom", "teams", "ms-teams"
    };

    static readonly string[] NonGamePathMarkers = {
        "\\google\\chrome\\", "\\microsoft\\edge\\", "\\mozilla firefox\\",
        "\\bravesoftware\\brave-browser\\", "\\opera software\\",
        "\\videolan\\vlc\\", "\\windows media player\\", "\\windows\\system32\\", "\\windows\\explorer.exe"
    };

    static readonly string[] GameInstallMarkers = {
        "\\steamapps\\common\\", "\\epic games\\", "\\xboxgames\\",
        "\\gog games\\", "\\riot games\\", "\\ubisoft game launcher\\games\\",
        "\\ea games\\", "\\origin games\\", "\\games\\"
    };

    static void ClassifyProcess(uint processId, out string procBaseName, out bool isGame, out bool isExcluded, out bool pathDenied) {
        if (processId == cachedPid && processId != 0) {
            procBaseName = cachedProcName;
            isGame = cachedIsGame;
            isExcluded = cachedIsExcluded;
            pathDenied = cachedPathDenied;
            return;
        }
        procBaseName = "";
        isGame = false;
        isExcluded = false;
        pathDenied = false;
        try {
            string executablePath = GetProcessImagePath(processId, out pathDenied);
            if (!string.IsNullOrEmpty(executablePath)) {
                string normalizedPath = executablePath.Replace('/', '\\').ToLowerInvariant();
                procBaseName = Path.GetFileNameWithoutExtension(executablePath) ?? "";
                string fileBase = procBaseName.ToLowerInvariant();
                foreach (string excluded in NonGameProcesses) {
                    if (fileBase == excluded) {
                        isExcluded = true;
                        break;
                    }
                }
                if (!isExcluded) {
                    foreach (string marker in NonGamePathMarkers) {
                        if (normalizedPath.Contains(marker)) {
                            isExcluded = true;
                            break;
                        }
                    }
                }
                if (!isExcluded) {
                    foreach (string marker in GameInstallMarkers) {
                        if (normalizedPath.Contains(marker)) {
                            isGame = true;
                            break;
                        }
                    }
                }
            }
        } catch {}

        cachedPid = processId;
        cachedProcName = procBaseName;
        cachedIsGame = isGame;
        cachedIsExcluded = isExcluded;
        cachedPathDenied = pathDenied;
    }

    public static void GetForegroundAppContext(int excludedPid, out string appName, out string category) {
        appName = "";
        category = "desktop";
        try {
            IntPtr hwnd = GetForegroundWindow();
            if (hwnd == IntPtr.Zero || !IsWindowVisible(hwnd)) return;
            uint processId;
            GetWindowThreadProcessId(hwnd, out processId);
            if (processId == 0 || processId == (uint)excludedPid) return;

            string proc;
            bool isGame, isExcluded, pathDenied;
            ClassifyProcess(processId, out proc, out isGame, out isExcluded, out pathDenied);
            proc = (proc ?? "").Trim();
            if (proc.Length == 0) return;

            string low = proc.ToLowerInvariant();
            appName = proc;

            if (low == "zoom" || low == "teams" || low == "ms-teams" || low == "discord" || low == "skype" || low == "webex" || low == "slack") {
                category = "meeting";
                return;
            }
            if (low == "code" || low == "cursor" || low == "windsurf" || low == "antigravity" || low == "antigravity ide" ||
                low == "idea64" || low == "pycharm64" || low == "webstorm64" || low == "devenv" ||
                low == "windowsterminal" || low == "wt" || low == "pwsh" || low == "powershell" || low == "cmd") {
                category = "code";
                return;
            }
            if (low == "spotify" || low == "vlc" || low == "mpc-hc64" || low == "potplayer" || low == "applemusic") {
                category = "media";
                return;
            }
            if (low == "chrome" || low == "msedge" || low == "firefox" || low == "brave" || low == "comet" || low == "arc" || low == "vivaldi") {
                StringBuilder titleSb = new StringBuilder(256);
                GetWindowText(hwnd, titleSb, titleSb.Capacity);
                string title = titleSb.ToString().ToLowerInvariant();
                if (title.Contains("meet.google.com") || title.Contains("google meet") || title.Contains("zoom") || title.Contains("microsoft teams")) {
                    category = "meeting";
                } else if (title.Contains("youtube") || title.Contains("netflix") || title.Contains("twitch") || title.Contains("tv+") || title.Contains("tvplus")) {
                    category = "media";
                } else {
                    category = "browser";
                }
                return;
            }
            if (isGame && !isExcluded) {
                category = "game";
                return;
            }
        } catch {}
    }

    static bool IsWindowCoveringMonitor(IntPtr hwnd) {
        RECT windowRect;
        if (!GetWindowRect(hwnd, out windowRect)) return false;
        IntPtr monitor = MonitorFromWindow(hwnd, 2);
        if (monitor == IntPtr.Zero) return false;
        MONITORINFO info = new MONITORINFO();
        info.cbSize = Marshal.SizeOf(typeof(MONITORINFO));
        if (!GetMonitorInfo(monitor, ref info)) return false;
        const int edgeTolerance = 8;
        return Math.Abs(windowRect.Left - info.rcMonitor.Left) <= edgeTolerance &&
            Math.Abs(windowRect.Top - info.rcMonitor.Top) <= edgeTolerance &&
            Math.Abs(windowRect.Right - info.rcMonitor.Right) <= edgeTolerance &&
            Math.Abs(windowRect.Bottom - info.rcMonitor.Bottom) <= edgeTolerance;
    }

    public static bool IsFullscreenGame(int excludedPid) {
        try {
            IntPtr hwnd = GetForegroundWindow();
            if (hwnd == IntPtr.Zero || !IsWindowVisible(hwnd)) return false;
            uint processId;
            GetWindowThreadProcessId(hwnd, out processId);
            if (processId == 0 || processId == (uint)excludedPid) return false;

            string proc;
            bool isGame, isExcluded, pathDenied;
            ClassifyProcess(processId, out proc, out isGame, out isExcluded, out pathDenied);
            if (isExcluded) return false;

            // Fast D3D exclusive fullscreen check (works even with strict kernel anti-cheat)
            int quns = 0;
            if (SHQueryUserNotificationState(out quns) == 0 && quns == QUNS_RUNNING_D3D_FULL_SCREEN) {
                return true;
            }

            // Borderless/windowed fullscreen: match known game paths OR anti-cheat protected processes (Access Denied)
            if (!isGame && !pathDenied) return false;
            return IsWindowCoveringMonitor(hwnd);
        } catch { return false; }
    }
}

public static class WinMediaKeyHelper {
    [DllImport("user32.dll")]
    private static extern void keybd_event(byte bVk, byte bScan, uint dwFlags, uint dwExtraInfo);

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

# Load WinRT UserNotificationListener
$notifSupported = $false
$listener = $null
$asTaskGeneric = $null
$asStreamMethod = $null
try {
    Add-Type -AssemblyName System.Runtime.WindowsRuntime
    [Windows.UI.Notifications.Management.UserNotificationListener, Windows.UI.Notifications, ContentType = WindowsRuntime] | Out-Null
    [Windows.UI.Notifications.NotificationKinds, Windows.UI.Notifications, ContentType = WindowsRuntime] | Out-Null
    [Windows.UI.Notifications.UserNotification, Windows.UI.Notifications, ContentType = WindowsRuntime] | Out-Null
    [Windows.Storage.Streams.IRandomAccessStreamWithContentType, Windows.Storage.Streams, ContentType = WindowsRuntime] | Out-Null
    $asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
        $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
    })[0]
    $asStreamMethod = [System.IO.WindowsRuntimeStreamExtensions].GetMethods() | Where-Object {
        $_.Name -eq 'AsStreamForRead' -and $_.GetParameters().Count -eq 1
    } | Select-Object -First 1
    $listener = [Windows.UI.Notifications.Management.UserNotificationListener]::Current
    if ($listener.GetAccessStatus().ToString() -eq 'Allowed') {
        $notifSupported = $true
    }
} catch {}

$script:asTaskGenericCache = @{}
function Start-AsyncOp($WinRtOperation, $ResultType) {
    if (-not $script:asTaskGenericCache.ContainsKey($ResultType)) {
        $script:asTaskGenericCache[$ResultType] = $asTaskGeneric.MakeGenericMethod($ResultType)
    }
    return $script:asTaskGenericCache[$ResultType].Invoke($null, @($WinRtOperation))
}

$mediaManager = $null
$lastMediaSig = ''
$lastMediaSourceApp = ''
$lastMediaTitle = ''
$lastMediaArtist = ''
$lastThumbSig = ''
$lastMediaPoll = [DateTimeOffset]::MinValue
$lastMediaPos = -1.0
$lastMediaPosAt = [DateTimeOffset]::MinValue

function Select-PreferredMediaSession($sessions, $manager, [string]$preferredSourceApp) {
    $selected = $null
    if ($sessions -and $sessions.Count -gt 0) {
        # 1. Prefer last controlled sourceApp if actively Playing
        if (-not [string]::IsNullOrWhiteSpace($preferredSourceApp)) {
            foreach ($s in $sessions) {
                try {
                    if ([string]$s.SourceAppUserModelId -eq $preferredSourceApp) {
                        $pb = $s.GetPlaybackInfo()
                        if ($pb.PlaybackStatus -eq [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionPlaybackStatus]::Playing) {
                            $selected = $s
                            break
                        }
                    }
                } catch {}
            }
        }
        # 2. Otherwise pick any actively Playing session
        if ($null -eq $selected) {
            foreach ($s in $sessions) {
                try {
                    $pb = $s.GetPlaybackInfo()
                    if ($pb.PlaybackStatus -eq [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionPlaybackStatus]::Playing) {
                        $selected = $s
                        break
                    }
                } catch {}
            }
        }
        # 3. Stick to preferred sourceApp while Changing/Paused instead of hijacking to another app/tab
        if ($null -eq $selected -and -not [string]::IsNullOrWhiteSpace($preferredSourceApp)) {
            foreach ($s in $sessions) {
                try {
                    if ([string]$s.SourceAppUserModelId -eq $preferredSourceApp) {
                        $pb = $s.GetPlaybackInfo()
                        if (
                            $pb.PlaybackStatus -ne [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionPlaybackStatus]::Closed -and
                            $pb.PlaybackStatus -ne [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionPlaybackStatus]::Stopped
                        ) {
                            $selected = $s
                            break
                        }
                    }
                } catch {}
            }
        }
    }
    if ($null -eq $selected -and $null -ne $manager) {
        $selected = $manager.GetCurrentSession()
    }
    return $selected
}

function Get-MediaTimelinePosition($timeline, [bool]$isPlaying, [DateTimeOffset]$nowUtc) {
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
    return @{ position = $posSec; duration = $endSec }
}
try {
    $null = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager, Windows.Media.Control, ContentType = WindowsRuntime]
    $null = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties, Windows.Media.Control, ContentType = WindowsRuntime]
    if ($null -ne $asTaskGeneric) {
        $mgrTask = Start-AsyncOp ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]::RequestAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager])
        if ($mgrTask.Wait(1500)) { $mediaManager = $mgrTask.Result }
    }
} catch {}

function Get-DataUriFastSig([string]$dataUri) {
    if ([string]::IsNullOrEmpty($dataUri) -or -not $dataUri.StartsWith('data:image/')) { return '' }
    $len = $dataUri.Length
    $commaIdx = $dataUri.IndexOf(',')
    $payloadStart = if ($commaIdx -ge 0) { $commaIdx + 1 } else { 0 }
    $payloadLen = $len - $payloadStart
    if ($payloadLen -le 0) { return '' }
    $headLen = [Math]::Min(32, $payloadLen)
    $head = $dataUri.Substring($payloadStart, $headLen)
    $midStart = $payloadStart + [Math]::Max(0, [int][Math]::Floor($payloadLen / 2) - 16)
    $midLen = [Math]::Min(32, $len - $midStart)
    $mid = $dataUri.Substring($midStart, $midLen)
    $tailStart = [Math]::Max($payloadStart, $len - 32)
    $tail = $dataUri.Substring($tailStart, $len - $tailStart)
    return "${payloadLen}:${head}:${mid}:${tail}"
}

function Read-MediaThumbnailDataUri($props) {
    $sourceStream = $null
    $memoryStream = $null
    $randomAccessStream = $null
    try {
        if ($null -eq $props -or $null -eq $props.Thumbnail -or $null -eq $asTaskGeneric -or $null -eq $asStreamMethod) {
            return ''
        }
        $thumbTask = Start-AsyncOp ($props.Thumbnail.OpenReadAsync()) ([Windows.Storage.Streams.IRandomAccessStreamWithContentType, Windows.Storage.Streams, ContentType = WindowsRuntime])
        if (-not $thumbTask.Wait(350)) { return '' }
        $randomAccessStream = $thumbTask.Result
        if ($null -eq $randomAccessStream) { return '' }

        $sourceStream = $asStreamMethod.Invoke($null, @($randomAccessStream))
        $memoryStream = New-Object System.IO.MemoryStream
        $sourceStream.CopyTo($memoryStream)
        $bytes = $memoryStream.ToArray()
        if ($bytes.Length -le 0 -or $bytes.Length -gt 2097152) { return '' }

        $mime = if ($randomAccessStream.ContentType) { [string]$randomAccessStream.ContentType } else { 'image/jpeg' }
        if ($bytes.Length -ge 8 -and $bytes[0] -eq 0x89 -and $bytes[1] -eq 0x50 -and $bytes[2] -eq 0x4E -and $bytes[3] -eq 0x47) {
            $mime = 'image/png'
        } elseif ($bytes.Length -ge 3 -and $bytes[0] -eq 0xFF -and $bytes[1] -eq 0xD8 -and $bytes[2] -eq 0xFF) {
            $mime = 'image/jpeg'
        } elseif ($bytes.Length -ge 12 -and $bytes[0] -eq 0x52 -and $bytes[1] -eq 0x49 -and $bytes[2] -eq 0x46 -and $bytes[3] -eq 0x46 -and $bytes[8] -eq 0x57 -and $bytes[9] -eq 0x45 -and $bytes[10] -eq 0x42 -and $bytes[11] -eq 0x50) {
            $mime = 'image/webp'
        }
        return "data:$mime;base64,$([Convert]::ToBase64String($bytes))"
    } catch {
        return ''
    } finally {
        if ($null -ne $sourceStream) { try { $sourceStream.Dispose() } catch {} }
        if ($null -ne $memoryStream) { try { $memoryStream.Dispose() } catch {} }
        if ($null -ne $randomAccessStream) { try { $randomAccessStream.Dispose() } catch {} }
    }
}

function Invoke-FastMediaCommand([int]$seq, [string]$action, [double]$positionSec, [string]$lastSourceApp, [bool]$forceThumb = $false) {
    $act = if ($action) { $action.Trim().ToLowerInvariant() } else { '' }
    try {
        if ($null -eq $mediaManager -and $null -ne $asTaskGeneric) {
            $mgrTask = Start-AsyncOp ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]::RequestAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager])
            if ($mgrTask.Wait(1200)) { $script:mediaManager = $mgrTask.Result }
        }
        if ($null -eq $mediaManager) {
            Write-Output ((@{ event = 'media-state'; seq = $seq; action = $act; ok = $false; hasSession = $false }) | ConvertTo-Json -Compress)
            return
        }

        $sessions = $mediaManager.GetSessions()
        $preferredSource = if (-not [string]::IsNullOrWhiteSpace($lastSourceApp)) { $lastSourceApp } else { $script:lastMediaSourceApp }
        $session = Select-PreferredMediaSession $sessions $mediaManager $preferredSource
        if ($null -eq $session) {
            Write-Output ((@{ event = 'media-state'; seq = $seq; action = $act; ok = $true; hasSession = $false }) | ConvertTo-Json -Compress)
            return
        }

        $prevStatus = $null
        try { $prevStatus = $session.GetPlaybackInfo().PlaybackStatus } catch {}
        $beforeTitle = $script:lastMediaTitle
        $beforeArtist = $script:lastMediaArtist
        $beforePos = 0.0
        if ($act -in @('next', 'prev')) {
            try {
                $bt = Start-AsyncOp ($session.TryGetMediaPropertiesAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties])
                if ($bt.Wait(150) -and $null -ne $bt.Result) {
                    $beforeTitle = [string]$bt.Result.Title
                    $beforeArtist = [string]$bt.Result.Artist
                }
            } catch {}
            try {
                $btl = $session.GetTimelineProperties()
                $bPlaying = ($prevStatus -eq [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionPlaybackStatus]::Playing)
                $bInfo = Get-MediaTimelinePosition $btl $bPlaying ([DateTimeOffset]::UtcNow)
                $beforePos = $bInfo.position
            } catch {}
        }

        $props = $null
        $bestPlayingProps = $null
        $loopThumb = ''
        $suppressedSigs = New-Object System.Collections.Generic.List[string]
        $prevWasPlaying = ($prevStatus -eq [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionPlaybackStatus]::Playing)
        if ($act -eq 'playpause') {
            $okCmd = $false
            try {
                $t = Start-AsyncOp ($session.TryTogglePlayPauseAsync()) ([bool])
                if ($t.Wait(600)) { $okCmd = [bool]$t.Result }
            } catch {}
            if (-not $okCmd) {
                try { [WinMediaKeyHelper]::SendPlayPause() } catch {}
            }
            for ($i = 0; $i -lt 4; $i++) {
                Start-Sleep -Milliseconds 15
                try {
                    if ($session.GetPlaybackInfo().PlaybackStatus -ne $prevStatus) { break }
                } catch { break }
            }
        } elseif ($act -eq 'next' -or $act -eq 'prev') {
            $okCmd = $false
            try {
                $op = if ($act -eq 'next') { $session.TrySkipNextAsync() } else { $session.TrySkipPreviousAsync() }
                $t = Start-AsyncOp $op ([bool])
                if ($t.Wait(600)) { $okCmd = [bool]$t.Result }
            } catch {}
            if (-not $okCmd) {
                try {
                    if ($act -eq 'next') { [WinMediaKeyHelper]::SendNext() } else { [WinMediaKeyHelper]::SendPrev() }
                } catch {}
            }
            Start-Sleep -Milliseconds 40
            for ($i = 0; $i -lt 9; $i++) {
                try {
                    $curSt = $session.GetPlaybackInfo().PlaybackStatus
                    $curProps = $null
                    $ptLoop = Start-AsyncOp ($session.TryGetMediaPropertiesAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties])
                    if ($ptLoop.Wait(200)) { $curProps = $ptLoop.Result }
                    if ($null -ne $curProps) { $props = $curProps }
                    $curTitleLoop = if ($null -ne $curProps) { [string]$curProps.Title } else { '' }
                    $curArtistLoop = if ($null -ne $curProps) { [string]$curProps.Artist } else { '' }
                    $titleChangedLoop = (
                        (-not [string]::IsNullOrWhiteSpace($curTitleLoop)) -and
                        ($curTitleLoop -ne $beforeTitle -or $curArtistLoop -ne $beforeArtist)
                    )
                    $curTlLoop = $session.GetTimelineProperties()
                    $curIsPlayingLoop = ($curSt -eq [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionPlaybackStatus]::Playing)
                    $curIsPausedLoop = ($curSt -eq [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionPlaybackStatus]::Paused)
                    $curPosLoop = (Get-MediaTimelinePosition $curTlLoop $curIsPlayingLoop ([DateTimeOffset]::UtcNow)).position
                    $restartedLoop = ($act -eq 'prev' -and $beforePos -gt 3.5 -and $curPosLoop -lt 2.5 -and $i -ge 2)

                    if ($prevWasPlaying -and $curIsPausedLoop -and $titleChangedLoop) {
                        # Background paused browser tab hijacked SMTC mid-skip: record its cover signature
                        # so main process blocks it if SMTC lags when the active tab resumes playing.
                        $pausedThumb = Read-MediaThumbnailDataUri $curProps
                        $pausedSig = Get-DataUriFastSig $pausedThumb
                        if (-not [string]::IsNullOrEmpty($pausedSig) -and -not $suppressedSigs.Contains($pausedSig)) {
                            $suppressedSigs.Add($pausedSig)
                        }
                    } elseif (
                        ($curIsPlayingLoop -and $titleChangedLoop) -or
                        (-not $prevWasPlaying -and $curSt -ne [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionPlaybackStatus]::Changing -and $titleChangedLoop)
                    ) {
                        $bestPlayingProps = $curProps
                        $candidateThumb = Read-MediaThumbnailDataUri $curProps
                        $candSig = Get-DataUriFastSig $candidateThumb
                        $isStaleCand = (
                            [string]::IsNullOrEmpty($candidateThumb) -or
                            (-not [string]::IsNullOrEmpty($script:lastThumbSig) -and $candSig -eq $script:lastThumbSig) -or
                            $suppressedSigs.Contains($candSig)
                        )
                        if (-not $isStaleCand) {
                            $loopThumb = $candidateThumb
                            break
                        }
                        if ($i -ge 7) {
                            break
                        }
                    } elseif ($curSt -ne [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionPlaybackStatus]::Changing -and $restartedLoop) {
                        break
                    }
                } catch { break }
                Start-Sleep -Milliseconds 45
            }
        } elseif ($act -eq 'seek' -and $positionSec -ge 0) {
            $ticks = [long]($positionSec * 10000000)
            try {
                $t = Start-AsyncOp ($session.TryChangePlaybackPositionAsync($ticks)) ([bool])
                [void]$t.Wait(600)
            } catch {}
            Start-Sleep -Milliseconds 25
        }

        $playbackInfo = $session.GetPlaybackInfo()
        if (
            $playbackInfo.PlaybackStatus -eq [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionPlaybackStatus]::Closed -or
            $playbackInfo.PlaybackStatus -eq [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionPlaybackStatus]::Stopped
        ) {
            $script:lastMediaSig = 'none'
            $script:lastMediaSourceApp = ''
            $script:lastMediaTitle = ''
            $script:lastMediaArtist = ''
            $script:lastThumbSig = ''
            $script:lastMediaPos = -1.0
            $script:lastMediaPosAt = [DateTimeOffset]::MinValue
            Write-Output ((@{ event = 'media-state'; seq = $seq; action = $act; ok = $true; hasSession = $false }) | ConvertTo-Json -Compress)
            return
        }

        if ($null -ne $bestPlayingProps) {
            $props = $bestPlayingProps
        } elseif ($null -eq $props) {
            try {
                $pt = Start-AsyncOp ($session.TryGetMediaPropertiesAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties])
                if ($pt.Wait(450)) { $props = $pt.Result }
            } catch {}
        }

        $timeline = $session.GetTimelineProperties()
        $nowUtc = [DateTimeOffset]::UtcNow
        $playbackStatusStr = [string]$playbackInfo.PlaybackStatus
        $isPlaying = ($playbackInfo.PlaybackStatus -eq [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionPlaybackStatus]::Playing)
        $titleStr = if ($null -ne $props) { [string]$props.Title } else { '' }
        $artistStr = if ($null -ne $props) { [string]$props.Artist } else { '' }
        $albumStr = if ($null -ne $props) { [string]$props.AlbumTitle } else { '' }
        $sourceAppStr = [string]$session.SourceAppUserModelId

        $didTrackChange = ($titleStr -ne $script:lastMediaTitle -or $artistStr -ne $script:lastMediaArtist)
        $script:lastMediaTitle = $titleStr
        $script:lastMediaArtist = $artistStr

        $thumbDataUri = $loopThumb
        if ([string]::IsNullOrEmpty($thumbDataUri) -and ($forceThumb -or $act -in @('next', 'prev') -or $didTrackChange -or [string]::IsNullOrEmpty($script:lastThumbSig))) {
            $candidate = Read-MediaThumbnailDataUri $props
            $candSig = Get-DataUriFastSig $candidate
            if (-not [string]::IsNullOrEmpty($candidate) -and -not $suppressedSigs.Contains($candSig)) {
                $thumbDataUri = $candidate
            }
        }
        if ($isPlaying -and -not [string]::IsNullOrEmpty($thumbDataUri)) {
            $emittedSig = Get-DataUriFastSig $thumbDataUri
            if (-not [string]::IsNullOrEmpty($emittedSig) -and $emittedSig -ne $script:lastThumbSig) {
                $script:lastThumbSig = $emittedSig
            }
        }

        $tlPos = Get-MediaTimelinePosition $timeline $isPlaying $nowUtc
        $posSec = $tlPos.position
        $endSec = $tlPos.duration
        if ($act -eq 'seek' -and $positionSec -ge 0 -and [math]::Abs($posSec - $positionSec) -gt 2.5) {
            # Some browsers commit SMTC timeline position asynchronously (~100ms); report target immediately
            $posSec = if ($endSec -gt 0) { [math]::Min($endSec, [math]::Round($positionSec, 3)) } else { [math]::Round($positionSec, 3) }
        }

        $script:lastMediaSig = "$sourceAppStr|$playbackStatusStr|$($timeline.EndTime.TotalSeconds)"
        $script:lastMediaSourceApp = $sourceAppStr
        $script:lastMediaPoll = [DateTimeOffset]::Now
        $script:lastMediaPos = $posSec
        $script:lastMediaPosAt = $nowUtc

        Write-Output ((@{
            event = 'media-state'
            seq = $seq
            action = $act
            ok = $true
            hasSession = $true
            title = $titleStr
            artist = $artistStr
            album = $albumStr
            isPlaying = [bool]$isPlaying
            playbackStatus = $playbackStatusStr
            position = $posSec
            duration = $endSec
            positionUpdatedAt = $nowUtc.ToUnixTimeMilliseconds()
            sourceApp = $sourceAppStr
            thumbnail = $thumbDataUri
            skipThumbnail = [string]::IsNullOrEmpty($thumbDataUri)
            suppressedThumbSigs = @($suppressedSigs)
        }) | ConvertTo-Json -Compress)
    } catch {
        $script:mediaManager = $null
        Write-Output ((@{ event = 'media-state'; seq = $seq; action = $act; ok = $false; hasSession = $false }) | ConvertTo-Json -Compress)
    }
}

function Get-NotificationAppLogoDataUri($AppInfo) {
    $memoryStream = $null
    $sourceStream = $null
    $randomAccessStream = $null
    try {
        if ($null -eq $AppInfo -or $null -eq $asTaskGeneric -or $null -eq $asStreamMethod) { return '' }
        $displayInfo = $AppInfo.DisplayInfo
        $getLogoMethod = $displayInfo.GetType().GetMethods() | Where-Object {
            $_.Name -eq 'GetLogo' -and $_.GetParameters().Count -eq 1
        } | Select-Object -First 1
        if ($null -eq $getLogoMethod) { return '' }
        $sizeType = $getLogoMethod.GetParameters()[0].ParameterType
        $size = [Activator]::CreateInstance($sizeType, [object[]]@([single]64, [single]64))
        $logoReference = $getLogoMethod.Invoke($displayInfo, @($size))
        if ($null -eq $logoReference) { return '' }

        $logoTask = Start-AsyncOp ($logoReference.OpenReadAsync()) ([Windows.Storage.Streams.IRandomAccessStreamWithContentType, Windows.Storage.Streams, ContentType = WindowsRuntime])
        if (-not $logoTask.Wait(1800)) { return '' }
        $randomAccessStream = $logoTask.Result
        if ($null -eq $randomAccessStream) { return '' }

        $sourceStream = $asStreamMethod.Invoke($null, @($randomAccessStream))
        $memoryStream = New-Object System.IO.MemoryStream
        $sourceStream.CopyTo($memoryStream)
        $bytes = $memoryStream.ToArray()
        if ($bytes.Length -le 0 -or $bytes.Length -gt 524288) { return '' }

        $contentType = [string]$randomAccessStream.ContentType
        $mime = 'image/png'
        if ($bytes.Length -ge 4 -and $bytes[0] -eq 0x89 -and $bytes[1] -eq 0x50 -and $bytes[2] -eq 0x4E -and $bytes[3] -eq 0x47) {
            $mime = 'image/png'
        } elseif ($bytes.Length -ge 3 -and $bytes[0] -eq 0xFF -and $bytes[1] -eq 0xD8 -and $bytes[2] -eq 0xFF) {
            $mime = 'image/jpeg'
        } elseif ($bytes.Length -ge 2 -and $bytes[0] -eq 0x42 -and $bytes[1] -eq 0x4D) {
            $mime = 'image/bmp'
        } elseif ($bytes.Length -ge 4 -and $bytes[0] -eq 0x47 -and $bytes[1] -eq 0x49 -and $bytes[2] -eq 0x46) {
            $mime = 'image/gif'
        } elseif ($contentType -match '^image/(png|jpeg|gif|webp|bmp|svg\+xml)$') {
            $mime = $contentType
        }
        return "data:$mime;base64,$([Convert]::ToBase64String($bytes))"
    } catch {
        return ''
    } finally {
        if ($null -ne $sourceStream) { try { $sourceStream.Dispose() } catch {} }
        if ($null -ne $memoryStream) { try { $memoryStream.Dispose() } catch {} }
        if ($null -ne $randomAccessStream) { try { $randomAccessStream.Dispose() } catch {} }
    }
}

$script:appProcessLogoCache = @{}
$script:appProcessLogoOrder = New-Object System.Collections.Generic.Queue[string]
function Get-NotificationProcessLogoDataUri($AppName, $AppId) {
    try {
        $cacheKey = "$AppId|$AppName".ToLowerInvariant().Trim()
        if (-not $cacheKey -or $cacheKey -eq '|') { return '' }
        if ($script:appProcessLogoCache.ContainsKey($cacheKey)) {
            return $script:appProcessLogoCache[$cacheKey]
        }

        $genericWords = @('windows','microsoft','notification','bildirim','sistem','system','app','apps','application','desktop','helper','service','update','updater','launcher','runner','host','client','agent','unknown')
        $candidates = New-Object System.Collections.Generic.List[string]
        $seen = New-Object System.Collections.Generic.HashSet[string] ([System.StringComparer]::OrdinalIgnoreCase)
        $addCand = {
            param([string]$v)
            $c = ($v + '').Trim()
            if ($c.Length -lt 2) { return }
            if ($genericWords -contains $c.ToLowerInvariant()) { return }
            if ($seen.Add($c)) { $candidates.Add($c) }
        }

        if ($AppName) {
            & $addCand $AppName
            & $addCand ($AppName -replace '\s+', '')
            foreach ($w in ($AppName -split '[\s._\-–—:|/\\()]+')) {
                if ($w.Length -ge 4) { & $addCand $w }
            }
        }
        if ($AppId) {
            $noExt = ($AppId -replace '\.exe$', '')
            $idClean = ($noExt -replace '^electron\.app\.', '')
            if ($idClean -and $idClean -notmatch '[!\\/]') { & $addCand $idClean }
            $parts = @($noExt -split '[!\\/.]' | Where-Object { $_ })
            if ($parts.Count -gt 0) { & $addCand $parts[-1] }
        }

        $scored = New-Object System.Collections.Generic.List[object]
        $procs = Get-Process -ErrorAction SilentlyContinue
        foreach ($proc in $procs) {
            if (-not $proc.Path) { continue }
            $pName = $proc.ProcessName.ToLowerInvariant()
            $wTitle = if ($proc.MainWindowTitle) { $proc.MainWindowTitle.ToLowerInvariant() } else { '' }
            $best = 0
            for ($i = 0; $i -lt $candidates.Count; $i++) {
                $low = $candidates[$i].ToLowerInvariant()
                $boost = [Math]::Max(0, 30 - $i * 5)
                if ($pName -eq $low) { $best = [Math]::Max($best, 520 + $boost) }
                elseif ($low.Length -ge 4 -and $pName.StartsWith($low)) { $best = [Math]::Max($best, 320 + $boost - [Math]::Min(80, $pName.Length - $low.Length)) }
                elseif ($low.Length -ge 4 -and $pName.Contains($low)) { $best = [Math]::Max($best, 220 + $boost - [Math]::Min(80, $pName.Length - $low.Length)) }
                elseif ($wTitle -and $low.Length -ge 4 -and $wTitle.Contains($low)) { $best = [Math]::Max($best, 120 + $boost) }
            }
            if ($best -gt 0) {
                if ($wTitle) { $best += 25 }
                $scored.Add([PSCustomObject]@{ Path = $proc.Path; Score = $best })
            }
        }

        $dataUri = ''
        Add-Type -AssemblyName System.Drawing -ErrorAction SilentlyContinue
        if (-not ([System.Management.Automation.PSTypeName]'BedoPsIconUtil').Type) {
            Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class BedoPsIconUtil {
    [DllImport("shell32.dll", CharSet = CharSet.Unicode)]
    private static extern uint ExtractIconEx(string lpszFile, int nIconIndex, IntPtr[] phiconLarge, IntPtr[] phiconSmall, uint nIcons);
    public static int GetIconCount(string path) {
        try { return (int)ExtractIconEx(path, -1, null, null, 0); } catch { return 0; }
    }
}
'@
        }
        foreach ($item in ($scored | Sort-Object Score -Descending | Select-Object -Unique Path)) {
            $exePath = $item.Path
            if (-not $exePath -or -not (Test-Path -LiteralPath $exePath)) { continue }
            if ([BedoPsIconUtil]::GetIconCount($exePath) -le 0) { continue }
            $ico = $null; $bmp = $null; $ms = $null
            try {
                $ico = [System.Drawing.Icon]::ExtractAssociatedIcon($exePath)
                if ($null -ne $ico) {
                    $bmp = $ico.ToBitmap()
                    $ms = New-Object System.IO.MemoryStream
                    $bmp.Save($ms, [System.Drawing.Imaging.ImageFormat]::Png)
                    $bytes = $ms.ToArray()
                    if ($bytes.Length -gt 0 -and $bytes.Length -le 524288) {
                        $dataUri = "data:image/png;base64,$([Convert]::ToBase64String($bytes))"
                        break
                    }
                }
            } finally {
                if ($null -ne $ms) { try { $ms.Dispose() } catch {} }
                if ($null -ne $bmp) { try { $bmp.Dispose() } catch {} }
                if ($null -ne $ico) { try { $ico.Dispose() } catch {} }
            }
        }
        if ($script:appProcessLogoCache.Count -ge 64 -and $script:appProcessLogoOrder.Count -gt 0) {
            $evictKey = $script:appProcessLogoOrder.Dequeue()
            $script:appProcessLogoCache.Remove($evictKey)
        }
        $script:appProcessLogoCache[$cacheKey] = $dataUri
        $script:appProcessLogoOrder.Enqueue($cacheKey)
        return $dataUri
    } catch {
        return ''
    }
}

try {
    Add-Type -ReferencedAssemblies System.Management -TypeDefinition @'
using System;
using System.Management;
using System.Threading;

public static class WinBrightnessHelper {
    private static ManagementEventWatcher watcher;
    private static int pendingBrightness = -1;
    private static bool watcherActive = false;

    public static bool IsEventWatcherActive {
        get { return watcherActive; }
    }

    public static void Reset() {
        watcherActive = false;
        Interlocked.Exchange(ref pendingBrightness, -1);
        if (watcher != null) {
            try { watcher.Stop(); } catch {}
            try { watcher.Dispose(); } catch {}
            watcher = null;
        }
    }

    public static int QueryCurrentBrightnessOnce() {
        try {
            using (var searcher = new ManagementObjectSearcher("root\\wmi", "SELECT CurrentBrightness FROM WmiMonitorBrightness")) {
                using (var results = searcher.Get()) {
                    foreach (ManagementObject obj in results) {
                        using (obj) {
                            object val = obj["CurrentBrightness"];
                            if (val != null) return Convert.ToInt32(val);
                        }
                    }
                }
            }
        } catch {}
        return -1;
    }

    public static bool SetBrightness(int percent) {
        int clamped = Math.Max(0, Math.Min(100, percent));
        try {
            using (var searcher = new ManagementObjectSearcher("root\\wmi", "SELECT * FROM WmiMonitorBrightnessMethods")) {
                using (var results = searcher.Get()) {
                    bool anySet = false;
                    foreach (ManagementObject obj in results) {
                        using (obj) {
                            obj.InvokeMethod("WmiSetBrightness", new object[] { (uint)1, (byte)clamped });
                            anySet = true;
                        }
                    }
                    return anySet;
                }
            }
        } catch {}
        return false;
    }

    public static bool StartEventWatcher() {
        if (watcherActive && watcher != null) return true;
        Reset();
        try {
            var scope = new ManagementScope("root\\wmi");
            var query = new WqlEventQuery("SELECT * FROM WmiMonitorBrightnessEvent");
            watcher = new ManagementEventWatcher(scope, query);
            watcher.EventArrived += (sender, args) => {
                try {
                    object raw = args.NewEvent["Brightness"];
                    if (raw != null) {
                        int val = Convert.ToInt32(raw);
                        if (val >= 0 && val <= 100) {
                            Interlocked.Exchange(ref pendingBrightness, val);
                        }
                    }
                } catch {}
            };
            watcher.Start();
            watcherActive = true;
            return true;
        } catch {
            Reset();
            return false;
        }
    }

    public static int ConsumeBrightnessEvent() {
        return Interlocked.Exchange(ref pendingBrightness, -1);
    }
}
'@ -ErrorAction Stop
} catch {}

$lastVol = -1
$lastMuted = $false
$lastMicInit = $false
$lastMicMuted = $false
$lastAppName = ''
$lastAppCategory = ''
$lastBrightness = -1
$seenNotifIds = @{}
$watcherStartedAt = [DateTimeOffset]::Now
$notificationsInitialized = $false
$lastVolumePoll = [DateTimeOffset]::MinValue
$lastMicPoll = [DateTimeOffset]::MinValue
$lastGameModePoll = [DateTimeOffset]::MinValue
$lastParentCheck = [DateTimeOffset]::MinValue
$lastNotifPoll = [DateTimeOffset]::MinValue
$lastListenerCheck = [DateTimeOffset]::MinValue
$lastListenerSignal = [DateTimeOffset]::MinValue
$listenerReady = $null
$gameModeActive = $false
$hasActiveMediaSessions = $false
$notificationTask = $null
$notificationListType = [System.Collections.Generic.IReadOnlyList[Windows.UI.Notifications.UserNotification]]

try {
    if ($OverlayHwnd -ne 0) {
        [void][WinWindowHelper]::EnforceFramelessOverlay($OverlayHwnd, $true)
    }
} catch {}

try {
    $initBri = [WinBrightnessHelper]::QueryCurrentBrightnessOnce()
    if ($initBri -ge 0) {
        $lastBrightness = $initBri
        [void][WinBrightnessHelper]::StartEventWatcher()
    }
} catch {}

$stdinStream = $null
$stdinBuf = New-Object byte[] 256
$stdinAcc = ''
$stdinReadTask = $null
try {
    $stdinStream = [Console]::OpenStandardInput()
    if ($null -ne $stdinStream) {
        $stdinReadTask = $stdinStream.ReadAsync($stdinBuf, 0, $stdinBuf.Length)
    }
} catch {}

while ($true) {
    try {
        if ($null -ne $stdinReadTask -and $stdinReadTask.IsCompleted) {
            $bytesRead = 0
            try { $bytesRead = $stdinReadTask.Result } catch { $bytesRead = 0 }
            if ($bytesRead -gt 0) {
                $stdinAcc += [System.Text.Encoding]::UTF8.GetString($stdinBuf, 0, $bytesRead)
                while ($stdinAcc.Contains("`n")) {
                    $nlIdx = $stdinAcc.IndexOf("`n")
                    $trimmedCmd = $stdinAcc.Substring(0, $nlIdx).Trim()
                    $stdinAcc = $stdinAcc.Substring($nlIdx + 1)
                    if ($trimmedCmd -match '^set-volume:(\d+)$') {
                        $targetVol = [int]$Matches[1]
                        if ([WinAudioHelper]::SetVolume($targetVol)) {
                            $m = $false
                            $v = [WinAudioHelper]::GetVolume([ref]$m)
                            $lastVol = if ($v -ge 0) { $v } else { [Math]::Max(0, [Math]::Min(100, $targetVol)) }
                            $lastMuted = if ($v -ge 0) { $m } else { ($lastVol -le 0) }
                        }
                    } elseif ($trimmedCmd -match '^set-brightness:(\d+)$') {
                        $targetBri = [Math]::Max(0, [Math]::Min(100, [int]$Matches[1]))
                        if ([WinBrightnessHelper]::SetBrightness($targetBri)) {
                            $lastBrightness = $targetBri
                            [void][WinBrightnessHelper]::ConsumeBrightnessEvent()
                        }
                    } elseif ($trimmedCmd -match '^set-mute:(true|false)$') {
                        $targetMute = ($Matches[1] -eq 'true')
                        if ([WinAudioHelper]::SetMuted($targetMute)) {
                            $m = $false
                            $v = [WinAudioHelper]::GetVolume([ref]$m)
                            if ($v -ge 0) { $lastVol = $v; $lastMuted = $m }
                            else { $lastMuted = $targetMute }
                        }
                    } elseif ($trimmedCmd -eq 'query-audio') {
                        $m = $false
                        $v = [WinAudioHelper]::GetVolume([ref]$m)
                        if ($v -ge 0) {
                            $lastVol = $v
                            $lastMuted = $m
                            Write-Output ((@{ event = 'init-audio'; volume = $v; muted = [bool]$m }) | ConvertTo-Json -Compress)
                        }
                    } elseif ($trimmedCmd -eq 'toggle-mute') {
                        if ([WinAudioHelper]::ToggleMute()) {
                            $m = $false
                            $v = [WinAudioHelper]::GetVolume([ref]$m)
                            if ($v -ge 0) { $lastVol = $v; $lastMuted = $m }
                        }
                    } elseif ($trimmedCmd -match '^set-mic-mute:(true|false)$') {
                        $targetMicMute = ($Matches[1] -eq 'true')
                        if ([WinAudioHelper]::SetMicMuted($targetMicMute)) {
                            $lastMicMuted = $targetMicMute
                            $lastMicInit = $true
                            Write-Output ((@{ event = 'mic-mute'; muted = [bool]$targetMicMute }) | ConvertTo-Json -Compress)
                        }
                    } elseif ($trimmedCmd -match '^media-cmd:(\d+):([a-zA-Z]+):([^:]*):(.*)$') {
                        $cmdSeq = [int]$Matches[1]
                        $cmdAction = $Matches[2]
                        $cmdPos = -1.0
                        if (-not [string]::IsNullOrWhiteSpace($Matches[3])) {
                            [void][double]::TryParse($Matches[3], [System.Globalization.NumberStyles]::Float, [System.Globalization.CultureInfo]::InvariantCulture, [ref]$cmdPos)
                        }
                        $cmdSource = $Matches[4]
                        Invoke-FastMediaCommand $cmdSeq $cmdAction $cmdPos $cmdSource $false
                    } elseif ($trimmedCmd -match '^media-status:(\d+):(0|1):(.*)$') {
                        $stSeq = [int]$Matches[1]
                        $stForce = ($Matches[2] -eq '1')
                        $stSource = $Matches[3]
                        Invoke-FastMediaCommand $stSeq 'status' -1.0 $stSource $stForce
                    } elseif ($trimmedCmd -match '^overlay-hwnd:(-?\d+)$') {
                        $OverlayHwnd = [long]$Matches[1]
                        [void][WinWindowHelper]::EnforceFramelessOverlay($OverlayHwnd, $true)
                    } elseif ($trimmedCmd -eq 'enforce-frameless') {
                        if ($OverlayHwnd -ne 0) {
                            [void][WinWindowHelper]::EnforceFramelessOverlay($OverlayHwnd, $true)
                        }
                    } elseif ($trimmedCmd -eq 'refresh-watchers') {
                        $mediaManager = $null
                        $lastMediaSig = ''
                        $lastListenerCheck = [DateTimeOffset]::MinValue
                        $lastListenerSignal = [DateTimeOffset]::MinValue
                        [WinAudioHelper]::InvalidateAudioEndpoint()
                        [WinBrightnessHelper]::Reset()
                        if ($OverlayHwnd -ne 0) {
                            [void][WinWindowHelper]::EnforceFramelessOverlay($OverlayHwnd, $true)
                        }
                        $lastVolumePoll = [DateTimeOffset]::MinValue
                        $lastMicPoll = [DateTimeOffset]::MinValue
                        $lastVol = -1
                        $lastMicInit = $false
                        try {
                            $refreshedBri = [WinBrightnessHelper]::QueryCurrentBrightnessOnce()
                            if ($refreshedBri -ge 0) {
                                $lastBrightness = $refreshedBri
                                [void][WinBrightnessHelper]::StartEventWatcher()
                            }
                        } catch {}
                    }
                }
                try { $stdinReadTask = $stdinStream.ReadAsync($stdinBuf, 0, $stdinBuf.Length) } catch { $stdinReadTask = $null }
            } else {
                $stdinReadTask = $null
            }
        }
    } catch {}
    $now = [DateTimeOffset]::Now
    # Zero-allocation Win32 SYNCHRONIZE wait on parent Electron handle
    if ($ElectronPid -gt 0 -and ($now - $lastParentCheck).TotalMilliseconds -ge 2500) {
        $lastParentCheck = $now
        if (-not [WinWindowHelper]::IsParentProcessAlive($ElectronPid)) {
            break
        }
    }

    try {

        # Check the foreground window at a low rate and report only state transitions.
        if (($now - $lastGameModePoll).TotalMilliseconds -ge 500) {
            $lastGameModePoll = $now
            if ($OverlayHwnd -ne 0) {
                [void][WinWindowHelper]::EnforceFramelessOverlay($OverlayHwnd, $false)
            }
            $isFullscreen = [WinWindowHelper]::IsFullscreenGame($ElectronPid)
            if ($isFullscreen -ne $gameModeActive) {
                $gameModeActive = $isFullscreen
                Write-Output ((@{ event = 'game-mode'; active = [bool]$gameModeActive }) | ConvertTo-Json -Compress)
            }
            $fgApp = ''
            $fgCat = 'desktop'
            [WinWindowHelper]::GetForegroundAppContext($ElectronPid, [ref]$fgApp, [ref]$fgCat)
            if ($fgApp -ne $lastAppName -or $fgCat -ne $lastAppCategory) {
                $lastAppName = $fgApp
                $lastAppCategory = $fgCat
                Write-Output ((@{ event = 'app-context'; app = $fgApp; category = $fgCat }) | ConvertTo-Json -Compress)
            }
        }

        # Fast in-process SMTC media session/playback detector (adaptive: 300ms when active session, 1000ms when idle)
        $mediaPollMs = if ($hasActiveMediaSessions) { 300 } else { 1000 }
        if (-not $gameModeActive -and $null -ne $mediaManager -and ($now - $lastMediaPoll).TotalMilliseconds -ge $mediaPollMs) {
            $lastMediaPoll = $now
            try {
                $curSess = $null
                $allSessions = $mediaManager.GetSessions()
                $hasActiveMediaSessions = [bool]($allSessions -and $allSessions.Count -gt 0)
                $curSess = Select-PreferredMediaSession $allSessions $mediaManager $lastMediaSourceApp
                $sig = 'none'
                $tl = $null
                $st = ''
                if ($null -ne $curSess) {
                    $hasActiveMediaSessions = $true
                    $pb = $curSess.GetPlaybackInfo()
                    $st = [string]$pb.PlaybackStatus
                    if ($st -ne 'Closed' -and $st -ne 'Stopped') {
                        $tl = $curSess.GetTimelineProperties()
                        $sig = "$($curSess.SourceAppUserModelId)|$st|$($tl.EndTime.TotalSeconds)"
                    }
                }
                if ($sig -ne $lastMediaSig) {
                    if ($lastMediaSig -ne '') {
                        Write-Output ((@{ event = 'media-changed' }) | ConvertTo-Json -Compress)
                    }
                    $lastMediaSig = $sig
                    if ($sig -eq 'none' -or $null -eq $tl) {
                        $lastMediaSourceApp = ''
                        $lastMediaTitle = ''
                        $lastMediaArtist = ''
                        $lastThumbSig = ''
                        $lastMediaPos = -1.0
                        $lastMediaPosAt = [DateTimeOffset]::MinValue
                    } else {
                        $lastMediaSourceApp = [string]$curSess.SourceAppUserModelId
                        $nowUtc = [DateTimeOffset]::UtcNow
                        $tlPos = Get-MediaTimelinePosition $tl ($st -eq 'Playing') $nowUtc
                        $lastMediaPos = $tlPos.position
                        $lastMediaPosAt = $nowUtc
                    }
                } elseif ($sig -ne 'none' -and $null -ne $tl) {
                    $nowUtc = [DateTimeOffset]::UtcNow
                    $isNowPlaying = ($st -eq 'Playing')
                    $tlPos = Get-MediaTimelinePosition $tl $isNowPlaying $nowUtc
                    $curPos = $tlPos.position
                    $endSec = $tlPos.duration
                    if ($lastMediaPos -ge 0 -and $lastMediaPosAt -ne [DateTimeOffset]::MinValue) {
                        $expectedPos = if ($isNowPlaying) { $lastMediaPos + ($nowUtc - $lastMediaPosAt).TotalSeconds } else { $lastMediaPos }
                        if ($curPos -lt 2.5 -and $expectedPos -gt 4.0) {
                            Write-Output ((@{ event = 'media-changed' }) | ConvertTo-Json -Compress)
                            $lastMediaPos = $curPos
                            $lastMediaPosAt = $nowUtc
                        } elseif ([math]::Abs($curPos - $expectedPos) -ge 0.35) {
                            Write-Output ((@{
                                event = 'media-timeline'
                                position = $curPos
                                duration = $endSec
                                positionUpdatedAt = $nowUtc.ToUnixTimeMilliseconds()
                                sourceApp = [string]$curSess.SourceAppUserModelId
                                isPlaying = [bool]$isNowPlaying
                            }) | ConvertTo-Json -Compress)
                            $lastMediaPos = $curPos
                            $lastMediaPosAt = $nowUtc
                        }
                    } else {
                        $lastMediaPos = $curPos
                        $lastMediaPosAt = $nowUtc
                    }
                }
            } catch {}
        }

        # Reuse cached render & capture CoreAudio endpoints (zero audiodg RPC churn).
        $audioInterval = if ($lastVol -lt 0) { 1500 } else { 100 }
        if (($now - $lastVolumePoll).TotalMilliseconds -ge $audioInterval) {
            $lastVolumePoll = $now
            $muted = $false
            $vol = [WinAudioHelper]::GetVolume([ref]$muted)
            if ($vol -ge 0) {
                if ($lastVol -lt 0) {
                    $lastVol = $vol
                    $lastMuted = $muted
                    $initObj = @{ event = 'init-audio'; volume = $vol; muted = [bool]$muted }
                    Write-Output ($initObj | ConvertTo-Json -Compress)
                } elseif ($vol -ne $lastVol -or $muted -ne $lastMuted) {
                    $lastVol = $vol
                    $lastMuted = $muted
                    $evObj = @{ event = 'volume'; value = $vol; muted = [bool]$muted }
                    Write-Output ($evObj | ConvertTo-Json -Compress)
                }
            } elseif ($lastVol -ge 0) {
                $lastVol = -1
                Write-Output '{"event":"audio-unavailable"}'
            }
        }

        $micInterval = if ($lastMicInit) { 200 } else { 1500 }
        if (($now - $lastMicPoll).TotalMilliseconds -ge $micInterval) {
            $lastMicPoll = $now
            $micMuted = $false
            if ([WinAudioHelper]::GetMicMuted([ref]$micMuted) -ge 0) {
                if (-not $lastMicInit -or $micMuted -ne $lastMicMuted) {
                    $lastMicInit = $true
                    $lastMicMuted = $micMuted
                    Write-Output ((@{ event = 'mic-mute'; muted = [bool]$micMuted }) | ConvertTo-Json -Compress)
                }
            } else { $lastMicInit = $false }
        }

        # Pure event-driven brightness via WmiMonitorBrightnessEvent (zero 100ms WMI polling, zero Receive-Job churn)
        $eventBri = [WinBrightnessHelper]::ConsumeBrightnessEvent()
        if ($eventBri -ge 0 -and $eventBri -ne $lastBrightness) {
            if ($lastBrightness -ge 0) {
                $bEv = @{ event = 'brightness'; value = $eventBri }
                Write-Output ($bEv | ConvertTo-Json -Compress)
            }
            $lastBrightness = $eventBri
        }

        # Keep the toast query asynchronous and throttled so its wait cannot delay HUD events or churn WinRT allocations.
        $notifPollMs = if ($gameModeActive) { 600 } else { 380 }
        if ($now -lt $lastListenerCheck -or ($now - $lastListenerCheck).TotalSeconds -ge 5) {
            $lastListenerCheck = $now
            try {
                $listener = [Windows.UI.Notifications.Management.UserNotificationListener]::Current
                $notifSupported = $listener.GetAccessStatus().ToString() -eq 'Allowed'
            } catch { $notifSupported = $false }
            if (-not $notifSupported) {
                $notificationTask = $null
                $notificationsInitialized = $false
                if ($listenerReady -ne $false) {
                    Write-Output '{"event":"notification-access","ready":false}'
                    $listenerReady = $false
                }
            }
        }
        if ($notifSupported -and $null -ne $listener) {
            $notifs = $null
            if ($null -eq $notificationTask) {
                if (($now - $lastNotifPoll).TotalMilliseconds -ge $notifPollMs) {
                    $lastNotifPoll = $now
                    $notificationTask = Start-AsyncOp ($listener.GetNotificationsAsync([Windows.UI.Notifications.NotificationKinds]::Toast)) $notificationListType
                }
            } elseif ($notificationTask.IsCompleted) {
                try { $notifs = $notificationTask.Result } catch {}
                try { $notificationTask.Dispose() } catch {}
                $notificationTask = $null
                $ready = $null -ne $notifs
                if ($listenerReady -ne $ready -or ($ready -and ($now - $lastListenerSignal).TotalSeconds -ge 10)) {
                    $listenerReady = $ready
                    $lastListenerSignal = $now
                    Write-Output ((@{ event = 'notification-access'; ready = $ready }) | ConvertTo-Json -Compress)
                }
            } elseif (($now - $lastNotifPoll).TotalSeconds -gt 8) {
                $notificationTask = $null
                $listenerReady = $false
                Write-Output '{"event":"notification-access","ready":false}'
            }
            if ($null -ne $notifs) {
                $nowMs = $now.ToUnixTimeMilliseconds()
                if ($seenNotifIds.Count -gt 1500) {
                    $nextSeen = @{}
                    foreach ($item in $notifs) {
                        $nextSeen[[string]$item.Id] = $nowMs
                    }
                    $keptOld = New-Object System.Collections.Generic.List[object]
                    foreach ($k in $seenNotifIds.Keys) {
                        if ($nextSeen.ContainsKey($k)) { continue }
                        $ts = [long]$seenNotifIds[$k]
                        if (($nowMs - $ts) -lt 86400000) {
                            $keptOld.Add([pscustomobject]@{ Id = [string]$k; Ts = $ts })
                        }
                    }
                    if ($keptOld.Count -gt 1000) {
                        $keptOld = @($keptOld | Sort-Object -Property Ts -Descending | Select-Object -First 1000)
                    }
                    foreach ($entry in $keptOld) {
                        $nextSeen[$entry.Id] = $entry.Ts
                    }
                    $seenNotifIds = $nextSeen
                }
                foreach ($n in $notifs) {
                    $nid = [string]$n.Id
                    if (-not $seenNotifIds.ContainsKey($nid)) {
                        $seenNotifIds[$nid] = $nowMs

                        # The first snapshot and startup window are baselines; stale
                        # Action Center toasts must never replay as fresh alerts.
                        $hasCreationTime = $false
                        $createdAtMs = [long]0
                        $ageSec = 0.0
                        $isNewSinceWatcherStart = $false
                        try {
                            $ct = $n.CreationTime
                            $createdAtMs = $ct.ToUnixTimeMilliseconds()
                            $ageSec = ($now - $ct).TotalSeconds
                            $isNewSinceWatcherStart = $ct -ge $watcherStartedAt.AddSeconds(-2)
                            $hasCreationTime = $true
                        } catch {}
                        $isFresh = (-not $hasCreationTime) -or ($ageSec -le 90)
                        $withinStartupWindow = ($now - $watcherStartedAt).TotalSeconds -lt 15
                        $allowEmit = if ((-not $notificationsInitialized) -or ($withinStartupWindow -and $hasCreationTime)) {
                            $isNewSinceWatcherStart -and $isFresh
                        } else {
                            $isFresh
                        }
                        if ($allowEmit) {
                            $appName = 'Windows'
                            $appId = ''
                            try { $appName = [string]$n.AppInfo.DisplayInfo.DisplayName } catch {}
                            try { $appId = [string]$n.AppInfo.AppUserModelId } catch {}
                            $appLogo = Get-NotificationAppLogoDataUri $n.AppInfo

                            $titleTxt = ''
                            $bodyTxt = ''
                            try {
                                $binding = $n.Notification.Visual.GetBinding('ToastGeneric')
                                if ($null -ne $binding) {
                                    $els = @($binding.GetTextElements())
                                    if ($els.Length -ge 1) { $titleTxt = [string]$els[0].Text }
                                    if ($els.Length -ge 2) {
                                        $bodyTxt = ($els | Select-Object -Skip 1 | ForEach-Object { [string]$_.Text }) -join "`n"
                                    }
                                    if (-not $appLogo) {
                                        try {
                                            $imgs = @($binding.GetImageElements())
                                            foreach ($imgEl in $imgs) {
                                                $imgSrc = [string]$imgEl.Src
                                                if ($imgSrc -and $imgSrc -match '^(?:file:///|[A-Za-z]:[/\\])') {
                                                    $localImgPath = $imgSrc -replace '^file:///', ''
                                                    $localImgPath = [System.Uri]::UnescapeDataString($localImgPath).Replace('/', '\')
                                                    if (Test-Path -LiteralPath $localImgPath) {
                                                        $imgBytes = [System.IO.File]::ReadAllBytes($localImgPath)
                                                        if ($imgBytes.Length -gt 0 -and $imgBytes.Length -le 524288) {
                                                            $imgExt = [System.IO.Path]::GetExtension($localImgPath).ToLowerInvariant()
                                                            $imgMime = if ($imgExt -eq '.jpg' -or $imgExt -eq '.jpeg') { 'image/jpeg' } elseif ($imgExt -eq '.webp') { 'image/webp' } else { 'image/png' }
                                                            $appLogo = "data:$imgMime;base64,$([Convert]::ToBase64String($imgBytes))"
                                                            break
                                                        }
                                                    }
                                                }
                                            }
                                        } catch {}
                                    }
                                }
                            } catch {}

                            if (-not $appLogo) {
                                $appLogo = Get-NotificationProcessLogoDataUri $appName $appId
                            }

                            if ($titleTxt -or $bodyTxt) {
                                $nEv = @{
                                    event = 'notification'
                                    id = $nid
                                    app = $appName
                                    appId = $appId
                                    logo = $appLogo
                                    title = if ($titleTxt) { $titleTxt } else { $appName }
                                    body = $bodyTxt
                                    createdAt = $createdAtMs
                                }
                                Write-Output ($nEv | ConvertTo-Json -Compress)
                            }
                        }
                    }
                }
                $notificationsInitialized = $true
            }
        }
    } catch {}

    if ($ghelperBridgeLoaded) {
        try { Invoke-GHelperNotificationMessagePump } catch {}
    }
    $sleepMs = if ($gameModeActive) { 150 } else { 110 }
    if ($null -ne $stdinReadTask) {
        try { [void]$stdinReadTask.Wait($sleepMs) } catch { Start-Sleep -Milliseconds $sleepMs }
    } else {
        Start-Sleep -Milliseconds $sleepMs
    }
}
