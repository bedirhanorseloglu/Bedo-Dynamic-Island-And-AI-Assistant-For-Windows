using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Imaging;
using System.Globalization;
using System.IO;
using System.Management;
using System.Runtime.InteropServices;
using Microsoft.Win32;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Windows.Automation;
using System.Windows.Forms;
using Windows.ApplicationModel;
using Windows.Foundation;
using Windows.Media.Control;
using Windows.Storage.Streams;
using Windows.UI.Notifications;
using Windows.UI.Notifications.Management;

internal static class WinRtAsync {
    public static bool TryWait<T>(IAsyncOperation<T> op, int timeoutMs, out T result) {
        result = default(T);
        if (op == null) return false;
        if (op.Status == AsyncStatus.Completed) {
            result = op.GetResults();
            return true;
        }
        using (var done = new ManualResetEventSlim(false)) {
            op.Completed = (asyncOp, status) => {
                try { done.Set(); } catch { }
            };
            if (op.Status != AsyncStatus.Started) {
                if (op.Status == AsyncStatus.Completed) {
                    result = op.GetResults();
                    return true;
                }
                return false;
            }
            if (!done.Wait(timeoutMs)) {
                try { op.Cancel(); } catch { }
                return false;
            }
            if (op.Status == AsyncStatus.Completed) {
                result = op.GetResults();
                return true;
            }
            return false;
        }
    }

    public static byte[] ReadAllBytes(IRandomAccessStreamWithContentType stream, int maxBytes) {
        if (stream == null) return null;
        ulong rawSize = stream.Size;
        if (rawSize == 0 || rawSize > (ulong)maxBytes) return null;
        uint size = (uint)rawSize;
        IInputStream input = stream.GetInputStreamAt(0);
        var reader = new DataReader(input);
        try {
            uint loaded;
            if (!TryWait(reader.LoadAsync(size), 1800, out loaded) || loaded == 0) {
                return null;
            }
            byte[] bytes = new byte[loaded];
            reader.ReadBytes(bytes);
            return bytes;
        } finally {
            try { reader.DetachStream(); } catch { }
            try { reader.Dispose(); } catch { }
            try { input.Dispose(); } catch { }
        }
    }
}

[Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
internal interface IAudioEndpointVolume {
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
internal interface IMMDevice {
    int Activate(ref Guid id, int clsCtx, int activationParams, out IAudioEndpointVolume aev);
    int OpenPropertyStore(int stgmAccess, out IntPtr ppProperties);
    int GetId([MarshalAs(UnmanagedType.LPWStr)] out string ppstrId);
}

[Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
internal interface IMMDeviceEnumerator {
    int EnumAudioEndpoints(int dataFlow, int dwStateMask, out IntPtr ppDevices);
    int GetDefaultAudioEndpoint(int dataFlow, int role, out IMMDevice endpoint);
}

[ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")]
internal class MMDeviceEnumeratorComObject { }

internal static class WinAudioHelper {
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
            try { Marshal.ReleaseComObject(sharedEnumerator); } catch { }
            sharedEnumerator = null;
        }
    }

    public static void InvalidateRenderEndpoint() {
        if (renderEndpoint != null) {
            try { Marshal.ReleaseComObject(renderEndpoint); } catch { }
            renderEndpoint = null;
        }
        cachedRenderDeviceId = null;
        lastRenderDeviceCheckTicks = 0;
    }

    public static void InvalidateCaptureEndpoint() {
        if (captureEndpoint != null) {
            try { Marshal.ReleaseComObject(captureEndpoint); } catch { }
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
            if (dev == null) enumerator.GetDefaultAudioEndpoint(0, 0, out dev);
            if (dev == null) {
                InvalidateRenderEndpoint();
                return false;
            }
            string devId = null;
            try { dev.GetId(out devId); } catch { }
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
            if (dev != null) try { Marshal.ReleaseComObject(dev); } catch { }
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
            if (dev == null) enumerator.GetDefaultAudioEndpoint(1, 0, out dev);
            if (dev == null) enumerator.GetDefaultAudioEndpoint(1, 2, out dev);
            if (dev == null) {
                InvalidateCaptureEndpoint();
                return false;
            }
            string devId = null;
            try { dev.GetId(out devId); } catch { }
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
            if (dev != null) try { Marshal.ReleaseComObject(dev); } catch { }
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
                    if (ep != null) try { Marshal.ReleaseComObject(ep); } catch { }
                    if (dev != null) try { Marshal.ReleaseComObject(dev); } catch { }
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
                bool muted;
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

internal static class WinWindowHelper {
    [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; }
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

    static uint cachedPid = 0;
    static string cachedProcName = "";
    static bool cachedIsGame = false;
    static bool cachedIsExcluded = false;
    static bool cachedPathDenied = false;

    public static bool EnforceFramelessOverlay(long hwndValue, bool forceRefresh) {
        if (hwndValue == 0) return false;
        IntPtr hwnd = new IntPtr(hwndValue);
        if (!IsWindow(hwnd)) return false;
        if (!forceRefresh && configuredOverlayHwnd == hwndValue) {
            return true;
        }
        try {
            SetWindowText(hwnd, "");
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

    public static bool IsParentProcessAlive(int parentPid) {
        if (parentPid <= 0) return true;
        if (watchedParentPid != parentPid) {
            if (watchedParentHandle != IntPtr.Zero) {
                try { CloseHandle(watchedParentHandle); } catch { }
                watchedParentHandle = IntPtr.Zero;
            }
            watchedParentPid = parentPid;
            watchedParentHandle = OpenProcess(SYNCHRONIZE, false, (uint)parentPid);
        }
        if (watchedParentHandle == IntPtr.Zero) {
            IntPtr hCheck = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, (uint)parentPid);
            if (hCheck == IntPtr.Zero) {
                return Marshal.GetLastWin32Error() == 5;
            }
            CloseHandle(hCheck);
            return true;
        }
        uint waitRes = WaitForSingleObject(watchedParentHandle, 0);
        if (waitRes == WAIT_OBJECT_0) {
            try { CloseHandle(watchedParentHandle); } catch { }
            watchedParentHandle = IntPtr.Zero;
            return false;
        }
        return true;
    }

    public static void CloseParentHandle() {
        if (watchedParentHandle != IntPtr.Zero) {
            try { CloseHandle(watchedParentHandle); } catch { }
            watchedParentHandle = IntPtr.Zero;
        }
    }

    public static string GetProcessImagePath(uint processId, out bool accessDenied) {
        accessDenied = false;
        IntPtr hProc = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, processId);
        if (hProc == IntPtr.Zero) {
            if (Marshal.GetLastWin32Error() == 5) accessDenied = true;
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
                for (int i = 0; i < NonGameProcesses.Length; i++) {
                    if (fileBase == NonGameProcesses[i]) {
                        isExcluded = true;
                        break;
                    }
                }
                if (!isExcluded) {
                    for (int i = 0; i < NonGamePathMarkers.Length; i++) {
                        if (normalizedPath.Contains(NonGamePathMarkers[i])) {
                            isExcluded = true;
                            break;
                        }
                    }
                }
                if (!isExcluded) {
                    for (int i = 0; i < GameInstallMarkers.Length; i++) {
                        if (normalizedPath.Contains(GameInstallMarkers[i])) {
                            isGame = true;
                            break;
                        }
                    }
                }
            }
        } catch { }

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
            }
        } catch { }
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

            int quns;
            if (SHQueryUserNotificationState(out quns) == 0 && quns == QUNS_RUNNING_D3D_FULL_SCREEN) {
                return true;
            }

            if (!isGame && !pathDenied) return false;
            return IsWindowCoveringMonitor(hwnd);
        } catch {
            return false;
        }
    }
}

internal static class WinMediaKeyHelper {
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

internal static class WinBrightnessHelper {
    private static ManagementEventWatcher watcher;
    private static int pendingBrightness = -1;
    private static bool watcherActive = false;

    public static void Reset() {
        watcherActive = false;
        Interlocked.Exchange(ref pendingBrightness, -1);
        if (watcher != null) {
            try { watcher.Stop(); } catch { }
            try { watcher.Dispose(); } catch { }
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
        } catch { }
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
        } catch { }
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
                } catch { }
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

internal static class JsonUtil {
    public static void AppendEscapedString(StringBuilder sb, string value) {
        sb.Append('"');
        if (!string.IsNullOrEmpty(value)) {
            for (int i = 0; i < value.Length; i++) {
                char c = value[i];
                switch (c) {
                    case '"': sb.Append("\\\""); break;
                    case '\\': sb.Append("\\\\"); break;
                    case '\b': sb.Append("\\b"); break;
                    case '\f': sb.Append("\\f"); break;
                    case '\n': sb.Append("\\n"); break;
                    case '\r': sb.Append("\\r"); break;
                    case '\t': sb.Append("\\t"); break;
                    default:
                        if (c < 0x20) {
                            sb.Append("\\u");
                            sb.Append(((int)c).ToString("x4", CultureInfo.InvariantCulture));
                        } else {
                            sb.Append(c);
                        }
                        break;
                }
            }
        }
        sb.Append('"');
    }

    public static void AppendKvString(StringBuilder sb, string key, string value, bool comma) {
        if (comma) sb.Append(',');
        sb.Append('"').Append(key).Append("\":");
        AppendEscapedString(sb, value ?? "");
    }

    public static void AppendKvBool(StringBuilder sb, string key, bool value, bool comma) {
        if (comma) sb.Append(',');
        sb.Append('"').Append(key).Append("\":").Append(value ? "true" : "false");
    }

    public static void AppendKvLong(StringBuilder sb, string key, long value, bool comma) {
        if (comma) sb.Append(',');
        sb.Append('"').Append(key).Append("\":").Append(value.ToString(CultureInfo.InvariantCulture));
    }

    public static void AppendKvDouble(StringBuilder sb, string key, double value, bool comma) {
        if (comma) sb.Append(',');
        if (double.IsNaN(value) || double.IsInfinity(value)) value = 0.0;
        sb.Append('"').Append(key).Append("\":").Append(value.ToString(CultureInfo.InvariantCulture));
    }
}

internal sealed class GHelperFallbackBridge : IDisposable {
    public delegate void WinEventDelegate(IntPtr hook, uint eventType, IntPtr hwnd, int objectId, int childId, uint threadId, uint time);
    [StructLayout(LayoutKind.Sequential)] private struct RECT { public int Left, Top, Right, Bottom; }
    [DllImport("user32.dll", SetLastError = true)] private static extern IntPtr SetWinEventHook(uint eventMin, uint eventMax, IntPtr module, WinEventDelegate callback, uint processId, uint threadId, uint flags);
    [DllImport("user32.dll")] private static extern bool UnhookWinEvent(IntPtr hook);
    [DllImport("user32.dll")] private static extern uint GetWindowThreadProcessId(IntPtr hwnd, out uint processId);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] private static extern int GetWindowText(IntPtr hwnd, StringBuilder text, int count);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] private static extern int GetClassName(IntPtr hwnd, StringBuilder text, int count);
    [DllImport("user32.dll")] private static extern bool GetWindowRect(IntPtr hwnd, out RECT rect);
    [DllImport("user32.dll")] private static extern bool ShowWindow(IntPtr hwnd, int command);

    private readonly Action<string> _emitLine;
    private readonly ConcurrentDictionary<uint, bool> _pidCache = new ConcurrentDictionary<uint, bool>();
    private readonly Dictionary<string, long> _seen = new Dictionary<string, long>();
    private readonly Dictionary<int, long> _lastNotifAt = new Dictionary<int, long>();
    private readonly object _stateLock = new object();
    private IntPtr _hook = IntPtr.Zero;
    private WinEventDelegate _hookCallback;
    private AutomationEventHandler _uiaHandler;
    private bool _active;

    private static readonly Regex GenericTitleRe = new Regex("^(g-?helper(?:\\s+toast)?|toast(?:form)?|notification|floatingnativewindow)$", RegexOptions.IgnoreCase | RegexOptions.Compiled);
    private static readonly Regex HasAlphaNumRe = new Regex("[\\p{L}\\p{N}]", RegexOptions.Compiled);
    private static readonly Regex HexColorRe = new Regex("^#?([0-9a-fA-F]{6})$", RegexOptions.Compiled);

    public bool Active { get { return _active; } }

    public GHelperFallbackBridge(Action<string> emitLine) {
        _emitLine = emitLine;
    }

    private static bool IsGHelperInstalled() {
        try {
            string appData = Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData);
            string progData = Environment.GetFolderPath(Environment.SpecialFolder.CommonApplicationData);
            string localAppData = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
            string[] paths = {
                Path.Combine(appData, "GHelper", "config.json"),
                Path.Combine(progData, "GHelper", "config.json"),
                Path.Combine(localAppData, "Programs", "GHelper", "GHelper.exe"),
                @"C:\Program Files\GHelper\GHelper.exe"
            };
            for (int i = 0; i < paths.Length; i++) {
                if (File.Exists(paths[i])) return true;
            }
            if (Process.GetProcessesByName("GHelper").Length > 0) return true;
            if (Process.GetProcessesByName("G-Helper").Length > 0) return true;
        } catch { }
        return false;
    }

    private bool IsGHelperProcess(uint processId) {
        if (processId == 0) return false;
        bool cached;
        if (_pidCache.TryGetValue(processId, out cached)) return cached;
        bool isGh = false;
        bool denied;
        string path = WinWindowHelper.GetProcessImagePath(processId, out denied);
        if (!string.IsNullOrEmpty(path)) {
            string name = Path.GetFileNameWithoutExtension(path);
            isGh = string.Equals(name, "GHelper", StringComparison.OrdinalIgnoreCase) ||
                   string.Equals(name, "G-Helper", StringComparison.OrdinalIgnoreCase);
        }
        if (_pidCache.Count > 256) _pidCache.Clear();
        _pidCache[processId] = isGh;
        return isGh;
    }

    private static bool TryParseAccent(string jsonText, string field, out string hex, out string rgb) {
        hex = null;
        rgb = null;
        var m = Regex.Match(jsonText, "\"" + Regex.Escape(field) + "\"\\s*:\\s*(?:\"([^\"]+)\"|(-?\\d+))");
        if (!m.Success) return false;
        string rawStr = m.Groups[1].Success ? m.Groups[1].Value : null;
        if (!string.IsNullOrEmpty(rawStr)) {
            var hm = HexColorRe.Match(rawStr);
            if (hm.Success) {
                string h = hm.Groups[1].Value.ToUpperInvariant();
                int r = Convert.ToInt32(h.Substring(0, 2), 16);
                int g = Convert.ToInt32(h.Substring(2, 2), 16);
                int b = Convert.ToInt32(h.Substring(4, 2), 16);
                hex = "#" + h;
                rgb = r + ", " + g + ", " + b;
                return true;
            }
        }
        long argb;
        if (m.Groups[2].Success && long.TryParse(m.Groups[2].Value, NumberStyles.Integer, CultureInfo.InvariantCulture, out argb)) {
            int r = (int)((argb >> 16) & 255);
            int g = (int)((argb >> 8) & 255);
            int b = (int)(argb & 255);
            hex = string.Format(CultureInfo.InvariantCulture, "#{0:X2}{1:X2}{2:X2}", r, g, b);
            rgb = r + ", " + g + ", " + b;
            return true;
        }
        return false;
    }

    private void WriteNotification(int processId, string displayString, string activityId) {
        string text = (displayString ?? "").Trim();
        if (text.Length == 0) return;
        long now = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
        lock (_stateLock) {
            _lastNotifAt[processId] = now;
            if (_seen.Count > 64) {
                var stale = new List<string>();
                foreach (var kv in _seen) {
                    if (now - kv.Value > 1800) stale.Add(kv.Key);
                }
                for (int i = 0; i < stale.Count; i++) _seen.Remove(stale[i]);
            }
            string textKey = processId + ":" + text;
            string actKey = string.IsNullOrWhiteSpace(activityId) ? null : ("activity:" + activityId);
            if (_seen.ContainsKey(textKey) || (actKey != null && _seen.ContainsKey(actKey))) return;
            _seen[textKey] = now;
            if (actKey != null) _seen[actKey] = now;
        }

        string accentHex = null, accentRgb = null, accent2Hex = null, accent2Rgb = null;
        try {
            string[] cfgPaths = {
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "GHelper", "config.json"),
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.CommonApplicationData), "GHelper", "config.json")
            };
            for (int i = 0; i < cfgPaths.Length; i++) {
                if (!File.Exists(cfgPaths[i])) continue;
                string cfg = File.ReadAllText(cfgPaths[i]);
                if (TryParseAccent(cfg, "aura_color", out accentHex, out accentRgb)) {
                    if (!TryParseAccent(cfg, "aura_color2", out accent2Hex, out accent2Rgb)) {
                        accent2Hex = accentHex;
                        accent2Rgb = accentRgb;
                    }
                    break;
                }
            }
        } catch { }

        var sb = new StringBuilder(256);
        sb.Append('{');
        JsonUtil.AppendKvString(sb, "event", "ghelper-notification", false);
        JsonUtil.AppendKvString(sb, "id", "ghelper-" + processId + "-" + now, true);
        JsonUtil.AppendKvString(sb, "app", "GHelper", true);
        JsonUtil.AppendKvString(sb, "appId", "ghelper", true);
        JsonUtil.AppendKvString(sb, "title", text, true);
        JsonUtil.AppendKvString(sb, "body", "", true);
        if (accentHex != null) {
            JsonUtil.AppendKvString(sb, "accentHex", accentHex, true);
            JsonUtil.AppendKvString(sb, "accentRgb", accentRgb, true);
            JsonUtil.AppendKvString(sb, "accentSecondaryHex", accent2Hex, true);
            JsonUtil.AppendKvString(sb, "accentSecondaryRgb", accent2Rgb, true);
        }
        sb.Append('}');
        _emitLine(sb.ToString());
    }

    private static string GetGHelperToastText(IntPtr hwnd, string caption) {
        try {
            var root = AutomationElement.FromHandle(hwnd);
            if (root == null) return "";
            var texts = new List<string>();
            Action<string> add = (s) => {
                string t = (s ?? "").Trim();
                if (t.Length > 0 && t.Length <= 180 && HasAlphaNumRe.IsMatch(t) && !GenericTitleRe.IsMatch(t) && !texts.Contains(t)) {
                    texts.Add(t);
                }
            };
            add(caption);
            try { add(root.Current.Name); } catch { }
            var children = root.FindAll(TreeScope.Descendants, Condition.TrueCondition);
            foreach (AutomationElement child in children) {
                try { add(child.Current.Name); } catch { }
            }
            if (texts.Count == 0) return "";
            texts.Sort((a, b) => b.Length.CompareTo(a.Length));
            if (texts.Count > 3) texts.RemoveRange(3, texts.Count - 3);
            return string.Join(" · ", texts);
        } catch {
            return "";
        }
    }

    private void TryHideToast(IntPtr hwnd, uint ownerPid) {
        try {
            if (hwnd == IntPtr.Zero) return;
            var className = new StringBuilder(128);
            GetClassName(hwnd, className, className.Capacity);
            if (className.ToString() != "FloatingNativeWindow") return;
            RECT rect;
            if (!GetWindowRect(hwnd, out rect)) return;
            int w = rect.Right - rect.Left;
            int h = rect.Bottom - rect.Top;
            if (w < 220 || w > 720 || h < 42 || h > 220) return;
            if (!IsGHelperProcess(ownerPid)) return;
            var caption = new StringBuilder(256);
            GetWindowText(hwnd, caption, caption.Capacity);
            string toastText = GetGHelperToastText(hwnd, caption.ToString());
            if (!string.IsNullOrWhiteSpace(toastText)) {
                WriteNotification((int)ownerPid, toastText, "");
            } else {
                long last;
                long now = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
                lock (_stateLock) {
                    if (!_lastNotifAt.TryGetValue((int)ownerPid, out last) || now - last > 1000) return;
                }
            }
            ShowWindow(hwnd, 0);
        } catch { }
    }

    public bool TryStart() {
        try {
            if (!IsGHelperInstalled()) return false;
            _uiaHandler = (sender, eventArgs) => {
                try {
                    var el = sender as AutomationElement;
                    if (el == null) return;
                    int pid = el.Current.ProcessId;
                    if (!IsGHelperProcess((uint)pid)) return;
                    var ne = eventArgs as NotificationEventArgs;
                    if (ne != null) {
                        WriteNotification(pid, ne.DisplayString, ne.ActivityId);
                    }
                } catch { }
            };
            Automation.AddAutomationEventHandler(
                AutomationElement.NotificationEvent,
                AutomationElement.RootElement,
                TreeScope.Descendants,
                _uiaHandler
            );
            _hookCallback = (hook, eventType, hwnd, objectId, childId, threadId, time) => {
                try {
                    if (hwnd == IntPtr.Zero || objectId != 0) return;
                    uint ownerPid;
                    GetWindowThreadProcessId(hwnd, out ownerPid);
                    TryHideToast(hwnd, ownerPid);
                } catch { }
            };
            _hook = SetWinEventHook(0x8002, 0x8002, IntPtr.Zero, _hookCallback, 0, 0, 0);
            _active = true;
            return true;
        } catch {
            Dispose();
            return false;
        }
    }

    public void Pump() {
        if (!_active) return;
        try { Application.DoEvents(); } catch { }
    }

    public void Dispose() {
        _active = false;
        if (_uiaHandler != null) {
            try {
                Automation.RemoveAutomationEventHandler(
                    AutomationElement.NotificationEvent,
                    AutomationElement.RootElement,
                    _uiaHandler
                );
            } catch { }
            _uiaHandler = null;
        }
        if (_hook != IntPtr.Zero) {
            try { UnhookWinEvent(_hook); } catch { }
            _hook = IntPtr.Zero;
        }
        _hookCallback = null;
    }
}

