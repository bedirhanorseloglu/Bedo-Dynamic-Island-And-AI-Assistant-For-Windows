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
    [switch]$CheckOnly
)

[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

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
    [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hWnd, out RECT lpRect);
    [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowText(IntPtr hWnd, StringBuilder lpString, int nMaxCount);
    [DllImport("user32.dll")] public static extern int GetWindowTextLength(IntPtr hWnd);
    [DllImport("user32.dll")] public static extern int GetWindowLong(IntPtr hWnd, int nIndex);
    [DllImport("user32.dll")] public static extern bool AllowSetForegroundWindow(int dwProcessId);
    [DllImport("user32.dll")] public static extern bool AttachThreadInput(uint idAttach, uint idAttachTo, bool fAttach);
    [DllImport("kernel32.dll")] public static extern uint GetCurrentThreadId();

    private const int SW_SHOWMAXIMIZED = 3;
    private const int SW_SHOW = 5;
    private const int SW_RESTORE = 9;
    private const int WPF_RESTORETOMAXIMIZED = 0x0002;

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
    $h = $haystack.ToLowerInvariant()
    if (-not [string]::IsNullOrWhiteSpace($needleTitle)) {
        $t = $needleTitle.Trim().ToLowerInvariant()
        if ($t.Length -ge 3 -and $h.Contains($t)) { return $true }
        # Handle truncated or decorated titles (e.g. first 18 chars)
        if ($t.Length -ge 12) {
            $prefix = $t.Substring(0, [Math]::Min(18, $t.Length)).Trim()
            if ($prefix.Length -ge 8 -and $h.Contains($prefix)) { return $true }
        }
    }
    if (-not [string]::IsNullOrWhiteSpace($needleArtist)) {
        $a = $needleArtist.Trim().ToLowerInvariant()
        if ($a.Length -ge 3 -and $h.Contains($a)) { return $true }
    }
    return $false
}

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

function Test-IsWindowActive([IntPtr]$hwnd) {
    if ([WinFocusHelper]::IsIconic($hwnd)) { return $false }
    if ($NotificationMode -or $FocusOnly) {
        return ($hwnd -eq $fgHwnd)
    }
    return ($hwnd -eq $fgHwnd) -or ($topNormalHwnd -ne [IntPtr]::Zero -and $hwnd -eq $topNormalHwnd)
}

# 1. Exact window title match among candidate app windows
foreach ($w in $appWindows) {
    if (Test-TitleMatch $w.Title $Title $Artist) {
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

# 2. Search browser tabs via UI Automation in candidate app windows (skipping web page DOM)
# Skip UIA tab selection for Comet because UIA SelectionItemPattern.Select() can crash Comet's browser process;
# also skip when -FocusOnly is set (COM / protocol activation already navigated to the exact tab/chat).
$skipUiaTabWalk = $FocusOnly -or ((-not $CheckOnly) -and ($SourceApp -match 'comet'))
if ($appWindows.Count -gt 0 -and -not $skipUiaTabWalk) {
    try {
        Add-Type -AssemblyName UIAutomationClient
        Add-Type -AssemblyName UIAutomationTypes

        $uiaClientAsm = [System.Windows.Automation.AutomationElement].Assembly.Location
        $uiaTypesAsm = [System.Windows.Automation.ControlType].Assembly.Location
        Add-Type -ReferencedAssemblies @($uiaClientAsm, $uiaTypesAsm) -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Windows.Automation;

public static class WinTabWalker {
    public static List<AutomationElement> FindTabItems(IntPtr hwnd, int maxNodes) {
        var result = new List<AutomationElement>();
        var root = AutomationElement.FromHandle(hwnd);
        if (root == null) return result;
        var walker = TreeWalker.ControlViewWalker;
        var queue = new Queue<AutomationElement>();
        queue.Enqueue(root);
        int visited = 0;
        while (queue.Count > 0 && visited < maxNodes) {
            var cur = queue.Dequeue();
            visited++;
            try {
                var ct = cur.Current.ControlType;
                if (ct == ControlType.Document) {
                    continue;
                }
                if (ct == ControlType.TabItem) {
                    result.Add(cur);
                    continue;
                }
                var child = walker.GetFirstChild(cur);
                while (child != null) {
                    queue.Enqueue(child);
                    child = walker.GetNextSibling(child);
                }
            } catch {
                // Ignore transient UIA elements
            }
        }
        return result;
    }
}
'@

        function Select-TabAndFocus($tab, $hwnd, [string]$tabName, [string]$method) {
            $switched = $false
            $isSelected = $false
            try {
                $selPattern = $null
                if ($tab.TryGetCurrentPattern([System.Windows.Automation.SelectionItemPattern]::Pattern, [ref]$selPattern) -and $null -ne $selPattern) {
                    if ($selPattern.Current.IsSelected) {
                        $isSelected = $true
                    } else {
                        $selPattern.Select()
                        $switched = $true
                    }
                }
            } catch {}
            $alreadyActive = (Test-IsWindowActive $hwnd) -and $isSelected
            if (-not $alreadyActive) {
                $null = [WinFocusHelper]::FocusWindow($hwnd)
            }
            Write-Output (@{ ok = $true; alreadyActive = $alreadyActive; method = $method; tabSwitched = $switched; tab = $tabName } | ConvertTo-Json -Compress)
            exit 0
        }

        $windowTabs = @()
        $totalTabs = 0
        foreach ($w in $appWindows) {
            try {
                $tabs = [WinTabWalker]::FindTabItems($w.Hwnd, 800)
                $totalTabs += $tabs.Count
                foreach ($tab in $tabs) {
                    $tabName = $tab.Current.Name
                    if (-not [string]::IsNullOrWhiteSpace($Title) -and (Test-TitleMatch $tabName $Title $Artist)) {
                        if ($CheckOnly) {
                            Write-Output '{"exists":true,"reason":"tab-match"}'
                            exit 0
                        }
                        Select-TabAndFocus $tab $w.Hwnd $tabName 'uia-tab'
                    }
                    $windowTabs += [pscustomobject]@{ Tab = $tab; Hwnd = $w.Hwnd; Name = $tabName }
                }
            } catch {}
        }

        # Secondary pass:
        # - In NotificationMode: match browser tabs against the notification's SiteHint (e.g. Gmail, GitHub, WhatsApp, X)
        #   so we jump to the right site tab instead of hijacking to a YouTube Music / Spotify tab!
        # - In Media mode (default): match paused web music players whose tab title reverted to the service name.
        if ($NotificationMode) {
            if (-not [string]::IsNullOrWhiteSpace($SiteHint)) {
                $hintLower = $SiteHint.Trim().ToLowerInvariant()
                foreach ($entry in $windowTabs) {
                    $n = if ($entry.Name) { $entry.Name.ToLowerInvariant() } else { '' }
                    if ($hintLower.Length -ge 2 -and $n.Contains($hintLower)) {
                        if ($CheckOnly) {
                            Write-Output '{"exists":true,"reason":"tab-site-hint"}'
                            exit 0
                        }
                        Select-TabAndFocus $entry.Tab $entry.Hwnd $entry.Name 'uia-tab-site-hint'
                    }
                }
            }
        } else {
            foreach ($entry in $windowTabs) {
                $n = if ($entry.Name) { $entry.Name.ToLowerInvariant() } else { '' }
                if ($n -match 'youtube music|spotify|soundcloud|apple music|deezer|tidal|bandcamp') {
                    if ($CheckOnly) {
                        Write-Output '{"exists":true,"reason":"tab-service"}'
                        exit 0
                    }
                    Select-TabAndFocus $entry.Tab $entry.Hwnd $entry.Name 'uia-tab-service'
                }
            }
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

# 3. Fallback: focus the first visible window of the candidate app (e.g. Spotify, Apple Music, browser)
if ($appWindows.Count -gt 0) {
    $w = $appWindows[0]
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
