using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Windows;
using System.Windows.Automation;
using Microsoft.Win32;

internal static class BedoNotificationActivatorModule {
    [StructLayout(LayoutKind.Sequential)]
    private struct NOTIFICATION_USER_INPUT_DATA {
        [MarshalAs(UnmanagedType.LPWStr)] public string Key;
        [MarshalAs(UnmanagedType.LPWStr)] public string Value;
    }

    [ComImport, Guid("53E31837-6600-4A81-9395-75CFFE746F94"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface INotificationActivationCallback {
        void Activate(
            [In, MarshalAs(UnmanagedType.LPWStr)] string appUserModelId,
            [In, MarshalAs(UnmanagedType.LPWStr)] string invokedArgs,
            [In, MarshalAs(UnmanagedType.LPArray, SizeParamIndex = 3)] NOTIFICATION_USER_INPUT_DATA[] data,
            [In, MarshalAs(UnmanagedType.U4)] uint count
        );
    }

    [ComImport, Guid("2E941141-7F97-4756-BA1D-9DECDE894A3D"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface IApplicationActivationManager {
        [PreserveSig]
        int ActivateApplication(
            [In, MarshalAs(UnmanagedType.LPWStr)] string appUserModelId,
            [In, MarshalAs(UnmanagedType.LPWStr)] string arguments,
            [In] uint options,
            [Out] out uint processId
        );
    }

    private const uint INPUT_MOUSE = 0;
    private const uint INPUT_KEYBOARD = 1;
    private const uint MOUSEEVENTF_LEFTDOWN = 0x0002;
    private const uint MOUSEEVENTF_LEFTUP = 0x0004;
    private const uint KEYEVENTF_EXTENDEDKEY = 0x0001;
    private const uint KEYEVENTF_KEYUP = 0x0002;
    private const ushort VK_LWIN = 0x5B;
    private const ushort VK_ESCAPE = 0x1B;
    private const int SW_RESTORE = 9;
    private const int SW_SHOWMAXIMIZED = 3;
    private const int WPF_RESTORETOMAXIMIZED = 0x0002;

    [StructLayout(LayoutKind.Sequential)]
    private struct POINT { public int X; public int Y; }

    [StructLayout(LayoutKind.Sequential)]
    private struct RECT { public int Left, Top, Right, Bottom; }

    [StructLayout(LayoutKind.Sequential)]
    private struct WINDOWPLACEMENT {
        public int length;
        public int flags;
        public int showCmd;
        public POINT ptMinPosition;
        public POINT ptMaxPosition;
        public RECT rcNormalPosition;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct MOUSEINPUT {
        public int dx; public int dy; public uint mouseData; public uint dwFlags; public uint time; public IntPtr dwExtraInfo;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct KEYBDINPUT {
        public ushort wVk; public ushort wScan; public uint dwFlags; public uint time; public IntPtr dwExtraInfo;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct HARDWAREINPUT {
        public uint uMsg; public ushort wParamL; public ushort wParamH;
    }

    [StructLayout(LayoutKind.Explicit)]
    private struct InputUnion {
        [FieldOffset(0)] public MOUSEINPUT mi;
        [FieldOffset(0)] public KEYBDINPUT ki;
        [FieldOffset(0)] public HARDWAREINPUT hi;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct INPUT {
        public uint type;
        public InputUnion u;
    }

    private delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);

    [DllImport("user32.dll")] private static extern bool AllowSetForegroundWindow(int dwProcessId);
    [DllImport("user32.dll")] private static extern bool EnumWindows(EnumWindowsProc lpEnumFunc, IntPtr lParam);
    [DllImport("user32.dll")] private static extern bool IsWindowVisible(IntPtr hWnd);
    [DllImport("user32.dll")] private static extern bool IsIconic(IntPtr hWnd);
    [DllImport("user32.dll")] private static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
    [DllImport("user32.dll")] private static extern bool GetWindowPlacement(IntPtr hWnd, ref WINDOWPLACEMENT lpwndpl);
    [DllImport("user32.dll")] private static extern bool SetForegroundWindow(IntPtr hWnd);
    [DllImport("user32.dll")] private static extern bool BringWindowToTop(IntPtr hWnd);
    [DllImport("user32.dll")] private static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] private static extern IntPtr GetWindow(IntPtr hWnd, uint uCmd);
    [DllImport("user32.dll")] private static extern int GetWindowLong(IntPtr hWnd, int nIndex);
    [DllImport("user32.dll")] private static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId);
    [DllImport("user32.dll")] private static extern bool AttachThreadInput(uint idAttach, uint idAttachTo, bool fAttach);
    [DllImport("kernel32.dll")] private static extern uint GetCurrentThreadId();
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] private static extern int GetClassName(IntPtr hWnd, StringBuilder lpClassName, int nMaxCount);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] private static extern int GetWindowText(IntPtr hWnd, StringBuilder lpString, int nMaxCount);
    [DllImport("user32.dll")] private static extern int GetWindowTextLength(IntPtr hWnd);
    [DllImport("user32.dll")] private static extern bool GetWindowRect(IntPtr hWnd, out RECT lpRect);
    [DllImport("user32.dll")] private static extern bool GetCursorPos(out POINT lpPoint);
    [DllImport("user32.dll")] private static extern bool SetCursorPos(int X, int Y);
    [DllImport("user32.dll")] private static extern uint MapVirtualKey(uint uCode, uint uMapType);
    [DllImport("user32.dll", SetLastError = true)] private static extern uint SendInput(uint nInputs, INPUT[] pInputs, int cbSize);
    [DllImport("dwmapi.dll")] private static extern int DwmGetWindowAttribute(IntPtr hwnd, int dwAttribute, out int pvAttribute, int cbAttribute);

    [DllImport("ole32.dll")]
    private static extern int CoCreateInstance(
        [In] ref Guid rclsid,
        [MarshalAs(UnmanagedType.IUnknown)] object pUnkOuter,
        uint dwClsContext,
        [In] ref Guid riid,
        [MarshalAs(UnmanagedType.IUnknown)] out object ppv
    );

    [DllImport("ole32.dll")]
    private static extern int CoAllowSetForegroundWindow(
        [MarshalAs(UnmanagedType.IUnknown)] object pUnk,
        IntPtr lpvReserved
    );

    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)]
    private static extern int GetPackagesByPackageFamily(
        string packageFamilyName,
        ref uint count,
        IntPtr[] packageFullNames,
        ref uint bufferLength,
        char[] buffer
    );

    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)]
    private static extern int GetPackagePathByFullName(
        string packageFullName,
        ref uint pathLength,
        StringBuilder path
    );

    private static readonly Regex DedicatedHelperRe = new Regex(
        "(notification_helper|notification_click_helper|toast|wpn|runtimebroker|dllhost|svchost|explorer\\.exe|outlook|powertoys)",
        RegexOptions.IgnoreCase | RegexOptions.Compiled
    );

    private static string DecodeB64(string b64) {
        if (string.IsNullOrWhiteSpace(b64)) return "";
        try {
            return Encoding.UTF8.GetString(Convert.FromBase64String(b64.Trim()));
        } catch {
            return "";
        }
    }

    private static string NormalizeText(string text) {
        if (string.IsNullOrWhiteSpace(text)) return "";
        string s = Regex.Replace(text, "[\u200B-\u200D\uFEFF]", "");
        s = s.Replace('\u0130', 'i').Replace('\u0131', 'i').Replace('I', 'i');
        s = s.ToLowerInvariant();
        s = Regex.Replace(s, "[\u2010-\u2015\u2212]", "-");
        s = Regex.Replace(s, "[\u2018\u2019]", "'");
        s = Regex.Replace(s, "[\u201C\u201D]", "\"");
        s = Regex.Replace(s, "\\s+", " ").Trim();
        return s;
    }

    private static bool PartMatch(string haystack, string needle) {
        string h = NormalizeText(haystack);
        string n = NormalizeText(needle);
        if (h.Length == 0 || n.Length == 0) return false;
        if (n.Length >= 3 && h.Contains(n)) return true;
        if (n.Length >= 12) {
            string prefix = n.Substring(0, Math.Min(18, n.Length)).Trim();
            if (prefix.Length >= 8 && h.Contains(prefix)) return true;
        }
        return false;
    }

    private static string ResolveRegistryCustomActivator(string appId) {
        if (string.IsNullOrWhiteSpace(appId)) return "";
        var candidates = new List<string> { appId };
        var m = Regex.Match(appId, "^([^.!]+)\\.");
        if (m.Success) {
            string basePrefix = m.Groups[1].Value;
            if (!string.IsNullOrEmpty(basePrefix) && !candidates.Contains(basePrefix)) {
                candidates.Add(basePrefix);
            }
        }
        var roots = new[] { Registry.CurrentUser, Registry.LocalMachine };
        foreach (string cand in candidates) {
            foreach (var root in roots) {
                try {
                    using (var aumidRoot = root.OpenSubKey("Software\\Classes\\AppUserModelId", false)) {
                        if (aumidRoot == null) continue;
                        using (var sub = aumidRoot.OpenSubKey(cand, false)) {
                            if (sub == null) continue;
                            object val = sub.GetValue("CustomActivator", null);
                            if (val != null) {
                                string s = val.ToString().Trim();
                                if (s.Length > 0) return s;
                            }
                        }
                    }
                } catch {}
            }
        }
        return "";
    }

    private static string ResolvePackagedToastClsidFast(string appUserModelId) {
        if (string.IsNullOrWhiteSpace(appUserModelId)) return "";
        int bangIdx = appUserModelId.IndexOf('!');
        if (bangIdx <= 0) return "";
        string familyName = appUserModelId.Substring(0, bangIdx).Trim();
        string appEntryId = appUserModelId.Substring(bangIdx + 1).Trim();
        if (familyName.Length == 0) return "";

        try {
            uint count = 0;
            uint bufferLen = 0;
            int rc = GetPackagesByPackageFamily(familyName, ref count, null, ref bufferLen, null);
            if (rc != 122 || count == 0 || bufferLen == 0) return "";

            IntPtr[] ptrs = new IntPtr[count];
            char[] buf = new char[bufferLen];
            rc = GetPackagesByPackageFamily(familyName, ref count, ptrs, ref bufferLen, buf);
            if (rc != 0 || count == 0) return "";

            for (uint i = 0; i < count; i++) {
                if (ptrs[i] == IntPtr.Zero) continue;
                string fullName = Marshal.PtrToStringUni(ptrs[i]);
                if (string.IsNullOrWhiteSpace(fullName)) continue;

                uint pathLen = 0;
                int prc = GetPackagePathByFullName(fullName, ref pathLen, null);
                if (prc != 122 || pathLen == 0) continue;

                var pathSb = new StringBuilder((int)pathLen + 2);
                prc = GetPackagePathByFullName(fullName, ref pathLen, pathSb);
                if (prc != 0) continue;

                string manifestPath = Path.Combine(pathSb.ToString(), "AppxManifest.xml");
                if (!File.Exists(manifestPath)) continue;

                string xml = File.ReadAllText(manifestPath, Encoding.UTF8);
                if (string.IsNullOrEmpty(xml)) continue;

                if (!string.IsNullOrEmpty(appEntryId)) {
                    var blockMatch = Regex.Match(
                        xml,
                        "<Application\\b[^>]*\\bId\\s*=\\s*\"" + Regex.Escape(appEntryId) + "\"[^>]*>[\\s\\S]*?</Application>",
                        RegexOptions.IgnoreCase
                    );
                    if (blockMatch.Success) {
                        var mBlock = Regex.Match(blockMatch.Value, "ToastActivatorCLSID\\s*=\\s*\"([^\"]+)\"", RegexOptions.IgnoreCase);
                        if (mBlock.Success) return mBlock.Groups[1].Value.Trim();
                    }
                }

                var anyClsid = Regex.Match(xml, "ToastActivatorCLSID\\s*=\\s*\"([^\"]+)\"", RegexOptions.IgnoreCase);
                if (anyClsid.Success) return anyClsid.Groups[1].Value.Trim();
            }
        } catch {}
        return "";
    }

    private static bool RegKeyExists(RegistryKey root, string subPath) {
        try {
            using (var k = root.OpenSubKey(subPath, false)) {
                return k != null;
            }
        } catch {
            return false;
        }
    }

    private static string ReadLocalServerCmd(string guidB) {
        foreach (var root in new[] { Registry.CurrentUser, Registry.LocalMachine }) {
            try {
                using (var k = root.OpenSubKey("Software\\Classes\\CLSID\\" + guidB + "\\LocalServer32", false)) {
                    if (k == null) continue;
                    object val = k.GetValue("", null);
                    if (val != null) {
                        string s = val.ToString().Trim();
                        if (s.Length > 0) return s;
                    }
                }
            } catch {}
        }
        return "";
    }

    private static void ActivateToastWithTimeout(Guid clsid, string appId, string invokedArgs, int timeoutMs) {
        Exception workerError = null;
        bool completed = false;
        Thread worker = new Thread(() => {
            try {
                AllowSetForegroundWindow(-1);
                Guid iid = new Guid("53E31837-6600-4A81-9395-75CFFE746F94");
                object obj = null;
                int hr = CoCreateInstance(ref clsid, null, 5u, ref iid, out obj);
                if (hr < 0 || obj == null) {
                    Marshal.ThrowExceptionForHR(hr < 0 ? hr : -2147467259);
                }
                try {
                    try { CoAllowSetForegroundWindow(obj, IntPtr.Zero); } catch {}
                    var callback = (INotificationActivationCallback)obj;
                    callback.Activate(appId ?? "", invokedArgs ?? "", null, 0u);
                } finally {
                    try { Marshal.ReleaseComObject(obj); } catch {}
                }
                completed = true;
            } catch (Exception ex) {
                workerError = ex;
            }
        });
        worker.IsBackground = true;
        worker.SetApartmentState(ApartmentState.STA);
        worker.Start();
        int waitMs = timeoutMs > 200 ? timeoutMs : 2500;
        if (!worker.Join(waitMs)) {
            throw new TimeoutException("COM toast activation timed out after " + waitMs + "ms");
        }
        if (workerError != null) throw workerError;
        if (!completed) throw new Exception("COM toast activation did not complete");
    }

    private static uint ActivatePackagedApp(string appUserModelId, string arguments) {
        AllowSetForegroundWindow(-1);
        Guid clsid = new Guid("45BA127D-10A8-46EA-8AB7-56EA9078943C");
        Guid iid = new Guid("2E941141-7F97-4756-BA1D-9DECDE894A3D");
        object obj = null;
        int hr = CoCreateInstance(ref clsid, null, 4u, ref iid, out obj);
        if (hr < 0 || obj == null) {
            hr = CoCreateInstance(ref clsid, null, 5u, ref iid, out obj);
        }
        if (hr < 0 || obj == null) {
            Marshal.ThrowExceptionForHR(hr < 0 ? hr : -2147467259);
        }
        try {
            try { CoAllowSetForegroundWindow(obj, IntPtr.Zero); } catch {}
            var mgr = (IApplicationActivationManager)obj;
            uint procId = 0;
            int actHr = mgr.ActivateApplication(appUserModelId ?? "", arguments ?? "", 0u, out procId);
            if (actHr < 0) Marshal.ThrowExceptionForHR(actHr);
            return procId;
        } finally {
            try { Marshal.ReleaseComObject(obj); } catch {}
        }
    }

    public static void HandleComCommand(int seq, string payload, Action<string> emit) {
        var thread = new Thread(() => {
            var sb = new StringBuilder(192);
            try {
                string[] parts = (payload ?? "").Split('|');
                string clsid = parts.Length > 0 ? DecodeB64(parts[0]).Trim() : "";
                string appId = parts.Length > 1 ? DecodeB64(parts[1]).Trim() : "";
                string invokedArgs = parts.Length > 2 ? DecodeB64(parts[2]) : "";
                bool comOnly = parts.Length > 3 && parts[3] == "1";
                int timeoutMs = 2500;
                if (parts.Length > 4) int.TryParse(parts[4], NumberStyles.Integer, CultureInfo.InvariantCulture, out timeoutMs);

                bool isPackaged = appId.IndexOf('!') > 0;
                if (clsid.Length == 0 && appId.Length > 0) {
                    clsid = ResolveRegistryCustomActivator(appId);
                }
                if (clsid.Length == 0 && isPackaged) {
                    clsid = ResolvePackagedToastClsidFast(appId);
                }

                Guid clsidGuid = Guid.Empty;
                bool hasValidClsid = clsid.Length > 0 && Guid.TryParse(clsid, out clsidGuid) && clsidGuid != Guid.Empty;
                if (!hasValidClsid && !isPackaged) {
                    EmitResult(emit, seq, false, "", "", 0, "no-clsid-or-aumid");
                    return;
                }

                bool shouldAttemptCom = false;
                if (hasValidClsid) {
                    string guidB = clsidGuid.ToString("B");
                    bool isPackagedCom =
                        RegKeyExists(Registry.LocalMachine, "SOFTWARE\\Classes\\PackagedCom\\ClassIndex\\" + guidB) ||
                        RegKeyExists(Registry.CurrentUser, "Software\\Classes\\PackagedCom\\ClassIndex\\" + guidB);
                    bool hasInproc =
                        RegKeyExists(Registry.CurrentUser, "Software\\Classes\\CLSID\\" + guidB + "\\InprocServer32") ||
                        RegKeyExists(Registry.LocalMachine, "SOFTWARE\\Classes\\CLSID\\" + guidB + "\\InprocServer32");
                    string localServerCmd = ReadLocalServerCmd(guidB);
                    bool isDedicatedHelper = localServerCmd.Length > 0 && DedicatedHelperRe.IsMatch(localServerCmd);
                    if (isPackagedCom || hasInproc || isDedicatedHelper || !string.IsNullOrEmpty(invokedArgs)) {
                        shouldAttemptCom = true;
                    } else if (!isPackaged) {
                        EmitResult(emit, seq, false, "", guidB, 0, "skip-empty-app-exe-com");
                        return;
                    }
                }

                if (shouldAttemptCom && hasValidClsid) {
                    try {
                        ActivateToastWithTimeout(clsidGuid, appId, invokedArgs, timeoutMs);
                        EmitResult(emit, seq, true, "com-toast-activator", clsidGuid.ToString("B"), 0, "");
                        return;
                    } catch (Exception ex) {
                        if (!isPackaged || comOnly) {
                            EmitResult(emit, seq, false, "", "", 0, "com-activate-error:" + ex.Message);
                            return;
                        }
                    }
                }

                if (isPackaged && !comOnly) {
                    uint pid = ActivatePackagedApp(appId, invokedArgs);
                    EmitResult(emit, seq, true, "uwp-activation-manager", "", pid, "");
                    return;
                }

                EmitResult(emit, seq, false, "", "", 0, "no-activator");
            } catch (Exception ex) {
                EmitResult(emit, seq, false, "", "", 0, "com-error:" + ex.Message);
            }
        });
        thread.IsBackground = true;
        thread.SetApartmentState(ApartmentState.STA);
        thread.Start();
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

    private static void SendWinCombo(ushort keyVk) {
        int cb = Marshal.SizeOf(typeof(INPUT));
        var seq = new INPUT[] {
            MakeKey(VK_LWIN, false, true),
            MakeKey(keyVk, false, false),
            MakeKey(keyVk, true, false),
            MakeKey(VK_LWIN, true, true)
        };
        SendInput((uint)seq.Length, seq, cb);
    }

    private static void SendEscape() {
        int cb = Marshal.SizeOf(typeof(INPUT));
        var seq = new INPUT[] {
            MakeKey(VK_ESCAPE, false, false),
            MakeKey(VK_ESCAPE, true, false)
        };
        SendInput((uint)seq.Length, seq, cb);
    }

    private static bool ClickPointPreservingCursor(int x, int y) {
        POINT orig;
        bool hasOrig = GetCursorPos(out orig);
        int cb = Marshal.SizeOf(typeof(INPUT));
        try {
            if (!SetCursorPos(x, y)) return false;
            Thread.Sleep(8);
            var clicks = new INPUT[] {
                new INPUT { type = INPUT_MOUSE, u = new InputUnion { mi = new MOUSEINPUT { dwFlags = MOUSEEVENTF_LEFTDOWN } } },
                new INPUT { type = INPUT_MOUSE, u = new InputUnion { mi = new MOUSEINPUT { dwFlags = MOUSEEVENTF_LEFTUP } } }
            };
            uint sent = SendInput((uint)clicks.Length, clicks, cb);
            Thread.Sleep(20);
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
            if (DwmGetWindowAttribute(hWnd, 14, out cloaked, 4) == 0) return cloaked != 0;
        } catch {}
        return false;
    }

    private static List<IntPtr> FindShellExperienceWindows() {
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

    private sealed class NotifCard {
        public AutomationElement Element;
        public string CombinedText;
        public Rect Bounds;
    }

    private static string CollectElementText(AutomationElement root, int maxChildren) {
        var sb = new StringBuilder(256);
        try {
            string selfName = root.Current.Name;
            if (!string.IsNullOrWhiteSpace(selfName)) sb.Append(selfName).Append('\n');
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
                    if (!string.IsNullOrWhiteSpace(name)) sb.Append(name).Append('\n');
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

    private static List<NotifCard> FindNotificationCards(IntPtr hwnd, int maxNodes) {
        var cards = new List<NotifCard>();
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
                            cards.Add(new NotifCard { Element = el, CombinedText = combined, Bounds = rect });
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
                for (int i = children.Count - 1; i >= 0; i--) stack.Push(children[i]);
            } catch {}
        }
        return cards;
    }

    public static void HandleActionCenterCommand(int seq, string payload, Action<string> emit) {
        var thread = new Thread(() => {
            try {
                string[] parts = (payload ?? "").Split('|');
                string appName = parts.Length > 0 ? DecodeB64(parts[0]).Trim() : "";
                string title = parts.Length > 1 ? DecodeB64(parts[1]).Trim() : "";
                string body = parts.Length > 2 ? DecodeB64(parts[2]).Trim() : "";
                int waitMs = 650;
                if (parts.Length > 3) int.TryParse(parts[3], NumberStyles.Integer, CultureInfo.InvariantCulture, out waitMs);

                string normTitle = NormalizeText(title);
                string normBody = NormalizeText(body);
                string normApp = NormalizeText(appName);
                string bodyFirstLine = "";
                if (body.Length > 0) {
                    foreach (string rawLine in body.Split(new[] { '\r', '\n' }, StringSplitOptions.RemoveEmptyEntries)) {
                        string nl = NormalizeText(rawLine);
                        if (nl.Length >= 3) {
                            bodyFirstLine = nl.Length > 64 ? nl.Substring(0, 64).Trim() : nl;
                            break;
                        }
                    }
                }

                if (normTitle.Length < 2 && bodyFirstLine.Length < 3) {
                    EmitResult(emit, seq, false, "", "", 0, "insufficient-criteria");
                    return;
                }

                int osBuild = 22000;
                try {
                    using (var k = Registry.LocalMachine.OpenSubKey("SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion", false)) {
                        object b = k != null ? k.GetValue("CurrentBuildNumber", null) : null;
                        if (b != null) int.TryParse(b.ToString(), out osBuild);
                    }
                } catch {}
                ushort openKeyVk = osBuild >= 22000 ? (ushort)0x4E : (ushort)0x41;

                bool openedByUs = false;
                var cards = new List<NotifCard>();
                foreach (var hw in FindShellExperienceWindows()) {
                    cards.AddRange(FindNotificationCards(hw, 1600));
                }

                if (cards.Count == 0) {
                    SendWinCombo(openKeyVk);
                    openedByUs = true;
                    var sw = Stopwatch.StartNew();
                    int maxWait = waitMs >= 250 ? waitMs : 650;
                    while (sw.ElapsedMilliseconds < maxWait) {
                        Thread.Sleep(25);
                        foreach (var hw in FindShellExperienceWindows()) {
                            var found = FindNotificationCards(hw, 1600);
                            if (found.Count > 0) {
                                cards.AddRange(found);
                                break;
                            }
                        }
                        if (cards.Count > 0) break;
                    }
                }

                if (cards.Count == 0) {
                    if (openedByUs) SendEscape();
                    EmitResult(emit, seq, false, "", "", 0, "no-action-center-cards");
                    return;
                }

                NotifCard best = null;
                int bestScore = -1;
                foreach (var card in cards) {
                    string normCard = NormalizeText(card.CombinedText);
                    if (normCard.Length == 0) continue;
                    int score = 0;
                    bool titleHit = false;
                    bool bodyHit = false;
                    if (normTitle.Length >= 2 && PartMatch(card.CombinedText, title)) {
                        score += 100;
                        titleHit = true;
                    }
                    if (bodyFirstLine.Length >= 3 && normCard.Contains(bodyFirstLine)) {
                        score += 65;
                        bodyHit = true;
                    } else if (normBody.Length >= 4 && PartMatch(card.CombinedText, body)) {
                        score += 50;
                        bodyHit = true;
                    }
                    if (normApp.Length >= 2 && normCard.Contains(normApp)) {
                        score += 25;
                    }
                    bool qualifies = titleHit || (bodyHit && score >= 75);
                    if (qualifies && score > bestScore) {
                        bestScore = score;
                        best = card;
                    }
                }

                if (best == null) {
                    if (openedByUs) SendEscape();
                    EmitResult(emit, seq, false, "", "", 0, "not-found-in-action-center");
                    return;
                }

                AllowSetForegroundWindow(-1);
                string strategy = "";
                try {
                    object invObj;
                    if (best.Element.TryGetCurrentPattern(InvokePattern.Pattern, out invObj) && invObj != null) {
                        ((InvokePattern)invObj).Invoke();
                        strategy = "uia-invoke";
                    }
                } catch {}

                if (strategy.Length == 0) {
                    Rect r = best.Bounds;
                    if (!r.IsEmpty && r.Width >= 140 && r.Height >= 36) {
                        int clickX = (int)Math.Round(r.Left + Math.Min(Math.Max(48.0, r.Width * 0.35), r.Width - 64.0));
                        int clickY = (int)Math.Round(r.Top + (r.Height * 0.58));
                        if (ClickPointPreservingCursor(clickX, clickY)) {
                            strategy = "safe-click";
                        }
                    }
                }

                if (strategy.Length > 0) {
                    EmitResult(emit, seq, true, "action-center-uia:" + strategy, "", 0, "");
                    return;
                }

                if (openedByUs) SendEscape();
                EmitResult(emit, seq, false, "", "", 0, "invoke-failed");
            } catch (Exception ex) {
                EmitResult(emit, seq, false, "", "", 0, "action-center-error:" + ex.Message);
            }
        });
        thread.IsBackground = true;
        thread.SetApartmentState(ApartmentState.MTA);
        thread.Start();
    }

    private static bool ForceFocusWindow(IntPtr hWnd) {
        if (hWnd == IntPtr.Zero) return false;
        AllowSetForegroundWindow(-1);
        if (IsIconic(hWnd)) {
            var wp = new WINDOWPLACEMENT();
            wp.length = Marshal.SizeOf(typeof(WINDOWPLACEMENT));
            bool restoreMax = GetWindowPlacement(hWnd, ref wp) && ((wp.flags & WPF_RESTORETOMAXIMIZED) != 0);
            ShowWindow(hWnd, restoreMax ? SW_SHOWMAXIMIZED : SW_RESTORE);
        }
        IntPtr fg = GetForegroundWindow();
        uint dummy;
        uint fgThread = fg != IntPtr.Zero ? GetWindowThreadProcessId(fg, out dummy) : 0;
        uint curThread = GetCurrentThreadId();
        bool attached = false;
        if (fgThread != 0 && fgThread != curThread) {
            attached = AttachThreadInput(curThread, fgThread, true);
        }
        BringWindowToTop(hWnd);
        bool ok = SetForegroundWindow(hWnd);
        if (attached) AttachThreadInput(curThread, fgThread, false);
        return ok;
    }

    private static int TokenOverlapScore(string haystack, string needle) {
        string h = NormalizeText(haystack);
        string n = NormalizeText(needle);
        if (h.Length == 0 || n.Length == 0) return 0;
        var rawTokens = Regex.Split(n, "[^a-z0-9\u00C0-\u024F\u0400-\u04FF]+");
        var seen = new HashSet<string>();
        int total = 0;
        int hits = 0;
        foreach (string tok in rawTokens) {
            if (tok.Length < 3 || !seen.Add(tok)) continue;
            total++;
            if (h.Contains(tok)) hits++;
        }
        if (total == 0 || hits == 0) return 0;
        if (total == 1) return hits > 0 && n.Length >= 4 ? 40 : 0;
        return (int)Math.Round((60.0 * hits) / total);
    }

    public static void HandleRaiseAppCommand(int seq, string payload, Action<string> emit) {
        var thread = new Thread(() => {
            try {
                string[] parts = (payload ?? "").Split('|');
                string procHint = parts.Length > 0 ? DecodeB64(parts[0]).Trim().ToLowerInvariant() : "";
                string appName = parts.Length > 1 ? DecodeB64(parts[1]).Trim().ToLowerInvariant() : "";
                string title = parts.Length > 2 ? DecodeB64(parts[2]).Trim() : "";
                uint targetPid = 0;
                if (parts.Length > 3) uint.TryParse(parts[3], NumberStyles.Integer, CultureInfo.InvariantCulture, out targetPid);
                string body = parts.Length > 4 ? DecodeB64(parts[4]).Trim() : "";
                bool skipIfForeground = parts.Length <= 5 || parts[5] != "0";

                var targetPids = new HashSet<uint>();
                if (targetPid > 0) targetPids.Add(targetPid);
                if (procHint.Length >= 2) {
                    try {
                        foreach (var p in Process.GetProcessesByName(procHint)) targetPids.Add((uint)p.Id);
                    } catch {}
                }
                if (targetPids.Count == 0 && appName.Length >= 2) {
                    string compactApp = Regex.Replace(appName, "\\s+", "");
                    foreach (string cand in new[] { appName, compactApp }) {
                        if (cand.Length < 2) continue;
                        try {
                            foreach (var p in Process.GetProcessesByName(cand)) targetPids.Add((uint)p.Id);
                        } catch {}
                    }
                }

                IntPtr fgHwnd = GetForegroundWindow();
                if (skipIfForeground && fgHwnd != IntPtr.Zero && targetPids.Count > 0 && !IsIconic(fgHwnd)) {
                    uint fgPid;
                    GetWindowThreadProcessId(fgHwnd, out fgPid);
                    if (targetPids.Contains(fgPid)) {
                        EmitResult(emit, seq, true, "already-foreground", "", fgPid, "");
                        return;
                    }
                }

                IntPtr bestHwnd = IntPtr.Zero;
                int bestScore = -1;
                EnumWindows((hWnd, lParam) => {
                    if (!IsWindowVisible(hWnd)) return true;
                    bool isMin = IsIconic(hWnd);
                    if (!isMin && IsCloaked(hWnd)) return true;
                    int exStyle = GetWindowLong(hWnd, -20);
                    if ((exStyle & 0x00000080) != 0) return true; // WS_EX_TOOLWINDOW
                    if (GetWindow(hWnd, 4) != IntPtr.Zero) return true; // GW_OWNER

                    int len = GetWindowTextLength(hWnd);
                    if (len <= 0) return true;
                    var sb = new StringBuilder(len + 1);
                    GetWindowText(hWnd, sb, sb.Capacity);
                    string wTitle = sb.ToString();

                    uint pid;
                    GetWindowThreadProcessId(hWnd, out pid);

                    bool pidMatch = targetPids.Contains(pid);
                    bool appTitleMatch = appName.Length >= 3 && wTitle.ToLowerInvariant().Contains(appName);
                    if (!pidMatch && !appTitleMatch) return true;

                    int score = pidMatch ? 100 : 70;
                    if (appTitleMatch) score += 20;
                    if (title.Length >= 3 && PartMatch(wTitle, title)) {
                        score += 90;
                    } else {
                        int tokTitle = TokenOverlapScore(wTitle, title);
                        int tokBody = TokenOverlapScore(wTitle, body);
                        score += Math.Max(tokTitle, tokBody);
                    }

                    if (score > bestScore) {
                        bestScore = score;
                        bestHwnd = hWnd;
                    }
                    return true;
                }, IntPtr.Zero);

                if (bestHwnd != IntPtr.Zero) {
                    ForceFocusWindow(bestHwnd);
                    EmitResult(emit, seq, true, "native-raise", "", 0, "");
                    return;
                }
                EmitResult(emit, seq, false, "", "", 0, "no-window");
            } catch (Exception ex) {
                EmitResult(emit, seq, false, "", "", 0, "raise-error:" + ex.Message);
            }
        });
        thread.IsBackground = true;
        thread.Start();
    }

    private static void EmitResult(Action<string> emit, int seq, bool ok, string method, string clsid, uint pid, string reason) {
        if (emit == null) return;
        var sb = new StringBuilder(192);
        sb.Append('{');
        JsonUtil.AppendKvString(sb, "event", "notif-cmd-result", false);
        JsonUtil.AppendKvLong(sb, "seq", seq, true);
        JsonUtil.AppendKvBool(sb, "ok", ok, true);
        if (!string.IsNullOrEmpty(method)) JsonUtil.AppendKvString(sb, "method", method, true);
        if (!string.IsNullOrEmpty(clsid)) JsonUtil.AppendKvString(sb, "clsid", clsid, true);
        if (pid > 0) JsonUtil.AppendKvLong(sb, "pid", pid, true);
        if (!string.IsNullOrEmpty(reason)) JsonUtil.AppendKvString(sb, "reason", reason, true);
        sb.Append('}');
        emit(sb.ToString());
    }
}