internal static class SystemWatcherProgram {
    private static readonly object EmitLock = new object();
    private static StreamWriter Utf8Out;

    private static int ElectronPid = 0;
    private static long OverlayHwnd = 0;

    private static GlobalSystemMediaTransportControlsSessionManager MediaManager;
    private static string LastMediaSig = "";
    private static string LastMediaSourceApp = "";
    private static string LastMediaTitle = "";
    private static string LastMediaArtist = "";
    private static string LastThumbSig = "";
    private static DateTimeOffset LastMediaPoll = DateTimeOffset.MinValue;
    private static DateTimeOffset LastMediaPropsCheck = DateTimeOffset.MinValue;
    private static double LastMediaPos = -1.0;
    private static DateTimeOffset LastMediaPosAt = DateTimeOffset.MinValue;
    private static bool HasActiveMediaSessions = false;
    private static int PendingMediaCmdCount = 0;

    private static DateTimeOffset LastAccessCheck = DateTimeOffset.MinValue;
    private static DateTimeOffset LastReadySignal = DateTimeOffset.MinValue;
    private static bool? NotificationsReady;

    private static void ReportListener(bool ready, DateTimeOffset now) {
        if (NotificationsReady == ready && (!ready || (now - LastReadySignal).TotalSeconds < 10)) return;
        NotificationsReady = ready;
        LastReadySignal = now;
        Emit(ready ? "{\"event\":\"notification-access\",\"ready\":true}" :
                     "{\"event\":\"notification-access\",\"ready\":false}");
    }
    private static UserNotificationListener NotifListener;
    private static IAsyncOperation<IReadOnlyList<UserNotification>> PendingNotifOp;
    private static readonly Dictionary<string, long> SeenNotifIds = new Dictionary<string, long>();
    private static bool NotificationsInitialized = false;
    private static DateTimeOffset WatcherStartedAt = DateTimeOffset.Now;

    private static readonly Dictionary<string, string> ProcessLogoCache = new Dictionary<string, string>();
    private static readonly Queue<string> ProcessLogoOrder = new Queue<string>();
    private const int MAX_LOGO_CACHE = 32;

    private static int LastVol = -1;
    private static bool LastMuted = false;
    private static bool LastMicInit = false;
    private static bool LastMicMuted = false;
    private static string LastAppName = "";
    private static string LastAppCategory = "";
    private static int LastBrightness = -1;
    private static bool GameModeActive = false;

    private static readonly ConcurrentQueue<string> CommandQueue = new ConcurrentQueue<string>();
    private static readonly AutoResetEvent WakeEvent = new AutoResetEvent(false);
    private static volatile bool StdinClosed = false;

    private static void Emit(string json) {
        lock (EmitLock) {
            try {
                Utf8Out.WriteLine(json);
                Utf8Out.Flush();
            } catch { }
        }
    }

    private static GlobalSystemMediaTransportControlsSession SelectPreferredMediaSession(
        IReadOnlyList<GlobalSystemMediaTransportControlsSession> sessions,
        GlobalSystemMediaTransportControlsSessionManager manager,
        string preferredSourceApp
    ) {
        GlobalSystemMediaTransportControlsSession selected = null;
        if (sessions != null && sessions.Count > 0) {
            if (!string.IsNullOrWhiteSpace(preferredSourceApp)) {
                for (int i = 0; i < sessions.Count; i++) {
                    var s = sessions[i];
                    try {
                        if (string.Equals(s.SourceAppUserModelId, preferredSourceApp, StringComparison.Ordinal)) {
                            var pb = s.GetPlaybackInfo();
                            if (pb != null && pb.PlaybackStatus == GlobalSystemMediaTransportControlsSessionPlaybackStatus.Playing) {
                                selected = s;
                                break;
                            }
                        }
                    } catch { }
                }
            }
            if (selected == null) {
                for (int i = 0; i < sessions.Count; i++) {
                    var s = sessions[i];
                    try {
                        var pb = s.GetPlaybackInfo();
                        if (pb != null && pb.PlaybackStatus == GlobalSystemMediaTransportControlsSessionPlaybackStatus.Playing) {
                            selected = s;
                            break;
                        }
                    } catch { }
                }
            }
            if (selected == null && !string.IsNullOrWhiteSpace(preferredSourceApp)) {
                for (int i = 0; i < sessions.Count; i++) {
                    var s = sessions[i];
                    try {
                        if (string.Equals(s.SourceAppUserModelId, preferredSourceApp, StringComparison.Ordinal)) {
                            var pb = s.GetPlaybackInfo();
                            if (pb != null &&
                                pb.PlaybackStatus != GlobalSystemMediaTransportControlsSessionPlaybackStatus.Closed &&
                                pb.PlaybackStatus != GlobalSystemMediaTransportControlsSessionPlaybackStatus.Stopped) {
                                selected = s;
                                break;
                            }
                        }
                    } catch { }
                }
            }
        }
        if (selected == null && manager != null) {
            try { selected = manager.GetCurrentSession(); } catch { }
        }
        return selected;
    }

    private static void GetMediaTimelinePosition(
        GlobalSystemMediaTransportControlsSessionTimelineProperties timeline,
        bool isPlaying,
        DateTimeOffset nowUtc,
        out double posSec,
        out double endSec
    ) {
        posSec = Math.Round(timeline.Position.TotalSeconds, 3);
        endSec = Math.Round(timeline.EndTime.TotalSeconds, 3);
        if (timeline.LastUpdatedTime.Year > 2000 && isPlaying) {
            double elapsed = (nowUtc - timeline.LastUpdatedTime).TotalSeconds;
            if (elapsed > 0 && elapsed < 3600) {
                posSec = Math.Round(posSec + elapsed, 3);
            }
        }
        if (posSec < 0) posSec = 0;
        if (endSec > 0 && posSec > endSec) posSec = endSec;
    }

    private static void EnsureMediaManager(int timeoutMs) {
        if (MediaManager != null) return;
        try {
            GlobalSystemMediaTransportControlsSessionManager mgr;
            if (WinRtAsync.TryWait(GlobalSystemMediaTransportControlsSessionManager.RequestAsync(), timeoutMs, out mgr)) {
                MediaManager = mgr;
            }
        } catch { }
    }

    private static string GetDataUriFastSig(string dataUri) {
        if (string.IsNullOrEmpty(dataUri) || !dataUri.StartsWith("data:image/", StringComparison.Ordinal)) return "";
        int len = dataUri.Length;
        int commaIdx = dataUri.IndexOf(',');
        int payloadStart = commaIdx >= 0 ? commaIdx + 1 : 0;
        int payloadLen = len - payloadStart;
        if (payloadLen <= 0) return "";
        int headLen = Math.Min(32, payloadLen);
        string head = dataUri.Substring(payloadStart, headLen);
        int midStart = payloadStart + Math.Max(0, (payloadLen / 2) - 16);
        int midLen = Math.Min(32, len - midStart);
        string mid = dataUri.Substring(midStart, midLen);
        int tailStart = Math.Max(payloadStart, len - 32);
        string tail = dataUri.Substring(tailStart, len - tailStart);
        return payloadLen.ToString(CultureInfo.InvariantCulture) + ":" + head + ":" + mid + ":" + tail;
    }

    private static string ReadMediaThumbnailDataUri(GlobalSystemMediaTransportControlsSessionMediaProperties props) {
        if (props == null || props.Thumbnail == null) return "";
        IRandomAccessStreamWithContentType ras = null;
        try {
            if (!WinRtAsync.TryWait(props.Thumbnail.OpenReadAsync(), 340, out ras) || ras == null) return "";
            byte[] bytes = WinRtAsync.ReadAllBytes(ras, 2097152);
            if (bytes == null || bytes.Length <= 0) return "";
            string mime = !string.IsNullOrEmpty(ras.ContentType) ? ras.ContentType : "image/jpeg";
            if (bytes.Length >= 8 && bytes[0] == 0x89 && bytes[1] == 0x50 && bytes[2] == 0x4E && bytes[3] == 0x47) {
                mime = "image/png";
            } else if (bytes.Length >= 3 && bytes[0] == 0xFF && bytes[1] == 0xD8 && bytes[2] == 0xFF) {
                mime = "image/jpeg";
            } else if (bytes.Length >= 12 && bytes[0] == 0x52 && bytes[1] == 0x49 && bytes[2] == 0x46 && bytes[3] == 0x46 &&
                       bytes[8] == 0x57 && bytes[9] == 0x45 && bytes[10] == 0x42 && bytes[11] == 0x50) {
                mime = "image/webp";
            }
            return "data:" + mime + ";base64," + Convert.ToBase64String(bytes);
        } catch {
            return "";
        } finally {
            if (ras != null) try { ras.Dispose(); } catch { }
        }
    }

