param(
    [string]$SourceApp = "",
    [string]$AppName = "",
    [string]$ProcessHint = "",
    [string]$Title = "",
    [string]$Artist = "",
    [string]$SiteHint = "",
    [int]$TargetPid = 0,
    [switch]$NotificationMode,
    [switch]$FocusOnly,
    [switch]$SkipIfAppForeground,
    [switch]$IsPlaying,
    [switch]$CheckOnly
)

[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

Import-Module (Join-Path $PSScriptRoot 'win-focus-tab-policy.psm1') -Force

Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;

public static class WinFocusHelper {
    public delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);

    [DllImport("user32.dll")] public static extern bool EnumWindows(EnumWindowsProc lpEnumFunc, IntPtr lParam);
    [DllImport("user32.dll")] public static extern bool EnumChildWindows(IntPtr hWndParent, EnumWindowsProc lpEnumFunc, IntPtr lParam);
    [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr hWnd);
    [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr hWnd);
    [DllImport("user32.dll")] public static extern bool IsZoomed(IntPtr hWnd);
    [DllImport("user32.dll")] public static extern bool GetWindowPlacement(IntPtr hWnd, ref WINDOWPLACEMENT lpwndpl);
    [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
    [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
    [DllImport("user32.dll")] public static extern bool BringWindowToTop(IntPtr hWnd);
    [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr hWnd, IntPtr hWndInsertAfter, int X, int Y, int cx, int cy, uint uFlags);
    [DllImport("user32.dll")] public static extern void SwitchToThisWindow(IntPtr hWnd, bool fAltTab);
    [DllImport("dwmapi.dll")] public static extern int DwmGetWindowAttribute(IntPtr hWnd, int dwAttribute, out int pvAttribute, int cbAttribute);
    [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] public static extern IntPtr GetWindow(IntPtr hWnd, uint uCmd);
    [DllImport("user32.dll")] public static extern IntPtr GetAncestor(IntPtr hWnd, uint gaFlags);
    [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hWnd, out RECT lpRect);
    [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowText(IntPtr hWnd, StringBuilder lpString, int nMaxCount);
    [DllImport("user32.dll")] public static extern int GetWindowTextLength(IntPtr hWnd);
    [DllImport("user32.dll")] public static extern int GetWindowLong(IntPtr hWnd, int nIndex);
    [DllImport("user32.dll")] public static extern bool AllowSetForegroundWindow(int dwProcessId);
    [DllImport("user32.dll")] public static extern bool AttachThreadInput(uint idAttach, uint idAttachTo, bool fAttach);
    [DllImport("kernel32.dll")] public static extern uint GetCurrentThreadId();
    [DllImport("user32.dll")] public static extern bool SetProcessDpiAwarenessContext(IntPtr value);
    [DllImport("user32.dll")] public static extern bool GetCursorPos(out POINT lpPoint);
    [DllImport("user32.dll")] public static extern bool SetCursorPos(int X, int Y);
    [DllImport("user32.dll")] public static extern IntPtr WindowFromPoint(POINT Point);
    [DllImport("user32.dll")] public static extern uint MapVirtualKey(uint uCode, uint uMapType);
    [DllImport("user32.dll", SetLastError = true)] public static extern uint SendInput(uint nInputs, INPUT[] pInputs, int cbSize);

    private const int SW_SHOWMAXIMIZED = 3;
    private const int SW_SHOW = 5;
    private const int SW_RESTORE = 9;
    private const int WPF_RESTORETOMAXIMIZED = 0x0002;
    private const uint INPUT_MOUSE = 0;
    private const uint INPUT_KEYBOARD = 1;
    private const uint MOUSEEVENTF_LEFTDOWN = 0x0002;
    private const uint MOUSEEVENTF_LEFTUP = 0x0004;
    private const uint KEYEVENTF_EXTENDEDKEY = 0x0001;
    private const uint KEYEVENTF_KEYUP = 0x0002;
    private const ushort VK_CONTROL = 0x11;
    private const uint GA_ROOT = 2;

    [StructLayout(LayoutKind.Sequential)]
    public struct MOUSEINPUT {
        public int dx;
        public int dy;
        public uint mouseData;
        public uint dwFlags;
        public uint time;
        public IntPtr dwExtraInfo;
    }

    [StructLayout(LayoutKind.Sequential)]
    public struct KEYBDINPUT {
        public ushort wVk;
        public ushort wScan;
        public uint dwFlags;
        public uint time;
        public IntPtr dwExtraInfo;
    }

    [StructLayout(LayoutKind.Sequential)]
    public struct HARDWAREINPUT {
        public uint uMsg;
        public ushort wParamL;
        public ushort wParamH;
    }

    [StructLayout(LayoutKind.Explicit)]
    public struct InputUnion {
        [FieldOffset(0)] public MOUSEINPUT mi;
        [FieldOffset(0)] public KEYBDINPUT ki;
        [FieldOffset(0)] public HARDWAREINPUT hi;
    }

    [StructLayout(LayoutKind.Sequential)]
    public struct INPUT {
        public uint type;
        public InputUnion u;
    }

    public static void EnableDpiAwareness() {
        try { SetProcessDpiAwarenessContext(new IntPtr(-4)); } catch {}
    }

    public static string GetWindowTitle(IntPtr hWnd) {
        if (hWnd == IntPtr.Zero) return string.Empty;
        int len = GetWindowTextLength(hWnd);
        if (len <= 0) return string.Empty;
        var sb = new StringBuilder(len + 1);
        GetWindowText(hWnd, sb, sb.Capacity);
        return sb.ToString();
    }

    private static INPUT MakeKeyInput(ushort vk, bool keyUp, bool isExtended) {
        uint flags = 0;
        if (isExtended) flags |= KEYEVENTF_EXTENDEDKEY;
        if (keyUp) flags |= KEYEVENTF_KEYUP;
        return new INPUT {
            type = INPUT_KEYBOARD,
            u = new InputUnion {
                ki = new KEYBDINPUT {
                    wVk = vk,
                    wScan = (ushort)MapVirtualKey(vk, 0),
                    dwFlags = flags,
                    time = 0,
                    dwExtraInfo = IntPtr.Zero
                }
            }
        };
    }

    public static bool SendCtrlKey(ushort vk, bool isExtended) {
        int cbSize = Marshal.SizeOf(typeof(INPUT));
        bool sentCtrlDown = false;
        try {
            var ctrlDown = new INPUT[] { MakeKeyInput(VK_CONTROL, false, false) };
            sentCtrlDown = SendInput(1, ctrlDown, cbSize) == 1;
            System.Threading.Thread.Sleep(12);
            var keyDown = new INPUT[] { MakeKeyInput(vk, false, isExtended) };
            bool sentKeyDown = SendInput(1, keyDown, cbSize) == 1;
            System.Threading.Thread.Sleep(12);
            var keyUp = new INPUT[] { MakeKeyInput(vk, true, isExtended) };
            SendInput(1, keyUp, cbSize);
            System.Threading.Thread.Sleep(12);
            return sentCtrlDown && sentKeyDown;
        } finally {
            var ctrlUp = new INPUT[] { MakeKeyInput(VK_CONTROL, true, false) };
            SendInput(1, ctrlUp, cbSize);
        }
    }

    public static bool SafeClickPointForWindow(IntPtr targetHwnd, uint targetPid, int x, int y) {
        if (targetHwnd == IntPtr.Zero) return false;
        IntPtr hit = WindowFromPoint(new POINT { X = x, Y = y });
        if (hit == IntPtr.Zero) return false;
        uint hitPid = 0;
        GetWindowThreadProcessId(hit, out hitPid);
        IntPtr rootHit = GetAncestor(hit, GA_ROOT);
        if (rootHit != targetHwnd && (targetPid == 0 || hitPid != targetPid)) {
            return false;
        }

        POINT orig;
        bool hasOrig = GetCursorPos(out orig);
        int cbSize = Marshal.SizeOf(typeof(INPUT));
        try {
            if (!SetCursorPos(x, y)) return false;
            System.Threading.Thread.Sleep(8);
            var clicks = new INPUT[] {
                new INPUT {
                    type = INPUT_MOUSE,
                    u = new InputUnion {
                        mi = new MOUSEINPUT {
                            dx = 0,
                            dy = 0,
                            mouseData = 0,
                            dwFlags = MOUSEEVENTF_LEFTDOWN,
                            time = 0,
                            dwExtraInfo = IntPtr.Zero
                        }
                    }
                },
                new INPUT {
                    type = INPUT_MOUSE,
                    u = new InputUnion {
                        mi = new MOUSEINPUT {
                            dx = 0,
                            dy = 0,
                            mouseData = 0,
                            dwFlags = MOUSEEVENTF_LEFTUP,
                            time = 0,
                            dwExtraInfo = IntPtr.Zero
                        }
                    }
                }
            };
            uint sent = SendInput((uint)clicks.Length, clicks, cbSize);
            System.Threading.Thread.Sleep(15);
            return sent == clicks.Length;
        } finally {
            if (hasOrig) {
                try { SetCursorPos(orig.X, orig.Y); } catch {}
            }
        }
    }

    [StructLayout(LayoutKind.Sequential)]
    public struct POINT {
        public int X;
        public int Y;
    }

    [StructLayout(LayoutKind.Sequential)]
    public struct RECT {
        public int Left;
        public int Top;
        public int Right;
        public int Bottom;
    }

    [StructLayout(LayoutKind.Sequential)]
    public struct WINDOWPLACEMENT {
        public int length;
        public int flags;
        public int showCmd;
        public POINT ptMinPosition;
        public POINT ptMaxPosition;
        public RECT rcNormalPosition;
    }

    public class WinInfo {
        public IntPtr Hwnd;
        public uint Pid;
        public string Title;
        public bool IsTopmost;
        public bool IsToolWindow;
        public bool IsNoActivate;
        public bool HasOwner;
        public bool IsMinimized;
        public int Width;
        public int Height;
    }

    private static bool IsWindowCloaked(IntPtr hWnd) {
        try {
            int cloaked = 0;
            if (DwmGetWindowAttribute(hWnd, 14 /* DWMWA_CLOAKED */, out cloaked, 4) == 0) {
                return cloaked != 0;
            }
        } catch {}
        return false;
    }

    public static List<WinInfo> GetVisibleWindows() {
        var list = new List<WinInfo>();
        EnumWindows((hWnd, lParam) => {
            if (!IsWindowVisible(hWnd)) return true;
            int len = GetWindowTextLength(hWnd);
            if (len <= 0) return true;
            bool isMin = IsIconic(hWnd);
            // Skip DWM-cloaked ghost windows (e.g. UWP background host behind ApplicationFrameHost)
            if (!isMin && IsWindowCloaked(hWnd)) return true;
            RECT rect;
            int w = 0, h = 0;
            if (GetWindowRect(hWnd, out rect)) {
                w = rect.Right - rect.Left;
                h = rect.Bottom - rect.Top;
            }
            if (!isMin && (w < 120 || h < 80)) return true;
            var sb = new StringBuilder(len + 1);
            GetWindowText(hWnd, sb, sb.Capacity);
            uint pid;
            GetWindowThreadProcessId(hWnd, out pid);
            int exStyle = GetWindowLong(hWnd, -20);
            IntPtr owner = GetWindow(hWnd, 4); // GW_OWNER
            list.Add(new WinInfo {
                Hwnd = hWnd,
                Pid = pid,
                Title = sb.ToString(),
                IsTopmost = (exStyle & 0x00000008) != 0,
                IsToolWindow = (exStyle & 0x00000080) != 0,
                IsNoActivate = (exStyle & 0x08000000) != 0,
                HasOwner = owner != IntPtr.Zero,
                IsMinimized = isMin,
                Width = w,
                Height = h
            });
            return true;
        }, IntPtr.Zero);
        return list;
    }

    public static List<uint> GetHostedChildPids(IntPtr parentHwnd, uint parentPid) {
        var pids = new List<uint>();
        EnumChildWindows(parentHwnd, (child, lp) => {
            uint cpid = 0;
            GetWindowThreadProcessId(child, out cpid);
            if (cpid != 0 && cpid != parentPid && !pids.Contains(cpid)) {
                pids.Add(cpid);
            }
            return true;
        }, IntPtr.Zero);
        return pids;
    }

    public static IntPtr GetTopNormalWindow(List<WinInfo> windows) {
        foreach (var w in windows) {
            if (!w.IsTopmost && !w.IsToolWindow && !w.IsNoActivate && !w.HasOwner && !w.IsMinimized) {
                return w.Hwnd;
            }
        }
        return IntPtr.Zero;
    }

    private static void RestoreIfMinimized(IntPtr hWnd) {
        if (!IsIconic(hWnd)) return;
        WINDOWPLACEMENT wp = new WINDOWPLACEMENT();
        wp.length = Marshal.SizeOf(typeof(WINDOWPLACEMENT));
        bool shouldMaximize = false;
        if (GetWindowPlacement(hWnd, ref wp)) {
            shouldMaximize = (wp.flags & WPF_RESTORETOMAXIMIZED) != 0;
        }
        ShowWindow(hWnd, shouldMaximize ? SW_SHOWMAXIMIZED : SW_RESTORE);
        System.Threading.Thread.Sleep(45);
    }

    public static bool FocusWindow(IntPtr hWnd) {
        if (hWnd == IntPtr.Zero) return false;
        try { AllowSetForegroundWindow(-1); } catch {}
        bool wasTopmost = (GetWindowLong(hWnd, -20) & 0x00000008) != 0;
        RestoreIfMinimized(hWnd);
        BringWindowToTop(hWnd);
        bool ok = SetForegroundWindow(hWnd);
        if (!ok || GetForegroundWindow() != hWnd) {
            IntPtr fg = GetForegroundWindow();
            uint curTid = GetCurrentThreadId();
            uint fgPid = 0;
            uint targetPid = 0;
            uint fgTid = fg != IntPtr.Zero ? GetWindowThreadProcessId(fg, out fgPid) : 0;
            uint targetTid = GetWindowThreadProcessId(hWnd, out targetPid);
            bool attachedFg = false;
            bool attachedTarget = false;
            try {
                if (fgTid != 0 && fgTid != curTid) {
                    attachedFg = AttachThreadInput(curTid, fgTid, true);
                }
                if (targetTid != 0 && targetTid != curTid && targetTid != fgTid) {
                    attachedTarget = AttachThreadInput(curTid, targetTid, true);
                }
                if (IsIconic(hWnd)) {
                    RestoreIfMinimized(hWnd);
                } else if (!IsWindowVisible(hWnd)) {
                    ShowWindow(hWnd, SW_SHOW);
                }
                // Raise window physically to top of normal Z-order even if Windows foreground lock resists
                if (!wasTopmost) {
                    SetWindowPos(hWnd, new IntPtr(-1), 0, 0, 0, 0, 0x0001u | 0x0002u | 0x0040u); // HWND_TOPMOST
                    SetWindowPos(hWnd, new IntPtr(-2), 0, 0, 0, 0, 0x0001u | 0x0002u | 0x0040u); // HWND_NOTOPMOST
                }
                BringWindowToTop(hWnd);
                SetForegroundWindow(hWnd);
                if (GetForegroundWindow() != hWnd && !IsIconic(hWnd)) {
                    SwitchToThisWindow(hWnd, true);
                }
            } finally {
                if (attachedTarget) AttachThreadInput(curTid, targetTid, false);
                if (attachedFg) AttachThreadInput(curTid, fgTid, false);
            }
            ok = GetForegroundWindow() == hWnd;
        }
        return ok;
    }
}
'@

function Add-UniqueCandidate([System.Collections.Generic.List[string]]$list, [string]$name) {
    if ([string]::IsNullOrWhiteSpace($name)) { return }
    $clean = $name.Trim() -replace '\.exe$', ''
    if ($clean.Length -lt 2) { return }
    if ($clean -match '^(app|microsoft|windows|electron|com|org|net|squirrel|desktop|update)$') { return }
    foreach ($existing in $list) {
        if ($existing.Equals($clean, [System.StringComparison]::OrdinalIgnoreCase)) { return }
    }
    $list.Add($clean)
}

function Get-CandidateProcessNames([string]$appId, [string]$displayAppName = "", [string]$procHint = "") {
    $names = [System.Collections.Generic.List[string]]::new()

    # 1. Exact executable resolved dynamically from Start Menu .lnk shortcut target / Squirrel --processStart
    if (-not [string]::IsNullOrWhiteSpace($procHint)) {
        Add-UniqueCandidate $names $procHint
    }

    $combined = ("$appId $displayAppName").Trim()
    if ([string]::IsNullOrWhiteSpace($combined)) { return ,$names }
    $lower = $combined.ToLowerInvariant()

    # 2. Only opaque Windows SMTC/AUMID IDs whose ID does not contain the actual binary name
    if ($lower -match '308046b0af4a39cb|0d797b6d') { Add-UniqueCandidate $names 'firefox' }
    if ($lower -match 'zunemusic') { Add-UniqueCandidate $names 'Microsoft.Media.Player' }
    if ($lower -match 'microsoftedge|msedge') { Add-UniqueCandidate $names 'msedge' }
    if ($lower -match 'yandex') { Add-UniqueCandidate $names 'browser' }

    # 3. Pure structural AUMID parsing (works for any Win32, Electron, Squirrel, or MSIX app)
    if ($appId -match '([^\\/:]+)\.exe$') {
        Add-UniqueCandidate $names $Matches[1]
    } elseif ($appId -match '(?i)^electron\.app\.([^\\/:!]+)$') {
        Add-UniqueCandidate $names $Matches[1]
    } elseif ($appId -match '(?i)^com\.squirrel\.([^.]+)\.([^.!]+)$') {
        Add-UniqueCandidate $names $Matches[2]
        Add-UniqueCandidate $names $Matches[1]
    } elseif ($appId -match '^([^!]+)!([^!]+)$') {
        $pkgPart = ($Matches[1] -split '_')[0]
        $entryPart = $Matches[2]
        Add-UniqueCandidate $names $entryPart
        $pkgSegments = $pkgPart -split '\.'
        if ($pkgSegments.Length -gt 0) {
            $tail = $pkgSegments[$pkgSegments.Length - 1]
            Add-UniqueCandidate $names $tail
            $stripped = $tail -replace '(?i)(Desktop|ForWindows|UWP|App)$', ''
            Add-UniqueCandidate $names $stripped
        }
    } elseif ($appId -match '^([^\\/:.!]+)\.') {
        $parts = $appId -split '\.'
        Add-UniqueCandidate $names $parts[$parts.Length - 1]
        Add-UniqueCandidate $names $parts[0]
    } elseif ($appId -match '^[A-Za-z0-9._-]+$') {
        Add-UniqueCandidate $names $appId
    }

    if (-not [string]::IsNullOrWhiteSpace($displayAppName)) {
        $compact = ($displayAppName -replace '[^A-Za-z0-9._-]', '')
        Add-UniqueCandidate $names $compact
    }
    return ,$names
}

function Resolve-DynamicTargetPids(
    [string]$appId,
    [string]$displayAppName,
    [System.Collections.Generic.List[string]]$candidateNames,
    [System.Collections.Generic.List[WinFocusHelper+WinInfo]]$visibleWindows
) {
    $pids = [System.Collections.Generic.HashSet[uint32]]::new()

    # A. Direct process name lookup from Start Menu shortcut / structural AUMID
    foreach ($procName in $candidateNames) {
        try {
            $procs = Get-Process -Name $procName -ErrorAction SilentlyContinue
            foreach ($p in $procs) {
                $null = $pids.Add([uint32]$p.Id)
            }
        } catch {}
    }

    # B. Dynamic MSIX / Store package resolution via AppxPackage InstallLocation & AppxManifest.xml
    #    Matches ANY running process inside the package folder regardless of its .exe name
    #    (e.g. WhatsApp.Root.exe, ms-teams.exe, olk.exe, or any newly installed Store/MSIX app).
    $pkgInstallDir = ''
    if ($appId -like '*!*') {
        try {
            $family = ($appId -split '!')[0]
            if ($family) {
                $pkg = Get-AppxPackage -ErrorAction SilentlyContinue | Where-Object { $_.PackageFamilyName -eq $family } | Select-Object -First 1
                if ($pkg -and $pkg.InstallLocation) {
                    $pkgInstallDir = $pkg.InstallLocation.TrimEnd('\') + '\'
                    $manifestPath = Join-Path $pkg.InstallLocation 'AppxManifest.xml'
                    if (Test-Path -LiteralPath $manifestPath) {
                        $exeHits = Select-String -LiteralPath $manifestPath -Pattern 'Executable\s*=\s*"([^"]+\.exe)"' -AllMatches -ErrorAction SilentlyContinue
                        foreach ($hit in $exeHits) {
                            foreach ($m in $hit.Matches) {
                                $exeBase = [System.IO.Path]::GetFileNameWithoutExtension($m.Groups[1].Value)
                                if ($exeBase) {
                                    foreach ($p in (Get-Process -Name $exeBase -ErrorAction SilentlyContinue)) {
                                        $null = $pids.Add([uint32]$p.Id)
                                    }
                                }
                            }
                        }
                    }
                }
            }
        } catch {}
    }

    # C. Dynamic metadata match across ONLY the processes currently owning visible windows
    #    (typically 10-25 unique PIDs): checks Path (MSIX InstallLocation), ProcessName,
    #    FileVersionInfo.ProductName, FileVersionInfo.FileDescription, and ApplicationFrameHost child PIDs.
    $needMetadataScan = ($pids.Count -eq 0) -or ($pkgInstallDir -ne '')
    if ($needMetadataScan -and $visibleWindows.Count -gt 0) {
        $matchTokens = [System.Collections.Generic.List[string]]::new()
        $addToken = {
            param([string]$t)
            if ([string]::IsNullOrWhiteSpace($t)) { return }
            $norm = ($t.Trim().ToLowerInvariant() -replace '[^a-z0-9]+', '')
            if ($norm.Length -lt 3) { return }
            if ($norm -in @('app', 'windows', 'microsoft', 'desktop', 'notification', 'bildirim', 'system', 'sistem')) { return }
            if (-not $matchTokens.Contains($norm)) { $matchTokens.Add($norm) }
        }
        & $addToken $displayAppName
        foreach ($cn in $candidateNames) { & $addToken $cn }

        $inspectedPids = [System.Collections.Generic.HashSet[uint32]]::new()
        $testProcMatch = {
            param([uint32]$checkPid)
            try {
                $proc = Get-Process -Id $checkPid -ErrorAction SilentlyContinue
                if ($null -eq $proc) { return $false }
                $procPath = ''
                $prodName = ''
                $fileDesc = ''
                try {
                    $procPath = [string]$proc.Path
                    if ($proc.MainModule -and $proc.MainModule.FileVersionInfo) {
                        $prodName = [string]$proc.MainModule.FileVersionInfo.ProductName
                        $fileDesc = [string]$proc.MainModule.FileVersionInfo.FileDescription
                    }
                } catch {}

                if ($pkgInstallDir -and $procPath -and $procPath.StartsWith($pkgInstallDir, [System.StringComparison]::OrdinalIgnoreCase)) {
                    return $true
                }

                if ($pids.Count -eq 0 -and $matchTokens.Count -gt 0) {
                    $haystackNorms = @(
                        (($proc.ProcessName -replace '[^a-zA-Z0-9]+', '').ToLowerInvariant()),
                        (($prodName -replace '[^a-zA-Z0-9]+', '').ToLowerInvariant()),
                        (($fileDesc -replace '[^a-zA-Z0-9]+', '').ToLowerInvariant())
                    )
                    if ($procPath) {
                        $parentDir = [System.IO.Path]::GetFileName([System.IO.Path]::GetDirectoryName($procPath))
                        if ($parentDir) {
                            $haystackNorms += (($parentDir -replace '[^a-zA-Z0-9]+', '').ToLowerInvariant())
                        }
                    }
                    foreach ($tok in $matchTokens) {
                        foreach ($hay in $haystackNorms) {
                            if ($hay.Length -ge 3 -and ($hay -eq $tok -or $hay.Contains($tok) -or ($tok.Length -ge 5 -and $tok.Contains($hay)))) {
                                return $true
                            }
                        }
                    }
                }
            } catch {}
            return $false
        }

        foreach ($w in $visibleWindows) {
            if ($inspectedPids.Add($w.Pid)) {
                if (& $testProcMatch $w.Pid) {
                    $null = $pids.Add($w.Pid)
                    continue
                }
            }
            # UWP apps hosted inside ApplicationFrameHost.exe own a child CoreWindow with the real app PID
            try {
                $hostProc = Get-Process -Id $w.Pid -ErrorAction SilentlyContinue
                if ($hostProc -and $hostProc.ProcessName -eq 'ApplicationFrameHost') {
                    $childPids = [WinFocusHelper]::GetHostedChildPids($w.Hwnd, $w.Pid)
                    foreach ($cpid in $childPids) {
                        if ($pids.Contains($cpid) -or (& $testProcMatch $cpid)) {
                            $null = $pids.Add($w.Pid)
                            break
                        }
                    }
                }
            } catch {}
        }
    }

    return ,$pids
}

function Test-TitleMatch([string]$haystack, [string]$needleTitle, [string]$needleArtist) {
    if ([string]::IsNullOrWhiteSpace($haystack)) { return $false }
    if (-not [string]::IsNullOrWhiteSpace($needleTitle) -and (Test-NormalizedPartMatch $haystack $needleTitle)) {
        return $true
    }
    if (-not [string]::IsNullOrWhiteSpace($needleArtist) -and (Test-NormalizedPartMatch $haystack $needleArtist)) {
        return $true
    }
    return $false
}

[WinFocusHelper]::EnableDpiAwareness()

$allWindows = [WinFocusHelper]::GetVisibleWindows()
$fgHwnd = [WinFocusHelper]::GetForegroundWindow()
$topNormalHwnd = [WinFocusHelper]::GetTopNormalWindow($allWindows)
$candidateNames = Get-CandidateProcessNames $SourceApp $AppName $ProcessHint
$targetPids = Resolve-DynamicTargetPids $SourceApp $AppName $candidateNames $allWindows
if ($TargetPid -gt 0) {
    $null = $targetPids.Add([uint32]$TargetPid)
}

$appWindows = @($allWindows | Where-Object { $targetPids.Contains($_.Pid) -and -not $_.IsToolWindow -and -not $_.IsNoActivate -and -not $_.HasOwner })
if ($appWindows.Count -eq 0) {
    $appWindows = @($allWindows | Where-Object { $targetPids.Contains($_.Pid) -and -not $_.IsToolWindow -and -not $_.IsNoActivate })
}
if ($appWindows.Count -eq 0) {
    $appWindows = @($allWindows | Where-Object { $targetPids.Contains($_.Pid) -and -not $_.IsToolWindow })
}
if ($appWindows.Count -eq 0) {
    $appWindows = @($allWindows | Where-Object { $targetPids.Contains($_.Pid) })
}
if ($appWindows.Count -eq 0 -and -not [string]::IsNullOrWhiteSpace($AppName)) {
    $appNeedle = $AppName.Trim().ToLowerInvariant()
    if ($appNeedle.Length -ge 3) {
        $appWindows = @($allWindows | Where-Object {
            -not $_.IsToolWindow -and -not $_.IsNoActivate -and -not $_.HasOwner -and
            $_.Title.ToLowerInvariant().Contains($appNeedle)
        })
    }
}
if ($appWindows.Count -eq 0 -and $SourceApp -like '*!*') {
    try {
        $afhPids = [System.Collections.Generic.HashSet[uint32]]::new()
        foreach ($p in (Get-Process -Name 'ApplicationFrameHost' -ErrorAction SilentlyContinue)) {
            $null = $afhPids.Add([uint32]$p.Id)
        }
        if ($afhPids.Count -gt 0) {
            $needleA = if ($AppName) { $AppName.Trim().ToLowerInvariant() } else { '' }
            $needleT = if ($Title) { $Title.Trim().ToLowerInvariant() } else { '' }
            $appWindows = @($allWindows | Where-Object {
                $afhPids.Contains($_.Pid) -and -not $_.IsToolWindow -and (
                    ($needleA.Length -ge 3 -and $_.Title.ToLowerInvariant().Contains($needleA)) -or
                    ($needleT.Length -ge 3 -and $_.Title.ToLowerInvariant().Contains($needleT))
                )
            })
        }
    } catch {}
}

if ($CheckOnly -and $appWindows.Count -eq 0) {
    Write-Output '{"exists":false,"reason":"no-window"}'
    exit 0
}

# If COM / protocol activation already brought one of the target app's windows to the
# foreground, do not steal focus away to a different window of the same app.
if ($SkipIfAppForeground -and -not $CheckOnly -and $fgHwnd -ne [IntPtr]::Zero -and $appWindows.Count -gt 0) {
    $alreadyFgWin = $appWindows | Where-Object { $_.Hwnd -eq $fgHwnd -and -not $_.IsMinimized } | Select-Object -First 1
    if ($null -ne $alreadyFgWin) {
        Write-Output (@{ ok = $true; alreadyActive = $true; method = 'already-foreground'; title = $alreadyFgWin.Title } | ConvertTo-Json -Compress)
        exit 0
    }
}

function Test-IsWindowActive([IntPtr]$hwnd) {
    if ([WinFocusHelper]::IsIconic($hwnd)) { return $false }
    if ($NotificationMode -or $FocusOnly) {
        return ($hwnd -eq $fgHwnd)
    }
    return ($hwnd -eq $fgHwnd) -or ($topNormalHwnd -ne [IntPtr]::Zero -and $hwnd -eq $topNormalHwnd)
}

# 1. Exact window title match among candidate app windows.
#    When Title is provided, only match Title here so an active artist/channel tab
#    does not shadow the actual Title tab sitting in the background or another window.
$hasTitleNeedle = -not [string]::IsNullOrWhiteSpace($Title)
foreach ($w in $appWindows) {
    $matched = if ($hasTitleNeedle) {
        Test-NormalizedPartMatch $w.Title $Title
    } else {
        (-not [string]::IsNullOrWhiteSpace($Artist)) -and (Test-NormalizedPartMatch $w.Title $Artist)
    }
    if ($matched) {
        if ($CheckOnly) {
            Write-Output '{"exists":true,"reason":"window-title"}'
            exit 0
        }
        $alreadyActive = Test-IsWindowActive $w.Hwnd
        if (-not $alreadyActive) {
            $null = [WinFocusHelper]::FocusWindow($w.Hwnd)
        }
        Write-Output (@{ ok = $true; alreadyActive = $alreadyActive; method = 'window-title'; title = $w.Title } | ConvertTo-Json -Compress)
        exit 0
    }
}

# 1b. Multi-window token-overlap match in NotificationMode (e.g., VS Code / Antigravity / Cursor /
#     Discord / Slack / browser windows whose title contains keywords from Title, Body, or SiteHint).
if ($NotificationMode -and -not $CheckOnly -and $appWindows.Count -gt 1) {
    $bestWin = $null
    $bestWinScore = 0
    foreach ($w in $appWindows) {
        $sTitle = Get-TokenOverlapScore $w.Title $Title
        $sBody = Get-TokenOverlapScore $w.Title $Artist
        $sSite = if (-not [string]::IsNullOrWhiteSpace($SiteHint) -and (ConvertTo-NormalizedMatchText $w.Title).Contains((ConvertTo-NormalizedMatchText $SiteHint))) { 45 } else { 0 }
        $score = [Math]::Max($sTitle, [Math]::Max($sBody, $sSite))
        if ($score -gt $bestWinScore) {
            $bestWinScore = $score
            $bestWin = $w
        }
    }
    if ($null -ne $bestWin -and $bestWinScore -ge 35) {
        $alreadyActive = Test-IsWindowActive $bestWin.Hwnd
        if (-not $alreadyActive) {
            $null = [WinFocusHelper]::FocusWindow($bestWin.Hwnd)
        }
        Write-Output (@{ ok = $true; alreadyActive = $alreadyActive; method = 'window-title-tokens'; title = $bestWin.Title; score = $bestWinScore } | ConvertTo-Json -Compress)
        exit 0
    }
}

# 2. Search browser tabs via UI Automation in candidate app windows (skipping web page DOM).
#    Read-only UIA traversal is safe on Comet; Comet only avoids SelectionItemPattern.Select()
#    and uses safe keyboard/occluded-checked click switching instead.
$skipUiaTabWalk = [bool]$FocusOnly
if ($appWindows.Count -gt 0 -and -not $skipUiaTabWalk) {
    try {
        Add-Type -AssemblyName UIAutomationClient
        Add-Type -AssemblyName UIAutomationTypes
        Add-Type -AssemblyName WindowsBase

        $uiaClientAsm = [System.Windows.Automation.AutomationElement].Assembly.Location
        $uiaTypesAsm = [System.Windows.Automation.ControlType].Assembly.Location
        $winBaseAsm = [System.Windows.Rect].Assembly.Location
        Add-Type -ReferencedAssemblies @($uiaClientAsm, $uiaTypesAsm, $winBaseAsm) -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Windows.Automation;

public class TabItemInfo {
    public AutomationElement Element;
    public string Name;
    public bool IsSelected;
    public int ContainerId;
    public int IndexInContainer;
    public int ContainerTabCount;
    public int ContainerSelectedIndex;
    public bool IsMainTabStrip;
}

public static class WinTabWalker {
    private struct StackNode {
        public AutomationElement Element;
        public int ContainerId;
        public string ContainerClass;
    }

    public static List<TabItemInfo> FindTabItems(IntPtr hwnd, int maxNodes) {
        var result = new List<TabItemInfo>();
        var root = AutomationElement.FromHandle(hwnd);
        if (root == null) return result;

        var walker = TreeWalker.ControlViewWalker;
        var stack = new Stack<StackNode>();
        stack.Push(new StackNode { Element = root, ContainerId = -1, ContainerClass = "" });

        int nextContainerId = 0;
        var containerCounts = new Dictionary<int, int>();
        var containerSelected = new Dictionary<int, int>();
        var containerClassById = new Dictionary<int, string>();
        int visited = 0;

        while (stack.Count > 0 && visited < maxNodes) {
            var node = stack.Pop();
            visited++;
            try {
                var ct = node.Element.Current.ControlType;
                if (ct == ControlType.Document ||
                    ct == ControlType.Menu ||
                    ct == ControlType.MenuBar ||
                    ct == ControlType.StatusBar ||
                    ct == ControlType.ScrollBar) {
                    continue;
                }

                int cid = node.ContainerId;
                string ccls = node.ContainerClass;

                if (ct == ControlType.Tab) {
                    cid = nextContainerId++;
                    ccls = node.Element.Current.ClassName ?? "";
                    containerCounts[cid] = 0;
                    containerSelected[cid] = -1;
                    containerClassById[cid] = ccls;
                } else if (ct == ControlType.TabItem) {
                    int useCid = cid >= 0 ? cid : -1;
                    if (!containerCounts.ContainsKey(useCid)) {
                        containerCounts[useCid] = 0;
                        containerSelected[useCid] = -1;
                        containerClassById[useCid] = ccls ?? "";
                    }
                    int idx = containerCounts[useCid];
                    containerCounts[useCid] = idx + 1;

                    bool isSelected = false;
                    try {
                        object spObj;
                        if (node.Element.TryGetCurrentPattern(SelectionItemPattern.Pattern, out spObj) && spObj != null) {
                            isSelected = ((SelectionItemPattern)spObj).Current.IsSelected;
                        }
                    } catch {}

                    if (isSelected) {
                        containerSelected[useCid] = idx;
                    }

                    result.Add(new TabItemInfo {
                        Element = node.Element,
                        Name = node.Element.Current.Name ?? "",
                        IsSelected = isSelected,
                        ContainerId = useCid,
                        IndexInContainer = idx,
                        ContainerTabCount = 0,
                        ContainerSelectedIndex = -1,
                        IsMainTabStrip = false
                    });
                    continue;
                }

                var children = new List<AutomationElement>();
                var child = walker.GetFirstChild(node.Element);
                while (child != null) {
                    children.Add(child);
                    child = walker.GetNextSibling(child);
                }
                for (int i = children.Count - 1; i >= 0; i--) {
                    stack.Push(new StackNode {
                        Element = children[i],
                        ContainerId = cid,
                        ContainerClass = ccls
                    });
                }
            } catch {
                // Ignore transient UIA elements
            }
        }

        // Determine main tab strip container: prefer class matching TabContainer|TabStrip, else largest count.
        int mainCid = -1;
        int bestCount = -1;
        bool foundNamedStrip = false;
        foreach (var kv in containerCounts) {
            if (kv.Value <= 0) continue;
            string cls = containerClassById.ContainsKey(kv.Key) ? containerClassById[kv.Key] : "";
            bool isNamed = cls.IndexOf("TabContainer", StringComparison.OrdinalIgnoreCase) >= 0 ||
                           cls.IndexOf("TabStrip", StringComparison.OrdinalIgnoreCase) >= 0;
            if ((isNamed && !foundNamedStrip) || (isNamed == foundNamedStrip && kv.Value > bestCount)) {
                mainCid = kv.Key;
                bestCount = kv.Value;
                foundNamedStrip = isNamed;
            }
        }

        foreach (var item in result) {
            int cnt;
            if (containerCounts.TryGetValue(item.ContainerId, out cnt)) {
                item.ContainerTabCount = cnt;
            }
            int selIdx;
            if (containerSelected.TryGetValue(item.ContainerId, out selIdx)) {
                item.ContainerSelectedIndex = selIdx;
            }
            item.IsMainTabStrip = (item.ContainerId == mainCid);
        }

        return result;
    }

    public static int GetCurrentSelectedIndex(List<TabItemInfo> containerTabs) {
        if (containerTabs == null) return -1;
        for (int i = 0; i < containerTabs.Count; i++) {
            var item = containerTabs[i];
            try {
                object spObj;
                if (item.Element.TryGetCurrentPattern(SelectionItemPattern.Pattern, out spObj) && spObj != null) {
                    if (((SelectionItemPattern)spObj).Current.IsSelected) {
                        return item.IndexInContainer;
                    }
                }
            } catch {}
        }
        return -1;
    }
}
'@

        function Test-TabNowSelected($tabElement, [IntPtr]$hwnd, [string]$targetTitle) {
            try {
                $selPattern = $null
                if ($tabElement.TryGetCurrentPattern([System.Windows.Automation.SelectionItemPattern]::Pattern, [ref]$selPattern) -and $null -ne $selPattern) {
                    if ($selPattern.Current.IsSelected) { return $true }
                }
            } catch {}
            if (-not [string]::IsNullOrWhiteSpace($targetTitle)) {
                $winTitle = [WinFocusHelper]::GetWindowTitle($hwnd)
                if (Test-NormalizedPartMatch $winTitle $targetTitle) { return $true }
            }
            return $false
        }

        function Select-TabAndFocus($entry, [string]$method, $containerTabs) {
            $isComet = Test-IsCometBrowser $SourceApp $entry.ProcessName

            if ($entry.IsSelected) {
                $alreadyActive = Test-IsWindowActive $entry.Hwnd
                if (-not $alreadyActive) {
                    $null = [WinFocusHelper]::FocusWindow($entry.Hwnd)
                }
                Write-Output (@{ ok = $true; alreadyActive = $alreadyActive; method = $method; tabSwitched = $false; tab = $entry.Name } | ConvertTo-Json -Compress)
                exit 0
            }

            $switched = $false
            $strategy = 'none'

            # Path A: Non-Comet ONLY — NEVER invoke SelectionItemPattern.Select() on Comet.
            if (-not $isComet) {
                try {
                    $selPattern = $null
                    if ($entry.Element.TryGetCurrentPattern([System.Windows.Automation.SelectionItemPattern]::Pattern, [ref]$selPattern) -and $null -ne $selPattern) {
                        $selPattern.Select()
                    } else {
                        $invPattern = $null
                        if ($entry.Element.TryGetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern, [ref]$invPattern) -and $null -ne $invPattern) {
                            $invPattern.Invoke()
                        }
                    }
                } catch {}
                $null = [WinFocusHelper]::FocusWindow($entry.Hwnd)
                Start-Sleep -Milliseconds 45
                if (Test-TabNowSelected $entry.Element $entry.Hwnd $Title) {
                    $switched = $true
                    $strategy = 'uia-select'
                } else {
                    try {
                        $selPattern = $null
                        if ($entry.Element.TryGetCurrentPattern([System.Windows.Automation.SelectionItemPattern]::Pattern, [ref]$selPattern) -and $null -ne $selPattern) {
                            $selPattern.Select()
                        }
                    } catch {}
                    Start-Sleep -Milliseconds 45
                    if (Test-TabNowSelected $entry.Element $entry.Hwnd $Title) {
                        $switched = $true
                        $strategy = 'uia-select'
                    }
                }
            }

            # Path B: Primary path for Comet, fallback for non-Comet when Path A did not switch.
            if (-not $switched) {
                $wasMin = [WinFocusHelper]::IsIconic($entry.Hwnd)
                $null = [WinFocusHelper]::FocusWindow($entry.Hwnd)
                Start-Sleep -Milliseconds $(if ($wasMin) { 100 } else { 45 })
                if ([WinFocusHelper]::GetForegroundWindow() -ne $entry.Hwnd) {
                    $null = [WinFocusHelper]::FocusWindow($entry.Hwnd)
                    Start-Sleep -Milliseconds 45
                }

                # Strategy B1: Ctrl+1..8 / Ctrl+9 shortcut
                if ([WinFocusHelper]::GetForegroundWindow() -eq $entry.Hwnd) {
                    $vk = Get-TabSwitchShortcut $entry.IndexInContainer $entry.ContainerTabCount $entry.IsMainTabStrip
                    if ($vk -gt 0) {
                        $null = [WinFocusHelper]::SendCtrlKey([uint16]$vk, $false)
                        Start-Sleep -Milliseconds 65
                        if (Test-TabNowSelected $entry.Element $entry.Hwnd $Title) {
                            $switched = $true
                            $strategy = 'ctrl-digit'
                        }
                    }
                }

                # Strategy B2: Occlusion-checked safe mouse click inside tab rect
                if (-not $switched) {
                    try {
                        $rect = $entry.Element.Current.BoundingRectangle
                        $winRect = New-Object WinFocusHelper+RECT
                        $hasWinRect = [WinFocusHelper]::GetWindowRect($entry.Hwnd, [ref]$winRect)
                        if ($hasWinRect -and
                            -not [double]::IsNaN($rect.Left) -and -not [double]::IsInfinity($rect.Left) -and
                            -not [double]::IsNaN($rect.Top) -and -not [double]::IsInfinity($rect.Top) -and
                            -not [double]::IsNaN($rect.Width) -and -not [double]::IsInfinity($rect.Width) -and
                            -not [double]::IsNaN($rect.Height) -and -not [double]::IsInfinity($rect.Height) -and
                            $rect.Width -ge 12 -and $rect.Height -ge 12) {
                            $insideWin = (
                                $rect.Left -ge ($winRect.Left - 8) -and
                                $rect.Top -ge ($winRect.Top - 8) -and
                                ($rect.Left + $rect.Width) -le ($winRect.Right + 8) -and
                                ($rect.Top + $rect.Height) -le ($winRect.Bottom + 8)
                            )
                            if ($insideWin) {
                                $clickPts = Get-SafeTabClickPoints $rect.Left $rect.Top $rect.Width $rect.Height
                                foreach ($pt in $clickPts) {
                                    if ([WinFocusHelper]::SafeClickPointForWindow($entry.Hwnd, $entry.Pid, [int]$pt.X, [int]$pt.Y)) {
                                        Start-Sleep -Milliseconds 65
                                        if (Test-TabNowSelected $entry.Element $entry.Hwnd $Title) {
                                            $switched = $true
                                            $strategy = 'safe-click'
                                        }
                                        break
                                    }
                                }
                            }
                        }
                    } catch {}
                }

                # Strategy B3: Ctrl+PageDown / Ctrl+PageUp stepping
                if (-not $switched -and $entry.IsMainTabStrip -and [WinFocusHelper]::GetForegroundWindow() -eq $entry.Hwnd) {
                    $curIdx = [WinTabWalker]::GetCurrentSelectedIndex($containerTabs)
                    if ($curIdx -lt 0) { $curIdx = $entry.ContainerSelectedIndex }
                    $delta = $entry.IndexInContainer - $curIdx
                    if ($curIdx -ge 0 -and $delta -ne 0 -and [Math]::Abs($delta) -le 20) {
                        $stepVk = if ($delta -gt 0) { [uint16]0x22 } else { [uint16]0x21 } # VK_NEXT / VK_PRIOR
                        $steps = [Math]::Abs($delta)
                        for ($i = 0; $i -lt $steps; $i++) {
                            $null = [WinFocusHelper]::SendCtrlKey($stepVk, $true)
                            Start-Sleep -Milliseconds 30
                            if (Test-TabNowSelected $entry.Element $entry.Hwnd $Title) {
                                $switched = $true
                                $strategy = 'ctrl-page'
                                break
                            }
                        }
                    }
                }
            }

            Write-Output (@{
                ok             = $true
                alreadyActive  = $false
                method         = $method
                tabSwitched    = $switched
                switchStrategy = $strategy
                tab            = $entry.Name
            } | ConvertTo-Json -Compress)
            exit 0
        }

        $windowTabs = [System.Collections.Generic.List[object]]::new()
        $containerTabsMap = @{}
        $totalTabs = 0

        foreach ($w in $appWindows) {
            try {
                $procName = ''
                try {
                    $pObj = Get-Process -Id $w.Pid -ErrorAction SilentlyContinue
                    if ($pObj) { $procName = [string]$pObj.ProcessName }
                } catch {}

                $tabs = [WinTabWalker]::FindTabItems($w.Hwnd, 2500)
                $totalTabs += $tabs.Count
                foreach ($tab in $tabs) {
                    $ckey = "$($w.Hwnd):$($tab.ContainerId)"
                    if (-not $containerTabsMap.ContainsKey($ckey)) {
                        $containerTabsMap[$ckey] = [System.Collections.Generic.List[TabItemInfo]]::new()
                    }
                    $containerTabsMap[$ckey].Add($tab)

                    $windowTabs.Add([pscustomobject]@{
                        Element                = $tab.Element
                        Hwnd                   = $w.Hwnd
                        Pid                    = $w.Pid
                        ProcessName            = $procName
                        Name                   = $tab.Name
                        IsSelected             = $tab.IsSelected
                        ContainerId            = $tab.ContainerId
                        ContainerKey           = $ckey
                        IndexInContainer       = $tab.IndexInContainer
                        ContainerTabCount      = $tab.ContainerTabCount
                        ContainerSelectedIndex = $tab.ContainerSelectedIndex
                        IsMainTabStrip         = $tab.IsMainTabStrip
                    })
                }
            } catch {}
        }

        $bestMatch = Select-BestTabCandidate `
            -Tabs $windowTabs.ToArray() `
            -Title $Title `
            -Artist $Artist `
            -SiteHint $SiteHint `
            -NotificationMode ([bool]$NotificationMode) `
            -IsPlaying ([bool]$IsPlaying)

        if ($null -ne $bestMatch) {
            $chosen = $bestMatch.Entry
            $method = $bestMatch.Method
            if ($CheckOnly) {
                $reason = switch ($method) {
                    'uia-tab-site-hint' { 'tab-site-hint' }
                    'uia-tab-service'   { 'tab-service' }
                    default             { 'tab-match' }
                }
                Write-Output (@{ exists = $true; reason = $reason } | ConvertTo-Json -Compress)
                exit 0
            }
            $containerList = $containerTabsMap[$chosen.ContainerKey]
            Select-TabAndFocus $chosen $method $containerList
        }

        if ($CheckOnly) {
            if ($totalTabs -gt 0) {
                Write-Output '{"exists":false,"reason":"tab-closed"}'
            } else {
                Write-Output '{"exists":false,"reason":"no-tabs-found"}'
            }
            exit 0
        }
    } catch {}
}

if ($CheckOnly) {
    Write-Output '{"exists":false,"reason":"fallback-no-match"}'
    exit 0
}

# 3. Fallback: prefer an app window whose title matches Artist, else first visible window
if ($appWindows.Count -gt 0) {
    $w = $appWindows[0]
    if (-not [string]::IsNullOrWhiteSpace($Artist)) {
        foreach ($cand in $appWindows) {
            if (Test-NormalizedPartMatch $cand.Title $Artist) {
                $w = $cand
                break
            }
        }
    }
    $alreadyActive = Test-IsWindowActive $w.Hwnd
    if (-not $alreadyActive) {
        $null = [WinFocusHelper]::FocusWindow($w.Hwnd)
    }
    Write-Output (@{ ok = $true; alreadyActive = $alreadyActive; method = 'app-window'; title = $w.Title } | ConvertTo-Json -Compress)
    exit 0
}

# 4. Fallback: if SourceApp wasn't mapped, search any visible window whose title matches the playing title
if (-not [string]::IsNullOrWhiteSpace($Title)) {
    foreach ($w in $allWindows) {
        if (Test-TitleMatch $w.Title $Title "") {
            $alreadyActive = Test-IsWindowActive $w.Hwnd
            if (-not $alreadyActive) {
                $null = [WinFocusHelper]::FocusWindow($w.Hwnd)
            }
            Write-Output (@{ ok = $true; alreadyActive = $alreadyActive; method = 'global-title'; title = $w.Title } | ConvertTo-Json -Compress)
            exit 0
        }
    }
}

Write-Output (@{ ok = $false; reason = 'no-matching-window'; sourceApp = $SourceApp } | ConvertTo-Json -Compress)
