using System;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Windows.Automation;
using System.Windows.Automation.Text;
using System.Windows.Forms;

public sealed class PeekSelectionWatcherWindow : NativeWindow, IDisposable {
    private const int WH_KEYBOARD_LL = 13;
    private const int WH_MOUSE_LL = 14;

    private const int WM_DESTROY = 0x0002;
    private const int WM_CLOSE = 0x0010;
    private const int WM_KEYDOWN = 0x0100;
    private const int WM_KEYUP = 0x0101;
    private const int WM_SYSKEYDOWN = 0x0104;
    private const int WM_SYSKEYUP = 0x0105;
    private const int WM_MOUSEMOVE = 0x0200;
    private const int WM_LBUTTONDOWN = 0x0201;
    private const int WM_LBUTTONUP = 0x0202;
    private const int WM_CLIPBOARDUPDATE = 0x031D;
    private const int WM_APP_TRIGGER_SELECTION = 0x8001;

    private const uint EVENT_OBJECT_TEXTSELECTIONCHANGED = 0x8014;
    private const uint WINEVENT_OUTOFCONTEXT = 0x0000;

    private const int VK_SHIFT = 0x10;
    private const int VK_CONTROL = 0x11;
    private const int VK_LSHIFT = 0xA0;
    private const int VK_RSHIFT = 0xA1;
    private const int VK_LCONTROL = 0xA2;
    private const int VK_RCONTROL = 0xA3;
    private const int VK_PRIOR = 0x21;
    private const int VK_NEXT = 0x22;
    private const int VK_END = 0x23;
    private const int VK_HOME = 0x24;
    private const int VK_LEFT = 0x25;
    private const int VK_UP = 0x26;
    private const int VK_RIGHT = 0x27;
    private const int VK_DOWN = 0x28;
    private const int VK_A = 0x41;

    private const uint SYNCHRONIZE = 0x00100000;
    private const uint INFINITE = 0xFFFFFFFF;