    private static void InvokeFastMediaCommand(int seq, string action, double positionSec, string lastSourceApp, bool forceThumb = false) {
        string act = (action ?? "").Trim().ToLowerInvariant();
        try {
            EnsureMediaManager(1200);
            if (MediaManager == null) {
                var sbErr = new StringBuilder(96);
                sbErr.Append('{');
                JsonUtil.AppendKvString(sbErr, "event", "media-state", false);
                JsonUtil.AppendKvLong(sbErr, "seq", seq, true);
                JsonUtil.AppendKvString(sbErr, "action", act, true);
                JsonUtil.AppendKvBool(sbErr, "ok", false, true);
                JsonUtil.AppendKvBool(sbErr, "hasSession", false, true);
                sbErr.Append('}');
                Emit(sbErr.ToString());
                return;
            }

            var sessions = MediaManager.GetSessions();
            string preferredSource = !string.IsNullOrWhiteSpace(lastSourceApp) ? lastSourceApp : LastMediaSourceApp;
            var session = SelectPreferredMediaSession(sessions, MediaManager, preferredSource);
            if (session == null) {
                var sbNone = new StringBuilder(96);
                sbNone.Append('{');
                JsonUtil.AppendKvString(sbNone, "event", "media-state", false);
                JsonUtil.AppendKvLong(sbNone, "seq", seq, true);
                JsonUtil.AppendKvString(sbNone, "action", act, true);
                JsonUtil.AppendKvBool(sbNone, "ok", true, true);
                JsonUtil.AppendKvBool(sbNone, "hasSession", false, true);
                sbNone.Append('}');
                Emit(sbNone.ToString());
                return;
            }

            GlobalSystemMediaTransportControlsSessionPlaybackStatus prevStatus = GlobalSystemMediaTransportControlsSessionPlaybackStatus.Closed;
            try { prevStatus = session.GetPlaybackInfo().PlaybackStatus; } catch { }
            bool prevWasPlaying = prevStatus == GlobalSystemMediaTransportControlsSessionPlaybackStatus.Playing;

            string beforeTitle = LastMediaTitle;
            string beforeArtist = LastMediaArtist;
            double beforePos = 0.0;
            if (act == "next" || act == "prev") {
                try {
                    GlobalSystemMediaTransportControlsSessionMediaProperties bp;
                    if (WinRtAsync.TryWait(session.TryGetMediaPropertiesAsync(), 140, out bp) && bp != null) {
                        beforeTitle = bp.Title ?? "";
                        beforeArtist = bp.Artist ?? "";
                    }
                } catch { }
                try {
                    var btl = session.GetTimelineProperties();
                    double bEnd;
                    GetMediaTimelinePosition(btl, prevWasPlaying, DateTimeOffset.UtcNow, out beforePos, out bEnd);
                } catch { }
            }

            GlobalSystemMediaTransportControlsSessionMediaProperties props = null;
            GlobalSystemMediaTransportControlsSessionMediaProperties bestPlayingProps = null;
            string loopThumb = "";
            var suppressedSigs = new List<string>();

            if (act == "playpause") {
                bool okCmd = false;
                try {
                    bool r;
                    if (WinRtAsync.TryWait(session.TryTogglePlayPauseAsync(), 600, out r)) okCmd = r;
                } catch { }
                if (!okCmd) WinMediaKeyHelper.SendPlayPause();
                for (int i = 0; i < 4; i++) {
                    if (Volatile.Read(ref PendingMediaCmdCount) > 0) break;
                    Thread.Sleep(15);
                    try {
                        if (session.GetPlaybackInfo().PlaybackStatus != prevStatus) break;
                    } catch { break; }
                }
            } else if (act == "next" || act == "prev") {
                bool okCmd = false;
                try {
                    bool r;
                    var op = act == "next" ? session.TrySkipNextAsync() : session.TrySkipPreviousAsync();
                    if (WinRtAsync.TryWait(op, 600, out r)) okCmd = r;
                } catch { }
                if (!okCmd) {
                    if (act == "next") WinMediaKeyHelper.SendNext();
                    else WinMediaKeyHelper.SendPrev();
                }
                if (Volatile.Read(ref PendingMediaCmdCount) == 0) {
                    Thread.Sleep(35);
                }
                for (int i = 0; i < 9; i++) {
                    if (Volatile.Read(ref PendingMediaCmdCount) > 0) break;
                    try {
                        var curPb = session.GetPlaybackInfo();
                        var curSt = curPb != null ? curPb.PlaybackStatus : GlobalSystemMediaTransportControlsSessionPlaybackStatus.Closed;
                        GlobalSystemMediaTransportControlsSessionMediaProperties curProps = null;
                        if (WinRtAsync.TryWait(session.TryGetMediaPropertiesAsync(), 180, out curProps) && curProps != null) {
                            props = curProps;
                        }
                        string curTitleLoop = curProps != null ? (curProps.Title ?? "") : "";
                        string curArtistLoop = curProps != null ? (curProps.Artist ?? "") : "";
                        bool titleChangedLoop =
                            !string.IsNullOrWhiteSpace(curTitleLoop) &&
                            (!string.Equals(curTitleLoop, beforeTitle, StringComparison.Ordinal) ||
                             !string.Equals(curArtistLoop, beforeArtist, StringComparison.Ordinal));
                        var curTlLoop = session.GetTimelineProperties();
                        bool curIsPlayingLoop = curSt == GlobalSystemMediaTransportControlsSessionPlaybackStatus.Playing;
                        bool curIsPausedLoop = curSt == GlobalSystemMediaTransportControlsSessionPlaybackStatus.Paused;
                        double curPosLoop, curEndLoop;
                        GetMediaTimelinePosition(curTlLoop, curIsPlayingLoop, DateTimeOffset.UtcNow, out curPosLoop, out curEndLoop);
                        bool restartedLoop = act == "prev" && beforePos > 3.5 && curPosLoop < 2.5 && i >= 2;

                        if (prevWasPlaying && curIsPausedLoop && titleChangedLoop) {
                            string pausedThumb = ReadMediaThumbnailDataUri(curProps);
                            string pausedSig = GetDataUriFastSig(pausedThumb);
                            if (!string.IsNullOrEmpty(pausedSig) && !suppressedSigs.Contains(pausedSig)) {
                                suppressedSigs.Add(pausedSig);
                            }
                        } else if (
                            (curIsPlayingLoop && titleChangedLoop) ||
                            (!prevWasPlaying && curSt != GlobalSystemMediaTransportControlsSessionPlaybackStatus.Changing && titleChangedLoop)
                        ) {
                            bestPlayingProps = curProps;
                            string candidateThumb = ReadMediaThumbnailDataUri(curProps);
                            string candSig = GetDataUriFastSig(candidateThumb);
                            bool isStaleCand =
                                string.IsNullOrEmpty(candidateThumb) ||
                                (!string.IsNullOrEmpty(LastThumbSig) && string.Equals(candSig, LastThumbSig, StringComparison.Ordinal)) ||
                                suppressedSigs.Contains(candSig);
                            if (!isStaleCand) {
                                loopThumb = candidateThumb;
                                break;
                            }
                            if (i >= 7) {
                                break;
                            }
                        } else if (curSt != GlobalSystemMediaTransportControlsSessionPlaybackStatus.Changing && restartedLoop) {
                            break;
                        }
                    } catch { break; }
                    if (Volatile.Read(ref PendingMediaCmdCount) > 0) break;
                    Thread.Sleep(40);
                }
            } else if (act == "seek" && positionSec >= 0) {
                long ticks = (long)(positionSec * 10000000.0);
                try {
                    bool r;
                    WinRtAsync.TryWait(session.TryChangePlaybackPositionAsync(ticks), 600, out r);
                } catch { }
                Thread.Sleep(25);
            }

            var playbackInfo = session.GetPlaybackInfo();
            if (playbackInfo == null ||
                playbackInfo.PlaybackStatus == GlobalSystemMediaTransportControlsSessionPlaybackStatus.Closed ||
                playbackInfo.PlaybackStatus == GlobalSystemMediaTransportControlsSessionPlaybackStatus.Stopped) {
                LastMediaSig = "none";
                LastMediaSourceApp = "";
                LastMediaTitle = "";
                LastMediaArtist = "";
                LastThumbSig = "";
                LastMediaPos = -1.0;
                LastMediaPosAt = DateTimeOffset.MinValue;
                var sbStopped = new StringBuilder(96);
                sbStopped.Append('{');
                JsonUtil.AppendKvString(sbStopped, "event", "media-state", false);
                JsonUtil.AppendKvLong(sbStopped, "seq", seq, true);
                JsonUtil.AppendKvString(sbStopped, "action", act, true);
                JsonUtil.AppendKvBool(sbStopped, "ok", true, true);
                JsonUtil.AppendKvBool(sbStopped, "hasSession", false, true);
                sbStopped.Append('}');
                Emit(sbStopped.ToString());
                return;
            }

            if (bestPlayingProps != null) {
                props = bestPlayingProps;
            } else if (props == null) {
                try {
                    GlobalSystemMediaTransportControlsSessionMediaProperties p;
                    if (WinRtAsync.TryWait(session.TryGetMediaPropertiesAsync(), 420, out p)) props = p;
                } catch { }
            }

            var timeline = session.GetTimelineProperties();
            var nowUtc = DateTimeOffset.UtcNow;
            string playbackStatusStr = playbackInfo.PlaybackStatus.ToString();
            bool isPlaying = playbackInfo.PlaybackStatus == GlobalSystemMediaTransportControlsSessionPlaybackStatus.Playing;
            string titleStr = props != null ? (props.Title ?? "") : "";
            string artistStr = props != null ? (props.Artist ?? "") : "";
            string albumStr = props != null ? (props.AlbumTitle ?? "") : "";
            string sourceAppStr = session.SourceAppUserModelId ?? "";

            if (!isPlaying && string.IsNullOrWhiteSpace(titleStr)) {
                var sbEmpty = new StringBuilder(96);
                sbEmpty.Append('{');
                JsonUtil.AppendKvString(sbEmpty, "event", "media-state", false);
                JsonUtil.AppendKvLong(sbEmpty, "seq", seq, true);
                JsonUtil.AppendKvString(sbEmpty, "action", act, true);
                JsonUtil.AppendKvBool(sbEmpty, "ok", true, true);
                JsonUtil.AppendKvBool(sbEmpty, "hasSession", false, true);
                sbEmpty.Append('}');
                Emit(sbEmpty.ToString());
                return;
            }

            bool didTrackChange =
                !string.Equals(titleStr, LastMediaTitle, StringComparison.Ordinal) ||
                !string.Equals(artistStr, LastMediaArtist, StringComparison.Ordinal);
            LastMediaTitle = titleStr;
            LastMediaArtist = artistStr;

            string thumbDataUri = loopThumb;
            bool shouldReadThumb =
                string.IsNullOrEmpty(thumbDataUri) &&
                (forceThumb || act == "next" || act == "prev" || didTrackChange || string.IsNullOrEmpty(LastThumbSig));
            if (shouldReadThumb) {
                string candidate = ReadMediaThumbnailDataUri(props);
                string candSig = GetDataUriFastSig(candidate);
                if (!string.IsNullOrEmpty(candidate) && !suppressedSigs.Contains(candSig)) {
                    thumbDataUri = candidate;
                }
            }
            if (isPlaying && !string.IsNullOrEmpty(thumbDataUri)) {
                string emittedSig = GetDataUriFastSig(thumbDataUri);
                if (!string.IsNullOrEmpty(emittedSig) && !string.Equals(emittedSig, LastThumbSig, StringComparison.Ordinal)) {
                    LastThumbSig = emittedSig;
                }
            }

            double posSec, endSec;
            GetMediaTimelinePosition(timeline, isPlaying, nowUtc, out posSec, out endSec);
            if (act == "seek" && positionSec >= 0 && Math.Abs(posSec - positionSec) > 2.5) {
                posSec = endSec > 0 ? Math.Min(endSec, Math.Round(positionSec, 3)) : Math.Round(positionSec, 3);
            }

            LastMediaSig = sourceAppStr + "|" + playbackStatusStr + "|" + timeline.EndTime.TotalSeconds.ToString(CultureInfo.InvariantCulture);
            LastMediaSourceApp = sourceAppStr;
            LastMediaPoll = DateTimeOffset.Now;
            LastMediaPropsCheck = LastMediaPoll;
            LastMediaPos = posSec;
            LastMediaPosAt = nowUtc;

            var sb = new StringBuilder(320 + thumbDataUri.Length);
            sb.Append('{');
            JsonUtil.AppendKvString(sb, "event", "media-state", false);
            JsonUtil.AppendKvLong(sb, "seq", seq, true);
            JsonUtil.AppendKvString(sb, "action", act, true);
            JsonUtil.AppendKvBool(sb, "ok", true, true);
            JsonUtil.AppendKvBool(sb, "hasSession", true, true);
            JsonUtil.AppendKvString(sb, "title", titleStr, true);
            JsonUtil.AppendKvString(sb, "artist", artistStr, true);
            JsonUtil.AppendKvString(sb, "album", albumStr, true);
            JsonUtil.AppendKvBool(sb, "isPlaying", isPlaying, true);
            JsonUtil.AppendKvString(sb, "playbackStatus", playbackStatusStr, true);
            JsonUtil.AppendKvDouble(sb, "position", posSec, true);
            JsonUtil.AppendKvDouble(sb, "duration", endSec, true);
            JsonUtil.AppendKvLong(sb, "positionUpdatedAt", nowUtc.ToUnixTimeMilliseconds(), true);
            JsonUtil.AppendKvString(sb, "sourceApp", sourceAppStr, true);
            JsonUtil.AppendKvString(sb, "thumbnail", thumbDataUri, true);
            JsonUtil.AppendKvBool(sb, "skipThumbnail", string.IsNullOrEmpty(thumbDataUri), true);
            if (suppressedSigs.Count > 0) {
                sb.Append(",\"suppressedThumbSigs\":[");
                for (int sIdx = 0; sIdx < suppressedSigs.Count; sIdx++) {
                    if (sIdx > 0) sb.Append(',');
                    JsonUtil.AppendEscapedString(sb, suppressedSigs[sIdx]);
                }
                sb.Append(']');
            }
            sb.Append('}');
            Emit(sb.ToString());
        } catch {
            MediaManager = null;
            var sbFail = new StringBuilder(96);
            sbFail.Append('{');
            JsonUtil.AppendKvString(sbFail, "event", "media-state", false);
            JsonUtil.AppendKvLong(sbFail, "seq", seq, true);
            JsonUtil.AppendKvString(sbFail, "action", act, true);
            JsonUtil.AppendKvBool(sbFail, "ok", false, true);
            JsonUtil.AppendKvBool(sbFail, "hasSession", false, true);
            sbFail.Append('}');
            Emit(sbFail.ToString());
        }
    }

