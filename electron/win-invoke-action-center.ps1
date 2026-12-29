param(
    [string]$AppName = "",
    [string]$Title = "",
    [string]$Body = "",
    [int]$WaitMs = 750
)

[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$ErrorActionPreference = 'Stop'

Import-Module (Join-Path $PSScriptRoot 'win-focus-tab-policy.psm1') -Force

try {
    $normTitle = ConvertTo-NormalizedMatchText $Title
    $normBody = ConvertTo-NormalizedMatchText $Body
    $normApp = ConvertTo-NormalizedMatchText $AppName
    $bodyFirstLine = ''
    if ($normBody) {
        $bodyLines = @($Body -split "\r?\n" | ForEach-Object { ConvertTo-NormalizedMatchText $_ } | Where-Object { $_.Length -ge 3 })
        if ($bodyLines.Count -gt 0) {
            $bodyFirstLine = $bodyLines[0]
            if ($bodyFirstLine.Length -gt 64) {
                $bodyFirstLine = $bodyFirstLine.Substring(0, 64).Trim()
            }
        }
    }

    if ($normTitle.Length -lt 2 -and $bodyFirstLine.Length -lt 3) {
        Write-Output '{"ok":false,"reason":"insufficient-criteria"}'
        exit 0
    }

    Add-Type -AssemblyName UIAutomationClient
    Add-Type -AssemblyName UIAutomationTypes
    Add-Type -AssemblyName WindowsBase

    $uiaClientAsm = [System.Windows.Automation.AutomationElement].Assembly.Location
    $uiaTypesAsm = [System.Windows.Automation.ControlType].Assembly.Location
    $winBaseAsm = [System.Windows.Rect].Assembly.Location

    Add-Type -ReferencedAssemblies @($uiaClientAsm, $uiaTypesAsm, $winBaseAsm) -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Windows;
using System.Windows.Automation;

public static class ActionCenterInvoker {
    private const uint INPUT_MOUSE = 0;
    private const uint INPUT_KEYBOARD = 1;
    private const uint MOUSEEVENTF_LEFTDOWN = 0x0002;
    private const uint MOUSEEVENTF_LEFTUP = 0x0004;
    private const uint KEYEVENTF_EXTENDEDKEY = 0x0001;
    private const uint KEYEVENTF_KEYUP = 0x0002;
    private const ushort VK_LWIN = 0x5B;
    private const ushort VK_ESCAPE = 0x1B;

    [StructLayout(LayoutKind.Sequential)]
    public struct POINT { public int X; public int Y; }

    [StructLayout(LayoutKind.Sequential)]
    public struct MOUSEINPUT {
        public int dx; public int dy; public uint mouseData; public uint dwFlags; public uint time; public IntPtr dwExtraInfo;
    }

    [StructLayout(LayoutKind.Sequential)]
    public struct KEYBDINPUT {
        public ushort wVk; public ushort wScan; public uint dwFlags; public uint time; public IntPtr dwExtraInfo;
    }

    [StructLayout(LayoutKind.Sequential)]
    public struct HARDWAREINPUT {
        public uint uMsg; public ushort wParamL; public ushort wParamH;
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

    public delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);

    [DllImport("user32.dll")] public static extern bool EnumWindows(EnumWindowsProc lpEnumFunc, IntPtr lParam);
    [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr hWnd);
    [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetClassName(IntPtr hWnd, StringBuilder lpClassName, int nMaxCount);
    [DllImport("user32.dll")] public static extern bool AllowSetForegroundWindow(int dwProcessId);
    [DllImport("user32.dll")] public static extern bool SetProcessDpiAwarenessContext(IntPtr value);
    [DllImport("user32.dll")] public static extern bool GetCursorPos(out POINT lpPoint);
    [DllImport("user32.dll")] public static extern bool SetCursorPos(int X, int Y);
    [DllImport("user32.dll")] public static extern uint MapVirtualKey(uint uCode, uint uMapType);
    [DllImport("user32.dll", SetLastError = true)] public static extern uint SendInput(uint nInputs, INPUT[] pInputs, int cbSize);
    [DllImport("dwmapi.dll")] public static extern int DwmGetWindowAttribute(IntPtr hwnd, int dwAttribute, out int pvAttribute, int cbAttribute);

    public static void EnableDpiAwareness() {
        try { SetProcessDpiAwarenessContext(new IntPtr(-4)); } catch {}
    }

    private static INPUT MakeKey(ushort vk, bool keyUp, bool extended) {
        uint flags = 0;
        if (extended) flags |= KEYEVENTF_EXTENDEDKEY;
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

    public static void SendWinCombo(ushort keyVk) {
        int cb = Marshal.SizeOf(typeof(INPUT));
        var seq = new INPUT[] {
            MakeKey(VK_LWIN, false, true),
            MakeKey(keyVk, false, false),
            MakeKey(keyVk, true, false),
            MakeKey(VK_LWIN, true, true)
        };
        SendInput((uint)seq.Length, seq, cb);
    }

    public static void SendEscape() {
        int cb = Marshal.SizeOf(typeof(INPUT));
        var seq = new INPUT[] {
            MakeKey(VK_ESCAPE, false, false),
            MakeKey(VK_ESCAPE, true, false)
        };
        SendInput((uint)seq.Length, seq, cb);
    }

    public static bool ClickPointPreservingCursor(int x, int y) {
        POINT orig;
        bool hasOrig = GetCursorPos(out orig);
        int cb = Marshal.SizeOf(typeof(INPUT));
        try {
            if (!SetCursorPos(x, y)) return false;
            Thread.Sleep(10);
            var clicks = new INPUT[] {
                new INPUT {
                    type = INPUT_MOUSE,
                    u = new InputUnion { mi = new MOUSEINPUT { dwFlags = MOUSEEVENTF_LEFTDOWN } }
                },
                new INPUT {
                    type = INPUT_MOUSE,
                    u = new InputUnion { mi = new MOUSEINPUT { dwFlags = MOUSEEVENTF_LEFTUP } }
                }
            };
            uint sent = SendInput((uint)clicks.Length, clicks, cb);
            Thread.Sleep(25);
            return sent == clicks.Length;
        } finally {
            if (hasOrig) {
                try { SetCursorPos(orig.X, orig.Y); } catch {}
            }
        }
    }

    private static bool IsCloaked(IntPtr hWnd) {
        try {
            int cloaked = 0;
            if (DwmGetWindowAttribute(hWnd, 14, out cloaked, 4) == 0) {
                return cloaked != 0;
            }
        } catch {}
        return false;
    }

    public static List<IntPtr> FindShellExperienceWindows() {
        var shellPids = new HashSet<uint>();
        foreach (string pname in new[] { "ShellExperienceHost", "StartMenuExperienceHost" }) {
            try {
                foreach (var p in Process.GetProcessesByName(pname)) {
                    shellPids.Add((uint)p.Id);
                }
            } catch {}
        }
        var results = new List<IntPtr>();
        if (shellPids.Count == 0) return results;

        EnumWindows((hWnd, lParam) => {
            if (!IsWindowVisible(hWnd) || IsCloaked(hWnd)) return true;
            uint pid;
            GetWindowThreadProcessId(hWnd, out pid);
            if (!shellPids.Contains(pid)) return true;
            var cls = new StringBuilder(128);
            GetClassName(hWnd, cls, cls.Capacity);
            string c = cls.ToString();
            if (c == "Windows.UI.Core.CoreWindow" || c == "XamlExplorerHostIslandWindow" || c == "ApplicationFrameWindow") {
                results.Add(hWnd);
            }
            return true;
        }, IntPtr.Zero);
        return results;
    }

    public class NotifCandidate {
        public AutomationElement Element;
        public string AutomationId;
        public string CombinedText;
        public Rect Bounds;
    }

    private static string CollectElementText(AutomationElement root, int maxChildren) {
        var sb = new StringBuilder(256);
        try {
            string selfName = root.Current.Name;
            if (!string.IsNullOrWhiteSpace(selfName)) {
                sb.Append(selfName).Append('\n');
            }
        } catch {}

        var walker = TreeWalker.ControlViewWalker;
        var stack = new Stack<AutomationElement>();
        try {
            var first = walker.GetFirstChild(root);
            while (first != null) {
                stack.Push(first);
                first = walker.GetNextSibling(first);
            }
        } catch {}

        int count = 0;
        while (stack.Count > 0 && count < maxChildren) {
            var el = stack.Pop();
            count++;
            try {
                var ct = el.Current.ControlType;
                if (ct == ControlType.Text || ct == ControlType.ListItem || ct == ControlType.Group) {
                    string name = el.Current.Name;
                    if (!string.IsNullOrWhiteSpace(name)) {
                        sb.Append(name).Append('\n');
                    }
                }
                var child = walker.GetFirstChild(el);
                while (child != null) {
                    stack.Push(child);
                    child = walker.GetNextSibling(child);
                }
            } catch {}
        }
        return sb.ToString();
    }

    public static List<NotifCandidate> FindNotificationCards(IntPtr hwnd, int maxNodes) {
        var cards = new List<NotifCandidate>();
        AutomationElement root = null;
        try { root = AutomationElement.FromHandle(hwnd); } catch {}
        if (root == null) return cards;

        var walker = TreeWalker.ControlViewWalker;
        var stack = new Stack<AutomationElement>();
        stack.Push(root);
        int visited = 0;

        while (stack.Count > 0 && visited < maxNodes) {
            var el = stack.Pop();
            visited++;
            try {
                var ct = el.Current.ControlType;
                string aid = el.Current.AutomationId ?? "";
                bool isToastCard =
                    aid.IndexOf("FlexibleToastView", StringComparison.OrdinalIgnoreCase) >= 0 ||
                    aid.IndexOf("NormalToastView", StringComparison.OrdinalIgnoreCase) >= 0 ||
                    aid.IndexOf("NotificationItem", StringComparison.OrdinalIgnoreCase) >= 0 ||
                    (ct == ControlType.ListItem &&
                     aid.IndexOf("QuickAction", StringComparison.OrdinalIgnoreCase) < 0 &&
                     aid.IndexOf("Calendar", StringComparison.OrdinalIgnoreCase) < 0);

                if (isToastCard) {
                    Rect rect = Rect.Empty;
                    try { rect = el.Current.BoundingRectangle; } catch {}
                    if (!rect.IsEmpty && !double.IsNaN(rect.Width) && !double.IsInfinity(rect.Width) && rect.Width >= 140 && rect.Height >= 36) {
                        string combined = CollectElementText(el, 32);
                        if (!string.IsNullOrWhiteSpace(combined)) {
                            cards.Add(new NotifCandidate {
                                Element = el,
                                AutomationId = aid,
                                CombinedText = combined,
                                Bounds = rect
                            });
                            continue;
                        }
                    }
                }

                var children = new List<AutomationElement>();
                var child = walker.GetFirstChild(el);
                while (child != null) {
                    children.Add(child);
                    child = walker.GetNextSibling(child);
                }
                for (int i = children.Count - 1; i >= 0; i--) {
                    stack.Push(children[i]);
                }
            } catch {}
        }
        return cards;
    }

    public static string InvokeCard(NotifCandidate card) {
        if (card == null || card.Element == null) return "";
        AllowSetForegroundWindow(-1);

        // 1. Prefer native UIA InvokePattern (triggers Windows' exact notification click without moving mouse)
        try {
            object invObj;
            if (card.Element.TryGetCurrentPattern(InvokePattern.Pattern, out invObj) && invObj != null) {
                ((InvokePattern)invObj).Invoke();
                return "uia-invoke";
            }
        } catch {}

        // 2. Safe click on the left-center body of the toast card (well away from top-right Dismiss X button)
        try {
            Rect r = card.Bounds;
            if (!r.IsEmpty && r.Width >= 140 && r.Height >= 36) {
                int clickX = (int)Math.Round(r.Left + Math.Min(Math.Max(48.0, r.Width * 0.35), r.Width - 64.0));
                int clickY = (int)Math.Round(r.Top + (r.Height * 0.58));
                if (ClickPointPreservingCursor(clickX, clickY)) {
                    return "safe-click";
                }
            }
        } catch {}

        return "";
    }
}
'@

    [ActionCenterInvoker]::EnableDpiAwareness()

    # Detect Windows 11 (build >= 22000 -> Win+N) vs Windows 10 (build < 22000 -> Win+A)
    $osBuild = 22000
    try {
        $buildStr = (Get-ItemProperty -LiteralPath 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion' -Name 'CurrentBuildNumber' -ErrorAction SilentlyContinue).CurrentBuildNumber
        if ($buildStr -and [int]::TryParse([string]$buildStr, [ref]$osBuild)) { }
    } catch {}
    $openKeyVk = if ($osBuild -ge 22000) { [uint16]0x4E } else { [uint16]0x41 } # VK_N / VK_A

    # Check if Notification Center is already open; if not, open it.
    $openedByUs = $false
    $existingWins = [ActionCenterInvoker]::FindShellExperienceWindows()
    $cards = [System.Collections.Generic.List[ActionCenterInvoker+NotifCandidate]]::new()
    foreach ($hw in $existingWins) {
        foreach ($c in [ActionCenterInvoker]::FindNotificationCards($hw, 1600)) {
            $cards.Add($c)
        }
    }

    if ($cards.Count -eq 0) {
        [ActionCenterInvoker]::SendWinCombo($openKeyVk)
        $openedByUs = $true
        $sw = [System.Diagnostics.Stopwatch]::StartNew()
        $maxWait = if ($WaitMs -ge 250) { $WaitMs } else { 750 }
        while ($sw.ElapsedMilliseconds -lt $maxWait) {
            Start-Sleep -Milliseconds 45
            $wins = [ActionCenterInvoker]::FindShellExperienceWindows()
            foreach ($hw in $wins) {
                $found = [ActionCenterInvoker]::FindNotificationCards($hw, 1600)
                if ($found.Count -gt 0) {
                    foreach ($c in $found) { $cards.Add($c) }
                    break
                }
            }
            if ($cards.Count -gt 0) { break }
        }
    }

    if ($cards.Count -eq 0) {
        if ($openedByUs) { [ActionCenterInvoker]::SendEscape() }
        Write-Output '{"ok":false,"reason":"no-action-center-cards"}'
        exit 0
    }

    $bestCard = $null
    $bestScore = -1

    foreach ($card in $cards) {
        $normCard = ConvertTo-NormalizedMatchText $card.CombinedText
        if (-not $normCard) { continue }

        $score = 0
        $titleHit = $false
        $bodyHit = $false

        if ($normTitle.Length -ge 2 -and (Test-NormalizedPartMatch $card.CombinedText $Title)) {
            $score += 100
            $titleHit = $true
        }
        if ($bodyFirstLine.Length -ge 3 -and $normCard.Contains($bodyFirstLine)) {
            $score += 65
            $bodyHit = $true
        } elseif ($normBody.Length -ge 4 -and (Test-NormalizedPartMatch $card.CombinedText $Body)) {
            $score += 50
            $bodyHit = $true
        }
        if ($normApp.Length -ge 2 -and $normCard.Contains($normApp)) {
            $score += 25
        }

        $isQualifying = $titleHit -or ($bodyHit -and $score -ge 75)
        if ($isQualifying -and $score -gt $bestScore) {
            $bestScore = $score
            $bestCard = $card
        }
    }

    if ($null -eq $bestCard) {
        if ($openedByUs) { [ActionCenterInvoker]::SendEscape() }
        Write-Output (@{ ok = $false; reason = 'not-found-in-action-center'; scanned = $cards.Count } | ConvertTo-Json -Compress)
        exit 0
    }

    $strategy = [ActionCenterInvoker]::InvokeCard($bestCard)
    if ($strategy) {
        Write-Output (@{ ok = $true; method = 'action-center-uia'; strategy = $strategy; score = $bestScore } | ConvertTo-Json -Compress)
        exit 0
    }

    if ($openedByUs) { [ActionCenterInvoker]::SendEscape() }
    Write-Output '{"ok":false,"reason":"invoke-failed"}'
} catch {
    $msg = ($_.Exception.Message | Out-String).Trim()
    Write-Output (@{ ok = $false; reason = 'action-center-error'; error = $msg } | ConvertTo-Json -Compress)
}