    [StructLayout(LayoutKind.Sequential)]
    private struct POINT {
        public int X;
        public int Y;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct MSLLHOOKSTRUCT {
        public POINT pt;
        public uint mouseData;
        public uint flags;
        public uint time;
        public IntPtr dwExtraInfo;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct KBDLLHOOKSTRUCT {
        public uint vkCode;
        public uint scanCode;
        public uint flags;
        public uint time;
        public IntPtr dwExtraInfo;
    }

    private delegate IntPtr LowLevelHookProc(int nCode, IntPtr wParam, IntPtr lParam);
    private delegate void WinEventDelegate(
        IntPtr hWinEventHook,
        uint eventType,
        IntPtr hwnd,
        int idObject,
        int idChild,
        uint dwEventThread,
        uint dwmsEventTime
    );

    [DllImport("user32.dll", SetLastError = true)]
    private static extern IntPtr SetWindowsHookEx(int idHook, LowLevelHookProc lpfn, IntPtr hMod, uint dwThreadId);

    [DllImport("user32.dll", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool UnhookWindowsHookEx(IntPtr hhk);

    [DllImport("user32.dll")]
    private static extern IntPtr CallNextHookEx(IntPtr hhk, int nCode, IntPtr wParam, IntPtr lParam);

    [DllImport("user32.dll")]
    private static extern IntPtr SetWinEventHook(
        uint eventMin,
        uint eventMax,
        IntPtr hmodWinEventProc,
        WinEventDelegate lpfnWinEventProc,
        uint idProcess,
        uint idThread,
        uint dwFlags
    );

    [DllImport("user32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool UnhookWinEvent(IntPtr hWinEventHook);

    [DllImport("user32.dll", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool AddClipboardFormatListener(IntPtr hwnd);

    [DllImport("user32.dll", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool RemoveClipboardFormatListener(IntPtr hwnd);

    [DllImport("user32.dll", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool PostMessage(IntPtr hWnd, int Msg, IntPtr wParam, IntPtr lParam);

    [DllImport("user32.dll")]
    private static extern IntPtr GetForegroundWindow();

    [DllImport("user32.dll")]
    private static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId);

    [DllImport("user32.dll")]
    private static extern uint GetDoubleClickTime();

    [DllImport("user32.dll")]
    private static extern short GetAsyncKeyState(int vKey);

    [DllImport("kernel32.dll", CharSet = CharSet.Auto, SetLastError = true)]
    private static extern IntPtr GetModuleHandle(string lpModuleName);

    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern IntPtr OpenProcess(uint dwDesiredAccess, [MarshalAs(UnmanagedType.Bool)] bool bInheritHandle, uint dwProcessId);

    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern uint WaitForSingleObject(IntPtr hHandle, uint dwMilliseconds);

    [DllImport("kernel32.dll", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool CloseHandle(IntPtr hObject);

    [DllImport("psapi.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool EmptyWorkingSet(IntPtr hProcess);

    [DllImport("kernel32.dll")]
    private static extern IntPtr GetCurrentProcess();

    private readonly int _electronPid;
    private readonly System.Windows.Forms.Timer _selectionDebounceTimer;
    private readonly object _stdoutLock = new object();
    private readonly StreamWriter _utf8Out;

    private readonly LowLevelHookProc _mouseProc;
    private readonly LowLevelHookProc _keyboardProc;
    private readonly WinEventDelegate _winEventProc;

    private IntPtr _mouseHook = IntPtr.Zero;
    private IntPtr _keyboardHook = IntPtr.Zero;
    private IntPtr _winEventHook = IntPtr.Zero;
    private bool _clipboardListenerActive = false;
    private bool _disposed = false;

    private int _mouseDownX = 0;
    private int _mouseDownY = 0;
    private bool _mouseIsDown = false;
    private long _lastClickDownMs = 0;
    private int _lastClickX = 0;
    private int _lastClickY = 0;
    private int _clickCount = 0;
    private long _lastOrdinaryClickUpMs = 0;
    private long _lastGestureMs = 0;

    private bool _shiftDown = false;
    private bool _ctrlDown = false;
    private bool _pendingShiftNav = false;
    private bool _pendingCtrlA = false;

    private readonly Action<string> _customEmit;
    public PeekSelectionWatcherWindow(int electronPid, Action<string> customEmit = null) {
        _customEmit = customEmit;
        _electronPid = electronPid;
        _utf8Out = new StreamWriter(Console.OpenStandardOutput(), new UTF8Encoding(false));
        _utf8Out.AutoFlush = true;
        _mouseProc = MouseHookCallback;
        _keyboardProc = KeyboardHookCallback;
        _winEventProc = WinEventCallback;

        _selectionDebounceTimer = new System.Windows.Forms.Timer();
        _selectionDebounceTimer.Interval = 180;
        _selectionDebounceTimer.Tick += OnSelectionDebounceTick;

        CreateParams cp = new CreateParams();
        cp.Caption = "BedoPeekWatcherHiddenWindow";
        CreateHandle(cp);

        if (this.Handle != IntPtr.Zero) {
            _clipboardListenerActive = AddClipboardFormatListener(this.Handle);

            IntPtr moduleHandle = GetModuleHandle(null);
            _mouseHook = SetWindowsHookEx(WH_MOUSE_LL, _mouseProc, moduleHandle, 0);
            _keyboardHook = SetWindowsHookEx(WH_KEYBOARD_LL, _keyboardProc, moduleHandle, 0);
            _winEventHook = SetWinEventHook(
                EVENT_OBJECT_TEXTSELECTIONCHANGED,
                EVENT_OBJECT_TEXTSELECTIONCHANGED,
                IntPtr.Zero,
                _winEventProc,
                0,
                0,
                WINEVENT_OUTOFCONTEXT
            );
        }
    }

    public static void TrimWorkingSet() {
        try {
            GC.Collect(1, GCCollectionMode.Optimized);
            EmptyWorkingSet(GetCurrentProcess());
        } catch {
        }
    }

    public void StartExitMonitors() {
        IntPtr hwnd = this.Handle;
        if (hwnd == IntPtr.Zero) return;

        Thread stdinThread = new Thread(() => {
            try {
                using (Stream stdin = Console.OpenStandardInput()) {
                    byte[] buffer = new byte[256];
                    while (stdin.Read(buffer, 0, buffer.Length) > 0) { }
                }
            } catch {
            } finally {
                PostMessage(hwnd, WM_CLOSE, IntPtr.Zero, IntPtr.Zero);
            }
        });
        stdinThread.IsBackground = true;
        stdinThread.Start();

        if (_electronPid > 0) {
            Thread parentThread = new Thread(() => {
                IntPtr hProc = IntPtr.Zero;
                try {
                    hProc = OpenProcess(SYNCHRONIZE, false, (uint)_electronPid);
                    if (hProc != IntPtr.Zero) {
                        WaitForSingleObject(hProc, INFINITE);
                        PostMessage(hwnd, WM_CLOSE, IntPtr.Zero, IntPtr.Zero);
                    }
                } catch {
                } finally {
                    if (hProc != IntPtr.Zero) {
                        try { CloseHandle(hProc); } catch { }
                    }
                }
            });
            parentThread.IsBackground = true;
            parentThread.Start();
        }
    }

    private static long NowMs() {
        return DateTime.UtcNow.Ticks / TimeSpan.TicksPerMillisecond;
    }

    private static bool IsNavigationKey(int vk) {
        return vk >= VK_PRIOR && vk <= VK_DOWN;
    }

    private static bool IsShiftKey(int vk) {
        return vk == VK_SHIFT || vk == VK_LSHIFT || vk == VK_RSHIFT;
    }

    private static bool IsCtrlKey(int vk) {
        return vk == VK_CONTROL || vk == VK_LCONTROL || vk == VK_RCONTROL;
    }

    private static bool IsKeyDownAsync(int vk) {
        return (GetAsyncKeyState(vk) & 0x8000) != 0;
    }

    private IntPtr MouseHookCallback(int nCode, IntPtr wParam, IntPtr lParam) {
        if (nCode >= 0) {
            int msg = wParam.ToInt32();
            if (msg == WM_MOUSEMOVE) {
                return CallNextHookEx(_mouseHook, nCode, wParam, lParam);
            }
            if (msg == WM_LBUTTONDOWN) {
                MSLLHOOKSTRUCT info = (MSLLHOOKSTRUCT)Marshal.PtrToStructure(lParam, typeof(MSLLHOOKSTRUCT));
                long nowMs = NowMs();
                uint rawDbl = GetDoubleClickTime();
                long dblMs = rawDbl > 0 ? rawDbl : 500;
                int dClickX = Math.Abs(info.pt.X - _lastClickX);
                int dClickY = Math.Abs(info.pt.Y - _lastClickY);
                if ((nowMs - _lastClickDownMs) <= dblMs && dClickX <= 6 && dClickY <= 6) {
                    _clickCount++;
                } else {
                    _clickCount = 1;
                }
                _lastClickDownMs = nowMs;
                _lastClickX = info.pt.X;
                _lastClickY = info.pt.Y;
                _mouseDownX = info.pt.X;
                _mouseDownY = info.pt.Y;
                _mouseIsDown = true;
            } else if (msg == WM_LBUTTONUP) {
                if (_mouseIsDown) {
                    _mouseIsDown = false;
                    MSLLHOOKSTRUCT info = (MSLLHOOKSTRUCT)Marshal.PtrToStructure(lParam, typeof(MSLLHOOKSTRUCT));
                    int dx = Math.Abs(info.pt.X - _mouseDownX);
                    int dy = Math.Abs(info.pt.Y - _mouseDownY);
                    long nowMs = NowMs();
                    if (dx > 4 || dy > 4 || _clickCount >= 2) {
                        _lastGestureMs = nowMs;
                        PostMessage(this.Handle, WM_APP_TRIGGER_SELECTION, IntPtr.Zero, IntPtr.Zero);
                    } else {
                        _lastOrdinaryClickUpMs = nowMs;
                    }
                }
            }
        }
        return CallNextHookEx(_mouseHook, nCode, wParam, lParam);
    }

    private IntPtr KeyboardHookCallback(int nCode, IntPtr wParam, IntPtr lParam) {
        if (nCode >= 0) {
            int msg = wParam.ToInt32();
            bool isDown = (msg == WM_KEYDOWN || msg == WM_SYSKEYDOWN);
            bool isUp = (msg == WM_KEYUP || msg == WM_SYSKEYUP);
            if (isDown || isUp) {
                KBDLLHOOKSTRUCT info = (KBDLLHOOKSTRUCT)Marshal.PtrToStructure(lParam, typeof(KBDLLHOOKSTRUCT));
                int vk = (int)info.vkCode;
                if (isDown) {
                    if (IsShiftKey(vk)) {
                        _shiftDown = true;
                    } else if (IsCtrlKey(vk)) {
                        _ctrlDown = true;
                    } else if (IsNavigationKey(vk) && (_shiftDown || IsKeyDownAsync(VK_SHIFT))) {
                        _pendingShiftNav = true;
                    } else if (vk == VK_A && (_ctrlDown || IsKeyDownAsync(VK_CONTROL))) {
                        _pendingCtrlA = true;
                    }
                } else {
                    if (IsShiftKey(vk)) {
                        _shiftDown = false;
                        if (_pendingShiftNav) {
                            _pendingShiftNav = false;
                            _lastGestureMs = NowMs();
                            PostMessage(this.Handle, WM_APP_TRIGGER_SELECTION, IntPtr.Zero, IntPtr.Zero);
                        }
                    } else if (IsCtrlKey(vk)) {
                        _ctrlDown = false;
                        if (_pendingCtrlA) {
                            _pendingCtrlA = false;
                            _lastGestureMs = NowMs();
                            PostMessage(this.Handle, WM_APP_TRIGGER_SELECTION, IntPtr.Zero, IntPtr.Zero);
                        }
                    } else if (IsNavigationKey(vk) && (_shiftDown || IsKeyDownAsync(VK_SHIFT) || _pendingShiftNav)) {
                        _pendingShiftNav = false;
                        _lastGestureMs = NowMs();
                        PostMessage(this.Handle, WM_APP_TRIGGER_SELECTION, IntPtr.Zero, IntPtr.Zero);
                    } else if (vk == VK_A && (_ctrlDown || IsKeyDownAsync(VK_CONTROL) || _pendingCtrlA)) {
                        _pendingCtrlA = false;
                        _lastGestureMs = NowMs();
                        PostMessage(this.Handle, WM_APP_TRIGGER_SELECTION, IntPtr.Zero, IntPtr.Zero);
                    }
                }
            }
        }
        return CallNextHookEx(_keyboardHook, nCode, wParam, lParam);
    }

    private void WinEventCallback(
        IntPtr hWinEventHook,
        uint eventType,
        IntPtr hwnd,
        int idObject,
        int idChild,
        uint dwEventThread,
        uint dwmsEventTime
    ) {
        if (eventType != EVENT_OBJECT_TEXTSELECTIONCHANGED || _mouseIsDown) return;
        if (hwnd != IntPtr.Zero && _electronPid > 0) {
            uint pid;
            GetWindowThreadProcessId(hwnd, out pid);
            if (pid == (uint)_electronPid) return;
        }
        long nowMs = NowMs();
        if ((nowMs - _lastOrdinaryClickUpMs) <= 180 && (nowMs - _lastGestureMs) > 250) {
            return;
        }
        PostMessage(this.Handle, WM_APP_TRIGGER_SELECTION, IntPtr.Zero, IntPtr.Zero);
    }

    private void HandleClipboardUpdate() {
        string text = null;
        for (int attempt = 0; attempt < 4; attempt++) {
            try {
                if (!Clipboard.ContainsText(TextDataFormat.UnicodeText)) {
                    return;
                }
                text = Clipboard.GetText(TextDataFormat.UnicodeText);
                break;
            } catch (ExternalException) {
                if (attempt < 3) {
                    Thread.Sleep(25);
                }
            } catch {
                return;
            }
        }
        if (string.IsNullOrWhiteSpace(text) || text.Length > 2048) return;
        EmitPeekText("clipboard", text);
    }

    private void OnSelectionDebounceTick(object sender, EventArgs e) {
        _selectionDebounceTimer.Stop();
        try {
            IntPtr fgHwnd = GetForegroundWindow();
            if (fgHwnd == IntPtr.Zero) return;
            if (_electronPid > 0) {
                uint fgPid;
                GetWindowThreadProcessId(fgHwnd, out fgPid);
                if (fgPid == (uint)_electronPid) return;
            }

            AutomationElement focused = AutomationElement.FocusedElement;
            if (focused == null) return;

            object patternObj;
            if (!focused.TryGetCurrentPattern(TextPattern.Pattern, out patternObj)) return;
            TextPattern textPattern = patternObj as TextPattern;
            if (textPattern == null) return;

            TextPatternRange[] ranges = textPattern.GetSelection();
            if (ranges == null || ranges.Length == 0 || ranges[0] == null) return;

            string selected = ranges[0].GetText(512);
            if (string.IsNullOrWhiteSpace(selected)) return;

            EmitPeekText("selection", selected);
        } catch {
        }
    }

    private void EmitPeekText(string source, string text) {
        long ts = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
        StringBuilder sb = new StringBuilder(text.Length + 80);
        sb.Append("{\"event\":\"peek-text\",\"source\":\"");
        AppendJsonEscaped(sb, source);
        sb.Append("\",\"text\":\"");
        AppendJsonEscaped(sb, text);
        sb.Append("\",\"ts\":");
        sb.Append(ts);
        sb.Append('}');

        lock (_stdoutLock) {
            if (_customEmit != null) _customEmit(sb.ToString()); else _utf8Out.WriteLine(sb.ToString());
            _utf8Out.Flush();
        }
    }

    private static void AppendJsonEscaped(StringBuilder sb, string value) {
        if (string.IsNullOrEmpty(value)) return;
        for (int i = 0; i < value.Length; i++) {
            char ch = value[i];
            switch (ch) {
                case '"': sb.Append("\\\""); break;
                case '\\': sb.Append("\\\\"); break;
                case '\b': sb.Append("\\b"); break;
                case '\f': sb.Append("\\f"); break;
                case '\n': sb.Append("\\n"); break;
                case '\r': sb.Append("\\r"); break;
                case '\t': sb.Append("\\t"); break;
                default:
                    if (ch < ' ') {
                        sb.Append("\\u");
                        sb.Append(((int)ch).ToString("x4"));
                    } else {
                        sb.Append(ch);
                    }
                    break;
            }
        }
    }

    protected override void WndProc(ref Message m) {
        switch (m.Msg) {
            case WM_CLIPBOARDUPDATE:
                HandleClipboardUpdate();
                return;
            case WM_APP_TRIGGER_SELECTION:
                _selectionDebounceTimer.Stop();
                _selectionDebounceTimer.Start();
                return;
            case WM_CLOSE:
                Dispose();
                Application.ExitThread();
                return;
            case WM_DESTROY:
                CleanupHooks();
                break;
        }
        base.WndProc(ref m);
    }

    private void CleanupHooks() {
        if (_selectionDebounceTimer != null) {
            try { _selectionDebounceTimer.Stop(); } catch { }
        }
        if (_clipboardListenerActive && this.Handle != IntPtr.Zero) {
            try { RemoveClipboardFormatListener(this.Handle); } catch { }
            _clipboardListenerActive = false;
        }
        if (_mouseHook != IntPtr.Zero) {
            try { UnhookWindowsHookEx(_mouseHook); } catch { }
            _mouseHook = IntPtr.Zero;
        }
        if (_keyboardHook != IntPtr.Zero) {
            try { UnhookWindowsHookEx(_keyboardHook); } catch { }
            _keyboardHook = IntPtr.Zero;
        }
        if (_winEventHook != IntPtr.Zero) {
            try { UnhookWinEvent(_winEventHook); } catch { }
            _winEventHook = IntPtr.Zero;
        }
    }

    public void Dispose() {
        if (_disposed) return;
        _disposed = true;
        CleanupHooks();
        if (_selectionDebounceTimer != null) {
            try { _selectionDebounceTimer.Dispose(); } catch { }
        }
        if (_utf8Out != null) {
            try { _utf8Out.Flush(); _utf8Out.Dispose(); } catch { }
        }
        if (this.Handle != IntPtr.Zero) {
            try { DestroyHandle(); } catch { }
        }
    }
}

internal static class BedoPeekModule {
    private static readonly object _sync = new object();
    private static Thread _thread = null;
    private static ApplicationContext _ctx = null;

    public static void Start(Action<string> emit) {
        lock (_sync) {
            if (_thread != null && _thread.IsAlive) return;
            _thread = new Thread(() => {
                PeekSelectionWatcherWindow watcher = null;
                try {
                    watcher = new PeekSelectionWatcherWindow(0, emit);
                    var ctx = new ApplicationContext();
                    lock (_sync) { _ctx = ctx; }
                    Application.Run(ctx);
                } catch {
                } finally {
                    lock (_sync) {
                        _ctx = null;
                        _thread = null;
                    }
                    if (watcher != null) {
                        try { watcher.Dispose(); } catch { }
                    }
                }
            });
            _thread.SetApartmentState(ApartmentState.STA);
            _thread.IsBackground = true;
            _thread.Name = "BedoPeekModuleThread";
            _thread.Start();
        }
    }

    public static void Stop() {
        Thread toJoin = null;
        ApplicationContext ctx = null;
        lock (_sync) {
            ctx = _ctx;
            toJoin = _thread;
        }
        if (ctx != null) {
            try { ctx.ExitThread(); } catch { }
        }
        if (toJoin != null && toJoin.IsAlive && Thread.CurrentThread != toJoin) {
            try { toJoin.Join(600); } catch { }
        }
    }
}