    private static string GetNotificationAppLogoDataUri(AppInfo appInfo) {
        if (appInfo == null) return "";
        IRandomAccessStreamWithContentType ras = null;
        try {
            var displayInfo = appInfo.DisplayInfo;
            if (displayInfo == null) return "";
            var logoRef = displayInfo.GetLogo(new Windows.Foundation.Size(64, 64));
            if (logoRef == null) return "";
            if (!WinRtAsync.TryWait(logoRef.OpenReadAsync(), 1800, out ras) || ras == null) return "";
            byte[] bytes = WinRtAsync.ReadAllBytes(ras, 524288);
            if (bytes == null || bytes.Length <= 0) return "";

            string mime = "image/png";
            if (bytes.Length >= 4 && bytes[0] == 0x89 && bytes[1] == 0x50 && bytes[2] == 0x4E && bytes[3] == 0x47) {
                mime = "image/png";
            } else if (bytes.Length >= 3 && bytes[0] == 0xFF && bytes[1] == 0xD8 && bytes[2] == 0xFF) {
                mime = "image/jpeg";
            } else if (bytes.Length >= 2 && bytes[0] == 0x42 && bytes[1] == 0x4D) {
                mime = "image/bmp";
            } else if (bytes.Length >= 4 && bytes[0] == 0x47 && bytes[1] == 0x49 && bytes[2] == 0x46) {
                mime = "image/gif";
            } else {
                string ct = ras.ContentType ?? "";
                if (Regex.IsMatch(ct, "^image/(png|jpeg|gif|webp|bmp|svg\\+xml)$")) mime = ct;
            }
            return "data:" + mime + ";base64," + Convert.ToBase64String(bytes);
        } catch {
            return "";
        } finally {
            if (ras != null) try { ras.Dispose(); } catch { }
        }
    }

    [DllImport("shell32.dll", CharSet = CharSet.Unicode)]
    private static extern uint ExtractIconEx(string lpszFile, int nIconIndex, IntPtr[] phiconLarge, IntPtr[] phiconSmall, uint nIcons);

    [DllImport("user32.dll", SetLastError = true)]
    private static extern bool DestroyIcon(IntPtr hIcon);

    private static readonly HashSet<string> GenericAppWords = new HashSet<string>(StringComparer.OrdinalIgnoreCase) {
        "windows", "microsoft", "notification", "bildirim", "sistem", "system",
        "app", "apps", "application", "desktop", "helper", "service", "update",
        "updater", "launcher", "runner", "host", "client", "agent", "unknown",
        "exe", "com", "org", "net", "www"
    };

    private static readonly Regex IgnoreExePattern = new Regex(
        "^(unins|uninstall|setup|update|squirrel|crashpad|elevate|helper|createdump)",
        RegexOptions.IgnoreCase | RegexOptions.Compiled
    );

    private static int GetEmbeddedIconCount(string path) {
        if (string.IsNullOrEmpty(path) || !File.Exists(path)) return 0;
        try {
            return (int)ExtractIconEx(path, -1, null, null, 0);
        } catch {
            return 0;
        }
    }

    private static bool TryParseIconSpec(string raw, out string filePath, out int iconIndex) {
        filePath = "";
        iconIndex = 0;
        if (string.IsNullOrWhiteSpace(raw)) return false;
        string s = raw.Trim();
        var quoted = Regex.Match(s, "^\"([^\"]+)\"(?:\\s*,\\s*(-?\\d+))?$");
        if (quoted.Success) {
            s = quoted.Groups[1].Value;
            if (quoted.Groups[2].Success) int.TryParse(quoted.Groups[2].Value, NumberStyles.Integer, CultureInfo.InvariantCulture, out iconIndex);
        } else {
            var idxMatch = Regex.Match(s, "^(.*),\\s*(-?\\d+)\\s*$");
            if (idxMatch.Success) {
                s = idxMatch.Groups[1].Value.Trim().Trim('"');
                int.TryParse(idxMatch.Groups[2].Value, NumberStyles.Integer, CultureInfo.InvariantCulture, out iconIndex);
            } else {
                s = s.Trim('"');
            }
        }
        if (s.StartsWith("file:///", StringComparison.OrdinalIgnoreCase)) {
            try { s = Uri.UnescapeDataString(s.Substring(8)).Replace('/', '\\'); }
            catch { s = s.Substring(8).Replace('/', '\\'); }
        }
        s = Environment.ExpandEnvironmentVariables(s).Trim();
        if (string.IsNullOrEmpty(s) || !File.Exists(s)) return false;
        filePath = s;
        return true;
    }

    private static string ExtractRealIconDataUri(string rawSpec) {
        string filePath;
        int iconIndex;
        if (!TryParseIconSpec(rawSpec, out filePath, out iconIndex)) return "";
        try {
            string ext = (Path.GetExtension(filePath) ?? "").ToLowerInvariant();
            if (ext == ".png" || ext == ".jpg" || ext == ".jpeg" || ext == ".bmp" || ext == ".gif" || ext == ".webp") {
                byte[] bytes = File.ReadAllBytes(filePath);
                if (bytes.Length <= 0 || bytes.Length > 524288) return "";
                string mime = (ext == ".jpg" || ext == ".jpeg") ? "image/jpeg"
                    : ext == ".webp" ? "image/webp"
                    : ext == ".bmp" ? "image/bmp"
                    : ext == ".gif" ? "image/gif"
                    : "image/png";
                return "data:" + mime + ";base64," + Convert.ToBase64String(bytes);
            }
            if (ext == ".ico") {
                using (var ico = new Icon(filePath, 48, 48))
                using (var bmp = ico.ToBitmap())
                using (var ms = new MemoryStream()) {
                    bmp.Save(ms, ImageFormat.Png);
                    byte[] bytes = ms.ToArray();
                    if (bytes.Length > 0 && bytes.Length <= 524288) {
                        return "data:image/png;base64," + Convert.ToBase64String(bytes);
                    }
                }
                return "";
            }

            // Never accept generic Windows default executable icons when an .exe/.dll has 0 embedded icons.
            if (GetEmbeddedIconCount(filePath) <= 0) return "";

            IntPtr[] large = new IntPtr[1];
            IntPtr[] small = new IntPtr[1];
            try {
                uint count = ExtractIconEx(filePath, iconIndex, large, small, 1);
                IntPtr hIcon = large[0] != IntPtr.Zero ? large[0] : small[0];
                if (count > 0 && hIcon != IntPtr.Zero) {
                    using (var ico = Icon.FromHandle(hIcon))
                    using (var bmp = ico.ToBitmap())
                    using (var ms = new MemoryStream()) {
                        bmp.Save(ms, ImageFormat.Png);
                        byte[] bytes = ms.ToArray();
                        if (bytes.Length > 0 && bytes.Length <= 524288) {
                            return "data:image/png;base64," + Convert.ToBase64String(bytes);
                        }
                    }
                }
            } finally {
                if (large[0] != IntPtr.Zero) try { DestroyIcon(large[0]); } catch { }
                if (small[0] != IntPtr.Zero) try { DestroyIcon(small[0]); } catch { }
            }
        } catch { }
        return "";
    }

    private static List<string> BuildGenericCandidates(string appName, string appId) {
        var candidates = new List<string>();
        var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        Action<string> push = (val) => {
            string clean = (val ?? "").Trim();
            if (clean.Length < 2) return;
            if (GenericAppWords.Contains(clean) || !seen.Add(clean)) return;
            candidates.Add(clean);
        };

        if (!string.IsNullOrWhiteSpace(appName) && !GenericAppWords.Contains(appName.Trim())) {
            string trimmed = appName.Trim();
            push(trimmed);
            push(Regex.Replace(trimmed, "\\s+", ""));
            push(Regex.Replace(trimmed, "[^a-zA-Z0-9\\u00C0-\\u024F\\u0400-\\u04FF]+", ""));
            foreach (string w in Regex.Split(trimmed, "[\\s._\\-–—:|/\\\\()]+")) {
                if (w.Length >= 4) push(w);
            }
        }

        if (!string.IsNullOrWhiteSpace(appId)) {
            string noExt = Regex.Replace(appId.Trim(), "\\.exe$", "", RegexOptions.IgnoreCase);
            string cleaned = Regex.Replace(noExt, "^electron\\.app\\.", "", RegexOptions.IgnoreCase);
            if (cleaned.Length > 0 && !cleaned.Contains("!") && !cleaned.Contains("\\") && !cleaned.Contains("/")) {
                push(cleaned);
            }
            string[] parts = noExt.Split(new[] { '!', '\\', '/', '.' }, StringSplitOptions.RemoveEmptyEntries);
            if (parts.Length > 0) push(parts[parts.Length - 1]);
            for (int i = parts.Length - 2; i >= Math.Max(0, parts.Length - 4); i--) {
                string seg = parts[i].Trim();
                if (seg.Length >= 4 && !Regex.IsMatch(seg, "^(users|appdata|local|roaming|program files|program files \\(x86\\)|programdata|windows|system32|bin|winui3apps)$", RegexOptions.IgnoreCase)) {
                    push(seg);
                }
            }
        }
        return candidates;
    }

    private static string ResolveRegistryAumidLogo(string appId, List<string> candidates) {
        RegistryKey[] roots = new[] { Registry.CurrentUser, Registry.LocalMachine };
        foreach (var root in roots) {
            try {
                using (var baseKey = root.OpenSubKey(@"Software\Classes\AppUserModelId")) {
                    if (baseKey == null) continue;
                    if (!string.IsNullOrEmpty(appId)) {
                        using (var direct = baseKey.OpenSubKey(appId)) {
                            if (direct != null) {
                                string iconUri = Convert.ToString(direct.GetValue("IconUri")) ?? "";
                                string data = ExtractRealIconDataUri(iconUri);
                                if (data.Length > 0) return data;
                            }
                        }
                    }
                    foreach (string subName in baseKey.GetSubKeyNames()) {
                        try {
                            using (var sub = baseKey.OpenSubKey(subName)) {
                                if (sub == null) continue;
                                string iconUri = Convert.ToString(sub.GetValue("IconUri")) ?? "";
                                if (iconUri.Length == 0) continue;
                                string dn = (Convert.ToString(sub.GetValue("DisplayName")) ?? "").Trim();
                                bool matched = !string.IsNullOrEmpty(appId) && string.Equals(subName, appId, StringComparison.OrdinalIgnoreCase);
                                if (!matched && dn.Length > 0) {
                                    string dnLow = dn.ToLowerInvariant();
                                    for (int i = 0; i < candidates.Count; i++) {
                                        string low = candidates[i].ToLowerInvariant();
                                        if (dnLow == low || (low.Length >= 4 && dnLow.Contains(low))) {
                                            matched = true;
                                            break;
                                        }
                                    }
                                }
                                if (matched) {
                                    string data = ExtractRealIconDataUri(iconUri);
                                    if (data.Length > 0) return data;
                                }
                            }
                        } catch { }
                    }
                }
            } catch { }
        }
        return "";
    }

    private static string FindBestIconExeInDir(string dir, List<string> candidates) {
        if (string.IsNullOrEmpty(dir) || !Directory.Exists(dir)) return "";
        try {
            string bestPath = "";
            int bestScore = -1;
            foreach (string exe in Directory.GetFiles(dir, "*.exe")) {
                string fileName = Path.GetFileName(exe);
                if (IgnoreExePattern.IsMatch(fileName)) continue;
                if (GetEmbeddedIconCount(exe) <= 0) continue;
                string stem = Path.GetFileNameWithoutExtension(exe).ToLowerInvariant();
                int score = 10;
                for (int i = 0; i < candidates.Count; i++) {
                    string low = candidates[i].ToLowerInvariant();
                    if (stem == low) score = Math.Max(score, 500 - i * 10);
                    else if (low.Length >= 4 && stem.StartsWith(low)) score = Math.Max(score, 300 - i * 10 - (stem.Length - low.Length));
                    else if (low.Length >= 4 && stem.Contains(low)) score = Math.Max(score, 200 - i * 10 - (stem.Length - low.Length));
                }
                if (score > bestScore) {
                    bestScore = score;
                    bestPath = exe;
                }
            }
            return bestPath;
        } catch {
            return "";
        }
    }

    private static string GetNotificationProcessLogoDataUri(string appName, string appId) {
        try {
            string cacheKey = ((appId ?? "") + "|" + (appName ?? "")).ToLowerInvariant().Trim();
            if (cacheKey.Length == 0 || cacheKey == "|") return "";
            string cached;
            if (ProcessLogoCache.TryGetValue(cacheKey, out cached)) return cached;

            var candidates = BuildGenericCandidates(appName, appId);
            string dataUri = ResolveRegistryAumidLogo(appId, candidates);

            if (dataUri.Length == 0 && candidates.Count > 0) {
                var scored = new List<KeyValuePair<int, string>>();
                var procs = Process.GetProcesses();
                try {
                    for (int p = 0; p < procs.Length; p++) {
                        try {
                            var proc = procs[p];
                            string pname = (proc.ProcessName ?? "").ToLowerInvariant();
                            if (pname.Length == 0) continue;
                            string wtitle = "";
                            try { wtitle = (proc.MainWindowTitle ?? "").ToLowerInvariant(); } catch { }
                            int best = 0;
                            for (int c = 0; c < candidates.Count; c++) {
                                string lowCand = candidates[c].ToLowerInvariant();
                                int boost = Math.Max(0, 30 - c * 5);
                                if (pname == lowCand) {
                                    best = Math.Max(best, 520 + boost);
                                } else if (lowCand.Length >= 4 && pname.StartsWith(lowCand)) {
                                    best = Math.Max(best, 320 + boost - Math.Min(80, pname.Length - lowCand.Length));
                                } else if (lowCand.Length >= 4 && pname.Contains(lowCand)) {
                                    best = Math.Max(best, 220 + boost - Math.Min(80, pname.Length - lowCand.Length));
                                } else if (wtitle.Length > 0 && lowCand.Length >= 4 && wtitle.Contains(lowCand)) {
                                    best = Math.Max(best, 120 + boost);
                                }
                            }
                            if (best <= 0) continue;
                            if (wtitle.Length > 0) best += 25;
                            bool denied;
                            string path = WinWindowHelper.GetProcessImagePath((uint)proc.Id, out denied);
                            if (!string.IsNullOrEmpty(path) && File.Exists(path)) {
                                scored.Add(new KeyValuePair<int, string>(best, path));
                            }
                        } catch { }
                    }
                } finally {
                    for (int p = 0; p < procs.Length; p++) {
                        try { procs[p].Dispose(); } catch { }
                    }
                }

                scored.Sort((a, b) => b.Key.CompareTo(a.Key));
                var triedPaths = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
                for (int i = 0; i < scored.Count && dataUri.Length == 0; i++) {
                    string exePath = scored[i].Value;
                    if (!triedPaths.Add(exePath)) continue;
                    dataUri = ExtractRealIconDataUri(exePath);
                    if (dataUri.Length > 0) break;

                    // Helper/child process without an embedded icon: check same & parent directory for the main app executable.
                    string dir = Path.GetDirectoryName(exePath);
                    string sibExe = FindBestIconExeInDir(dir, candidates);
                    if (sibExe.Length > 0 && triedPaths.Add(sibExe)) {
                        dataUri = ExtractRealIconDataUri(sibExe);
                        if (dataUri.Length > 0) break;
                    }
                    string parentDir = !string.IsNullOrEmpty(dir) ? Path.GetDirectoryName(dir) : "";
                    string parentExe = FindBestIconExeInDir(parentDir, candidates);
                    if (parentExe.Length > 0 && triedPaths.Add(parentExe)) {
                        dataUri = ExtractRealIconDataUri(parentExe);
                        if (dataUri.Length > 0) break;
                    }
                }
            }

            if (ProcessLogoCache.Count >= MAX_LOGO_CACHE && ProcessLogoOrder.Count > 0) {
                string oldest = ProcessLogoOrder.Dequeue();
                ProcessLogoCache.Remove(oldest);
            }
            ProcessLogoCache[cacheKey] = dataUri;
            ProcessLogoOrder.Enqueue(cacheKey);
            return dataUri;
        } catch {
            return "";
        }
    }

    private static void HandleCommand(string line) {
        if (string.IsNullOrEmpty(line)) return;
        Match m;
        if ((m = Regex.Match(line, "^set-volume:(\\d+)$")).Success) {
            int targetVol = int.Parse(m.Groups[1].Value, CultureInfo.InvariantCulture);
            if (WinAudioHelper.SetVolume(targetVol)) {
                bool muted;
                int v = WinAudioHelper.GetVolume(out muted);
                LastVol = v >= 0 ? v : Math.Max(0, Math.Min(100, targetVol));
                LastMuted = v >= 0 ? muted : (LastVol <= 0);
            }
        } else if ((m = Regex.Match(line, "^set-brightness:(\\d+)$")).Success) {
            int targetBri = Math.Max(0, Math.Min(100, int.Parse(m.Groups[1].Value, CultureInfo.InvariantCulture)));
            if (WinBrightnessHelper.SetBrightness(targetBri)) {
                LastBrightness = targetBri;
                WinBrightnessHelper.ConsumeBrightnessEvent();
            }
        } else if ((m = Regex.Match(line, "^set-mute:(true|false)$")).Success) {
            bool targetMute = m.Groups[1].Value == "true";
            if (WinAudioHelper.SetMuted(targetMute)) {
                bool muted;
                int v = WinAudioHelper.GetVolume(out muted);
                if (v >= 0) { LastVol = v; LastMuted = muted; }
                else { LastMuted = targetMute; }
            }
        } else if (line == "query-audio") {
            bool muted;
            int v = WinAudioHelper.GetVolume(out muted);
            if (v >= 0) {
                LastVol = v;
                LastMuted = muted;
                var sb = new StringBuilder(64);
                sb.Append('{');
                JsonUtil.AppendKvString(sb, "event", "init-audio", false);
                JsonUtil.AppendKvLong(sb, "volume", v, true);
                JsonUtil.AppendKvBool(sb, "muted", muted, true);
                sb.Append('}');
                Emit(sb.ToString());
            }
        } else if (line == "peek-start") {
            BedoPeekModule.Start(Emit);
        } else if (line == "peek-stop") {
            BedoPeekModule.Stop();
        } else if (line == "mic-key") {
            AsusMicOsd.OnMicKey();
        } else if (line == "osd-start") {
            BedoOsdSuppressorModule.Start(Emit);
        } else if (line == "osd-stop") {
            BedoOsdSuppressorModule.Stop();
        } else if (line == "toggle-mute") {
            if (WinAudioHelper.ToggleMute()) {
                bool muted;
                int v = WinAudioHelper.GetVolume(out muted);
                if (v >= 0) { LastVol = v; LastMuted = muted; }
            }
        } else if ((m = Regex.Match(line, "^set-mic-mute:(true|false)$")).Success) {
            bool targetMic = m.Groups[1].Value == "true";
            if (WinAudioHelper.SetMicMuted(targetMic)) {
                LastMicMuted = targetMic;
                LastMicInit = true;
                var sb = new StringBuilder(48);
                sb.Append('{');
                JsonUtil.AppendKvString(sb, "event", "mic-mute", false);
                JsonUtil.AppendKvBool(sb, "muted", targetMic, true);
                sb.Append('}');
                Emit(sb.ToString());
            }
        } else if ((m = Regex.Match(line, "^media-cmd:(\\d+):([a-zA-Z]+):([^:]*):(.*)$")).Success) {
            Interlocked.Decrement(ref PendingMediaCmdCount);
            int seq = int.Parse(m.Groups[1].Value, CultureInfo.InvariantCulture);
            string action = m.Groups[2].Value;
            double pos = -1.0;
            if (!string.IsNullOrWhiteSpace(m.Groups[3].Value)) {
                double.TryParse(m.Groups[3].Value, NumberStyles.Float, CultureInfo.InvariantCulture, out pos);
            }
            string src = m.Groups[4].Value;
            InvokeFastMediaCommand(seq, action, pos, src, false);
        } else if ((m = Regex.Match(line, "^media-status:(\\d+):(0|1):(.*)$")).Success) {
            int seq = int.Parse(m.Groups[1].Value, CultureInfo.InvariantCulture);
            bool forceThumb = m.Groups[2].Value == "1";
            string src = m.Groups[3].Value;
            InvokeFastMediaCommand(seq, "status", -1.0, src, forceThumb);
        } else if ((m = Regex.Match(line, "^notif-com:(\\d+):(.*)$")).Success) {
            int seq = int.Parse(m.Groups[1].Value, CultureInfo.InvariantCulture);
            BedoNotificationActivatorModule.HandleComCommand(seq, m.Groups[2].Value, Emit);
        } else if ((m = Regex.Match(line, "^notif-ac:(\\d+):(.*)$")).Success) {
            int seq = int.Parse(m.Groups[1].Value, CultureInfo.InvariantCulture);
            BedoNotificationActivatorModule.HandleActionCenterCommand(seq, m.Groups[2].Value, Emit);
        } else if ((m = Regex.Match(line, "^notif-raise:(\\d+):(.*)$")).Success) {
            int seq = int.Parse(m.Groups[1].Value, CultureInfo.InvariantCulture);
            BedoNotificationActivatorModule.HandleRaiseAppCommand(seq, m.Groups[2].Value, Emit);
        } else if ((m = Regex.Match(line, "^overlay-hwnd:(-?\\d+)$")).Success) {
            long parsed;
            if (long.TryParse(m.Groups[1].Value, NumberStyles.Integer, CultureInfo.InvariantCulture, out parsed)) {
                OverlayHwnd = parsed;
                WinWindowHelper.EnforceFramelessOverlay(OverlayHwnd, true);
            }
        } else if (line == "enforce-frameless") {
            if (OverlayHwnd != 0) WinWindowHelper.EnforceFramelessOverlay(OverlayHwnd, true);
        } else if (line == "refresh-watchers") {
            MediaManager = null;
            LastMediaSig = "";
            LastAccessCheck = DateTimeOffset.MinValue;
            LastReadySignal = DateTimeOffset.MinValue;
            WinAudioHelper.InvalidateAudioEndpoint();
            WinBrightnessHelper.Reset();
            LastVol = -1;
            LastMicInit = false;
            if (OverlayHwnd != 0) WinWindowHelper.EnforceFramelessOverlay(OverlayHwnd, true);
            int refreshedBri = WinBrightnessHelper.QueryCurrentBrightnessOnce();
            if (refreshedBri >= 0) {
                LastBrightness = refreshedBri;
                WinBrightnessHelper.StartEventWatcher();
            }
        }
    }

    private static void PruneSeenNotifications(IReadOnlyList<UserNotification> notifs, long nowMs) {
        if (SeenNotifIds.Count <= 400) return;
        var nextSeen = new Dictionary<string, long>();
        for (int i = 0; i < notifs.Count; i++) {
            nextSeen[notifs[i].Id.ToString(CultureInfo.InvariantCulture)] = nowMs;
        }
        var kept = new List<KeyValuePair<string, long>>();
        foreach (var kv in SeenNotifIds) {
            if (nextSeen.ContainsKey(kv.Key)) continue;
            if (nowMs - kv.Value < 86400000L) kept.Add(kv);
        }
        kept.Sort((a, b) => b.Value.CompareTo(a.Value));
        int take = Math.Min(250, kept.Count);
        for (int i = 0; i < take; i++) {
            nextSeen[kept[i].Key] = kept[i].Value;
        }
        SeenNotifIds.Clear();
        foreach (var kv in nextSeen) SeenNotifIds[kv.Key] = kv.Value;
    }

    private static void PollNotifications(DateTimeOffset now, ref DateTimeOffset lastNotifPoll) {
        if ((now - LastAccessCheck).TotalSeconds >= 5 || now < LastAccessCheck) {
            LastAccessCheck = now;
            try {
                NotifListener = UserNotificationListener.Current;
                if (NotifListener.GetAccessStatus() != UserNotificationListenerAccessStatus.Allowed)
                    NotifListener = null;
            } catch { NotifListener = null; }
            if (NotifListener == null) {
                try { if (PendingNotifOp != null) PendingNotifOp.Cancel(); } catch { }
                PendingNotifOp = null;
                NotificationsInitialized = false;
                ReportListener(false, now);
            }
        }
        if (NotifListener == null) return;
        int pollMs = GameModeActive ? 750 : 450;
        IReadOnlyList<UserNotification> notifs = null;

        if (PendingNotifOp == null) {
            if ((now - lastNotifPoll).TotalMilliseconds >= pollMs) {
                lastNotifPoll = now;
                try {
                    PendingNotifOp = NotifListener.GetNotificationsAsync(NotificationKinds.Toast);
                } catch {
                    PendingNotifOp = null;
                    ReportListener(false, now);
                }
            }
        } else if (PendingNotifOp.Status == AsyncStatus.Started && (now - lastNotifPoll).TotalSeconds > 8) {
            try { PendingNotifOp.Cancel(); } catch { }
            PendingNotifOp = null;
            ReportListener(false, now);
        } else if (PendingNotifOp.Status != AsyncStatus.Started) {
            try {
                if (PendingNotifOp.Status == AsyncStatus.Completed) {
                    notifs = PendingNotifOp.GetResults();
                }
            } catch { }
            try { PendingNotifOp.Close(); } catch { }
            PendingNotifOp = null;
            ReportListener(notifs != null, now);
        }

        if (notifs == null) return;
        long nowMs = now.ToUnixTimeMilliseconds();
        PruneSeenNotifications(notifs, nowMs);

        for (int i = 0; i < notifs.Count; i++) {
            var n = notifs[i];
            string nid;
            try { nid = n.Id.ToString(CultureInfo.InvariantCulture); } catch { continue; }
            if (SeenNotifIds.ContainsKey(nid)) continue;
            SeenNotifIds[nid] = nowMs;

            bool hasCreationTime = false;
            long createdAtMs = 0;
            double ageSec = 0.0;
            bool isNewSinceStart = false;
            try {
                var ct = n.CreationTime;
                createdAtMs = ct.ToUnixTimeMilliseconds();
                ageSec = (now - ct).TotalSeconds;
                isNewSinceStart = ct >= WatcherStartedAt.AddSeconds(-2);
                hasCreationTime = true;
            } catch { }

            bool isFresh = !hasCreationTime || ageSec <= 90.0;
            bool withinStartup = (now - WatcherStartedAt).TotalSeconds < 15.0;
            bool allowEmit = (!NotificationsInitialized || (withinStartup && hasCreationTime))
                ? (isNewSinceStart && isFresh)
                : isFresh;

            if (!allowEmit) continue;

            string appName = "Windows";
            string appId = "";
            AppInfo appInfo = null;
            try { appInfo = n.AppInfo; } catch { }
            if (appInfo != null) {
                try { appName = appInfo.DisplayInfo.DisplayName ?? "Windows"; } catch { }
                try { appId = appInfo.AppUserModelId ?? ""; } catch { }
            }
            string appLogo = GetNotificationAppLogoDataUri(appInfo);

            string titleTxt = "";
            string bodyTxt = "";
            try {
                var binding = n.Notification.Visual.GetBinding("ToastGeneric");
                if (binding != null) {
                    var els = binding.GetTextElements();
                    if (els != null && els.Count >= 1) titleTxt = els[0].Text ?? "";
                    if (els != null && els.Count >= 2) {
                        var bodyParts = new List<string>(els.Count - 1);
                        for (int t = 1; t < els.Count; t++) {
                            bodyParts.Add(els[t].Text ?? "");
                        }
                        bodyTxt = string.Join("\n", bodyParts);
                    }
                }
            } catch { }

            if (appLogo.Length == 0) {
                appLogo = GetNotificationProcessLogoDataUri(appName, appId);
            }

            if (titleTxt.Length > 0 || bodyTxt.Length > 0) {
                var sb = new StringBuilder(256 + appLogo.Length);
                sb.Append('{');
                JsonUtil.AppendKvString(sb, "event", "notification", false);
                JsonUtil.AppendKvString(sb, "id", nid, true);
                JsonUtil.AppendKvString(sb, "app", appName, true);
                JsonUtil.AppendKvString(sb, "appId", appId, true);
                JsonUtil.AppendKvString(sb, "logo", appLogo, true);
                JsonUtil.AppendKvString(sb, "title", titleTxt.Length > 0 ? titleTxt : appName, true);
                JsonUtil.AppendKvString(sb, "body", bodyTxt, true);
                JsonUtil.AppendKvLong(sb, "createdAt", createdAtMs, true);
                sb.Append('}');
                Emit(sb.ToString());
            }
        }
        NotificationsInitialized = true;
    }

    private static void PollMedia(DateTimeOffset now) {
        int mediaPollMs = HasActiveMediaSessions ? 350 : 1000;
        if (GameModeActive || MediaManager == null || (now - LastMediaPoll).TotalMilliseconds < mediaPollMs) return;
        LastMediaPoll = now;
        try {
            var allSessions = MediaManager.GetSessions();
            HasActiveMediaSessions = allSessions != null && allSessions.Count > 0;
            var curSess = SelectPreferredMediaSession(allSessions, MediaManager, LastMediaSourceApp);
            string sig = "none";
            GlobalSystemMediaTransportControlsSessionTimelineProperties tl = null;
            string st = "";
            if (curSess != null) {
                HasActiveMediaSessions = true;
                var pb = curSess.GetPlaybackInfo();
                st = pb != null ? pb.PlaybackStatus.ToString() : "";
                if (st != "Closed" && st != "Stopped") {
                    tl = curSess.GetTimelineProperties();
                    sig = (curSess.SourceAppUserModelId ?? "") + "|" + st + "|" + tl.EndTime.TotalSeconds.ToString(CultureInfo.InvariantCulture);
                }
            }
            if (sig != LastMediaSig) {
                if (LastMediaSig.Length > 0) {
                    Emit("{\"event\":\"media-changed\"}");
                }
                LastMediaSig = sig;
                if (sig == "none" || tl == null) {
                    LastMediaSourceApp = "";
                    LastMediaTitle = "";
                    LastMediaArtist = "";
                    LastThumbSig = "";
                    LastMediaPos = -1.0;
                    LastMediaPosAt = DateTimeOffset.MinValue;
                } else {
                    LastMediaSourceApp = curSess.SourceAppUserModelId ?? "";
                    var nowUtc = DateTimeOffset.UtcNow;
                    double posSec, endSec;
                    GetMediaTimelinePosition(tl, st == "Playing", nowUtc, out posSec, out endSec);
                    LastMediaPos = posSec;
                    LastMediaPosAt = nowUtc;
                }
            } else if (sig != "none" && tl != null && curSess != null) {
                bool titleSwapped = false;
                if ((now - LastMediaPropsCheck).TotalMilliseconds >= 850) {
                    LastMediaPropsCheck = now;
                    try {
                        GlobalSystemMediaTransportControlsSessionMediaProperties pollProps;
                        if (WinRtAsync.TryWait(curSess.TryGetMediaPropertiesAsync(), 120, out pollProps) && pollProps != null) {
                            string pt = pollProps.Title ?? "";
                            string pa = pollProps.Artist ?? "";
                            if (!string.IsNullOrWhiteSpace(pt) &&
                                (!string.Equals(pt, LastMediaTitle, StringComparison.Ordinal) ||
                                 !string.Equals(pa, LastMediaArtist, StringComparison.Ordinal))) {
                                titleSwapped = true;
                            }
                        }
                    } catch { }
                }

                var nowUtc = DateTimeOffset.UtcNow;
                bool isNowPlaying = st == "Playing";
                double curPos, endSec;
                GetMediaTimelinePosition(tl, isNowPlaying, nowUtc, out curPos, out endSec);
                if (titleSwapped) {
                    Emit("{\"event\":\"media-changed\"}");
                    LastMediaPos = curPos;
                    LastMediaPosAt = nowUtc;
                } else if (LastMediaPos >= 0 && LastMediaPosAt != DateTimeOffset.MinValue) {
                    double expectedPos = isNowPlaying ? LastMediaPos + (nowUtc - LastMediaPosAt).TotalSeconds : LastMediaPos;
                    if (curPos < 2.5 && expectedPos > 4.0) {
                        Emit("{\"event\":\"media-changed\"}");
                        LastMediaPos = curPos;
                        LastMediaPosAt = nowUtc;
                    } else if (Math.Abs(curPos - expectedPos) >= 0.35) {
                        var sb = new StringBuilder(160);
                        sb.Append('{');
                        JsonUtil.AppendKvString(sb, "event", "media-timeline", false);
                        JsonUtil.AppendKvDouble(sb, "position", curPos, true);
                        JsonUtil.AppendKvDouble(sb, "duration", endSec, true);
                        JsonUtil.AppendKvLong(sb, "positionUpdatedAt", nowUtc.ToUnixTimeMilliseconds(), true);
                        JsonUtil.AppendKvString(sb, "sourceApp", curSess.SourceAppUserModelId ?? "", true);
                        JsonUtil.AppendKvBool(sb, "isPlaying", isNowPlaying, true);
                        sb.Append('}');
                        Emit(sb.ToString());
                        LastMediaPos = curPos;
                        LastMediaPosAt = nowUtc;
                    }
                } else {
                    LastMediaPos = curPos;
                    LastMediaPosAt = nowUtc;
                }
            }
        } catch { }
    }

    private static void StartStdinReader() {
        var readerThread = new Thread(() => {
            try {
                using (var sr = new StreamReader(Console.OpenStandardInput(), new UTF8Encoding(false))) {
                    string line;
                    while ((line = sr.ReadLine()) != null) {
                        string trimmed = line.Trim();
                        if (trimmed.Length > 0) {
                            if (trimmed.StartsWith("media-cmd:", StringComparison.Ordinal)) {
                                Interlocked.Increment(ref PendingMediaCmdCount);
                            }
                            CommandQueue.Enqueue(trimmed);
                            WakeEvent.Set();
                        }
                    }
                }
            } catch { }
            StdinClosed = true;
            WakeEvent.Set();
        });
        readerThread.IsBackground = true;
        readerThread.Name = "StdinReader";
        readerThread.Start();
    }

    [STAThread]
    static int Main(string[] args) {
        Utf8Out = new StreamWriter(Console.OpenStandardOutput(), new UTF8Encoding(false)) { AutoFlush = true };

        for (int i = 0; i < args.Length; i++) {
            if (string.Equals(args[i], "-ElectronPid", StringComparison.OrdinalIgnoreCase) && i + 1 < args.Length) {
                int.TryParse(args[i + 1], NumberStyles.Integer, CultureInfo.InvariantCulture, out ElectronPid);
                i++;
            } else if (string.Equals(args[i], "-OverlayHwnd", StringComparison.OrdinalIgnoreCase) && i + 1 < args.Length) {
                long.TryParse(args[i + 1], NumberStyles.Integer, CultureInfo.InvariantCulture, out OverlayHwnd);
                i++;
            }
        }

        if (OverlayHwnd != 0) {
            WinWindowHelper.EnforceFramelessOverlay(OverlayHwnd, true);
        }

        EnsureMediaManager(1500);

        int initBri = WinBrightnessHelper.QueryCurrentBrightnessOnce();
        if (initBri >= 0) {
            LastBrightness = initBri;
            WinBrightnessHelper.StartEventWatcher();
        }

        GHelperFallbackBridge ghelperBridge = new GHelperFallbackBridge(Emit);
        ghelperBridge.TryStart();

        StartStdinReader();

        DateTimeOffset lastVolumePoll = DateTimeOffset.MinValue;
        DateTimeOffset lastMicPoll = DateTimeOffset.MinValue;
        DateTimeOffset lastGameModePoll = DateTimeOffset.MinValue;
        DateTimeOffset lastParentCheck = DateTimeOffset.MinValue;
        DateTimeOffset lastNotifPoll = DateTimeOffset.MinValue;
        DateTimeOffset lastPeriodicGc = DateTimeOffset.Now;

        // One-shot startup compaction (never calls EmptyWorkingSet)
        GC.Collect(1, GCCollectionMode.Optimized);

        try {
            while (true) {
                string cmd;
                while (CommandQueue.TryDequeue(out cmd)) {
                    try { HandleCommand(cmd); } catch { }
                }

                if (StdinClosed) break;

                var now = DateTimeOffset.Now;
                if (ElectronPid > 0 && (now - lastParentCheck).TotalMilliseconds >= 2500) {
                    lastParentCheck = now;
                    if (!WinWindowHelper.IsParentProcessAlive(ElectronPid)) break;
                }

                if ((now - lastGameModePoll).TotalMilliseconds >= 500) {
                    lastGameModePoll = now;
                    if (OverlayHwnd != 0) WinWindowHelper.EnforceFramelessOverlay(OverlayHwnd, false);
                    bool isFullscreen = WinWindowHelper.IsFullscreenGame(ElectronPid);
                    if (isFullscreen != GameModeActive) {
                        GameModeActive = isFullscreen;
                        var sb = new StringBuilder(48);
                        sb.Append('{');
                        JsonUtil.AppendKvString(sb, "event", "game-mode", false);
                        JsonUtil.AppendKvBool(sb, "active", GameModeActive, true);
                        sb.Append('}');
                        Emit(sb.ToString());
                    }
                    string fgApp, fgCat;
                    WinWindowHelper.GetForegroundAppContext(ElectronPid, out fgApp, out fgCat);
                    if (fgApp != LastAppName || fgCat != LastAppCategory) {
                        LastAppName = fgApp;
                        LastAppCategory = fgCat;
                        var sb = new StringBuilder(96);
                        sb.Append('{');
                        JsonUtil.AppendKvString(sb, "event", "app-context", false);
                        JsonUtil.AppendKvString(sb, "app", fgApp, true);
                        JsonUtil.AppendKvString(sb, "category", fgCat, true);
                        sb.Append('}');
                        Emit(sb.ToString());
                    }
                }

                PollMedia(now);

                if ((now - lastVolumePoll).TotalMilliseconds >= (LastVol < 0 ? 1500 : 100)) {
                    lastVolumePoll = now;
                    bool muted;
                    int vol = WinAudioHelper.GetVolume(out muted);
                    if (vol >= 0) {
                        if (LastVol < 0) {
                            LastVol = vol;
                            LastMuted = muted;
                            var sb = new StringBuilder(64);
                            sb.Append('{');
                            JsonUtil.AppendKvString(sb, "event", "init-audio", false);
                            JsonUtil.AppendKvLong(sb, "volume", vol, true);
                            JsonUtil.AppendKvBool(sb, "muted", muted, true);
                            sb.Append('}');
                            Emit(sb.ToString());
                        } else if (vol != LastVol || muted != LastMuted) {
                            LastVol = vol;
                            LastMuted = muted;
                            var sb = new StringBuilder(64);
                            sb.Append('{');
                            JsonUtil.AppendKvString(sb, "event", "volume", false);
                            JsonUtil.AppendKvLong(sb, "value", vol, true);
                            JsonUtil.AppendKvBool(sb, "muted", muted, true);
                            sb.Append('}');
                            Emit(sb.ToString());
                        }
                    } else if (LastVol >= 0) {
                        LastVol = -1;
                        Emit("{\"event\":\"audio-unavailable\"}");
                    }
                }

                if ((now - lastMicPoll).TotalMilliseconds >= (LastMicInit ? 200 : 1500)) {
                    lastMicPoll = now;
                    bool micMuted;
                    if (WinAudioHelper.GetMicMuted(out micMuted) >= 0) {
                        if (!LastMicInit || micMuted != LastMicMuted) {
                            LastMicInit = true;
                            LastMicMuted = micMuted;
                            var sb = new StringBuilder(48);
                            sb.Append('{');
                            JsonUtil.AppendKvString(sb, "event", "mic-mute", false);
                            JsonUtil.AppendKvBool(sb, "muted", micMuted, true);
                            sb.Append('}');
                            Emit(sb.ToString());
                        }
                    } else { LastMicInit = false; }
                }

                int eventBri = WinBrightnessHelper.ConsumeBrightnessEvent();
                if (eventBri >= 0 && eventBri != LastBrightness) {
                    if (LastBrightness >= 0) {
                        var sb = new StringBuilder(48);
                        sb.Append('{');
                        JsonUtil.AppendKvString(sb, "event", "brightness", false);
                        JsonUtil.AppendKvLong(sb, "value", eventBri, true);
                        sb.Append('}');
                        Emit(sb.ToString());
                    }
                    LastBrightness = eventBri;
                }

                try { PollNotifications(now, ref lastNotifPoll); }
                catch { PendingNotifOp = null; ReportListener(false, now); }

                if (ghelperBridge.Active) ghelperBridge.Pump();

                // Periodically reclaim accumulated WinRT COM RCWs without blocking or trimming working set
                if (!GameModeActive && (now - lastPeriodicGc).TotalMilliseconds >= 60000) {
                    lastPeriodicGc = now;
                    GC.Collect(2, GCCollectionMode.Optimized, false);
                }

                int sleepMs = GameModeActive ? 150 : 110;
                WakeEvent.WaitOne(sleepMs);
            }
        } finally {
            try { BedoPeekModule.Stop(); } catch { }
            try { BedoOsdSuppressorModule.Stop(); } catch { }
            ghelperBridge.Dispose();
            WinBrightnessHelper.Reset();
            WinAudioHelper.InvalidateAudioEndpoint();
            WinWindowHelper.CloseParentHandle();
            if (PendingNotifOp != null) {
                try { PendingNotifOp.Close(); } catch { }
                PendingNotifOp = null;
            }
            try { Utf8Out.Flush(); } catch { }
        }
        return 0;
    }
}
