using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

public static class BedoOsdSuppressor {
  private const int WH_KEYBOARD_LL = 13;
  private const int WM_KEYDOWN = 0x0100;
  private const int WM_KEYUP = 0x0101;
  private const int WM_SYSKEYDOWN = 0x0104;
  private const int WM_SYSKEYUP = 0x0105;
  private const uint WM_TIMER = 0x0113;
  private const uint WM_QUIT = 0x0012;

  private const int VK_VOLUME_MUTE = 0xAD;
  private const int VK_VOLUME_DOWN = 0xAE;
  private const int VK_VOLUME_UP = 0xAF;

  private const uint EVENT_OBJECT_SHOW = 0x8002;
  private const uint EVENT_OBJECT_UNCLOAKED = 0x8018;
  private const uint WINEVENT_OUTOFCONTEXT = 0x0000;

  private const int SW_HIDE = 0;
  private const int GWL_EXSTYLE = -20;
  private const int WS_EX_LAYERED = 0x00080000;
  private const uint LWA_ALPHA = 0x00000002;
  private const uint SWP_NOSIZE = 0x0001;
  private const uint SWP_NOMOVE = 0x0002;
  private const uint SWP_NOZORDER = 0x0004;
  private const uint SWP_NOACTIVATE = 0x0010;
  private const uint SWP_HIDEWINDOW = 0x0080;

  private delegate IntPtr LowLevelKeyboardProc(int nCode, IntPtr wParam, IntPtr lParam);
  private delegate void WinEventDelegate(
    IntPtr hWinEventHook, uint eventType, IntPtr hwnd,
    int idObject, int idChild, uint dwEventThread, uint dwmsEventTime
  );

  [StructLayout(LayoutKind.Sequential)]
  private struct MSG {
    public IntPtr hwnd;
    public uint message;
    public UIntPtr wParam;
    public IntPtr lParam;
    public uint time;
    public int ptX;
    public int ptY;
  }

  [StructLayout(LayoutKind.Sequential)]
  private struct RECT {
    public int Left;
    public int Top;
    public int Right;
    public int Bottom;
  }

  [DllImport("user32.dll", CharSet = CharSet.Auto, SetLastError = true)]
  private static extern IntPtr SetWindowsHookEx(int idHook, LowLevelKeyboardProc lpfn, IntPtr hMod, uint dwThreadId);

  [DllImport("user32.dll", CharSet = CharSet.Auto, SetLastError = true)]
  [return: MarshalAs(UnmanagedType.Bool)]
  private static extern bool UnhookWindowsHookEx(IntPtr hhk);

  [DllImport("user32.dll", CharSet = CharSet.Auto, SetLastError = true)]
  private static extern IntPtr CallNextHookEx(IntPtr hhk, int nCode, IntPtr wParam, IntPtr lParam);

  [DllImport("user32.dll")]
  private static extern IntPtr SetWinEventHook(
    uint eventMin, uint eventMax, IntPtr hmodWinEventProc,
    WinEventDelegate lpfnWinEventProc, uint idProcess, uint idThread, uint dwFlags
  );

  [DllImport("user32.dll")]
  private static extern bool UnhookWinEvent(IntPtr hWinEventHook);

  [DllImport("user32.dll", CharSet = CharSet.Auto)]
  private static extern IntPtr FindWindowEx(IntPtr parent, IntPtr after, string cls, string title);

  [DllImport("user32.dll", CharSet = CharSet.Auto)]
  private static extern int GetClassName(IntPtr hWnd, StringBuilder lpClassName, int nMaxCount);

  [DllImport("user32.dll")]
  private static extern bool GetWindowBand(IntPtr hWnd, out uint pdwBand);

  [DllImport("user32.dll")]
  private static extern bool GetWindowRect(IntPtr hWnd, out RECT lpRect);

  [DllImport("user32.dll")]
  private static extern bool IsWindow(IntPtr hWnd);

  [DllImport("user32.dll")]
  private static extern bool IsWindowVisible(IntPtr hWnd);

  [DllImport("user32.dll")]
  private static extern bool ShowWindowAsync(IntPtr hWnd, int nCmdShow);

  [DllImport("user32.dll")]
  private static extern bool SetWindowPos(IntPtr hWnd, IntPtr hWndInsertAfter, int X, int Y, int cx, int cy, uint uFlags);

  [DllImport("gdi32.dll")]
  private static extern IntPtr CreateRectRgn(int x1, int y1, int x2, int y2);

  [DllImport("gdi32.dll")]
  private static extern bool DeleteObject(IntPtr hObject);

  [DllImport("user32.dll")]
  private static extern int SetWindowRgn(IntPtr hWnd, IntPtr hRgn, bool bRedraw);

  [DllImport("user32.dll")]
  private static extern int GetWindowLong(IntPtr hWnd, int nIndex);

  [DllImport("user32.dll")]
  private static extern int SetWindowLong(IntPtr hWnd, int nIndex, int dwNewLong);

  [DllImport("user32.dll")]
  private static extern bool SetLayeredWindowAttributes(IntPtr hwnd, uint crKey, byte bAlpha, uint dwFlags);

  [DllImport("user32.dll")]
  private static extern UIntPtr SetTimer(IntPtr hWnd, UIntPtr nIDEvent, uint uElapse, IntPtr lpTimerFunc);

  [DllImport("user32.dll")]
  private static extern bool KillTimer(IntPtr hWnd, UIntPtr uIDEvent);

  [DllImport("kernel32.dll", CharSet = CharSet.Auto, SetLastError = true)]
  private static extern IntPtr GetModuleHandle(string lpModuleName);

  [DllImport("kernel32.dll")]
  private static extern uint GetCurrentThreadId();

  [DllImport("user32.dll")]
  private static extern int GetMessage(out MSG lpMsg, IntPtr hWnd, uint wMsgFilterMin, uint wMsgFilterMax);

  [DllImport("user32.dll")]
  private static extern bool TranslateMessage(ref MSG lpMsg);

  [DllImport("user32.dll")]
  private static extern IntPtr DispatchMessage(ref MSG lpMsg);

  [DllImport("user32.dll", SetLastError = true)]
  private static extern bool PostThreadMessage(uint idThread, uint Msg, UIntPtr wParam, IntPtr lParam);

  private static IntPtr _kbHookId = IntPtr.Zero;
  private static IntPtr _showEventHook = IntPtr.Zero;
  private static IntPtr _uncloakEventHook = IntPtr.Zero;
  private static readonly LowLevelKeyboardProc _kbProc = HookCallback;
  private static readonly WinEventDelegate _winEventProc = WinEventCallback;
  private static readonly BlockingCollection<string> _outQueue = new BlockingCollection<string>();
  private static readonly Dictionary<IntPtr, int> _maskedHwnds = new Dictionary<IntPtr, int>();
  private static uint _loopThreadId = 0;

  private static bool IsWin11HardwareIndicator(IntPtr hWnd) {
    if (hWnd == IntPtr.Zero) return false;
    uint band = 0;
    try { GetWindowBand(hWnd, out band); } catch {}
    if (band == 18) return true;

    RECT r;
    if (!GetWindowRect(hWnd, out r)) return false;
    int w = r.Right - r.Left;
    int h = r.Bottom - r.Top;
    return (w >= 100 && w <= 720 && h >= 30 && h <= 200);
  }

  private static void MaskWindowProactively(IntPtr hWnd) {
    if (hWnd == IntPtr.Zero) return;
    if (!_maskedHwnds.ContainsKey(hWnd)) {
      int origEx = GetWindowLong(hWnd, GWL_EXSTYLE);
      _maskedHwnds[hWnd] = origEx;
      SetWindowLong(hWnd, GWL_EXSTYLE, origEx | WS_EX_LAYERED);
      SetLayeredWindowAttributes(hWnd, 0, 0, LWA_ALPHA);
      IntPtr emptyRgn = CreateRectRgn(0, 0, 0, 0);
      if (emptyRgn != IntPtr.Zero) {
        if (SetWindowRgn(hWnd, emptyRgn, true) == 0) {
          DeleteObject(emptyRgn);
        }
      }
    }
  }

  private static void RestoreAllMaskedWindows() {
    foreach (var kv in _maskedHwnds) {
      IntPtr hWnd = kv.Key;
      int origEx = kv.Value;
      try {
        if (!IsWindow(hWnd)) continue;
        SetWindowRgn(hWnd, IntPtr.Zero, true);
        SetLayeredWindowAttributes(hWnd, 0, 255, LWA_ALPHA);
        SetWindowLong(hWnd, GWL_EXSTYLE, origEx);
      } catch {}
    }
    _maskedHwnds.Clear();
  }

  private static void HideWindowNow(IntPtr hWnd) {
    if (hWnd == IntPtr.Zero) return;
    MaskWindowProactively(hWnd);
    ShowWindowAsync(hWnd, SW_HIDE);
    SetWindowPos(hWnd, IntPtr.Zero, 0, 0, 0, 0,
      SWP_HIDEWINDOW | SWP_NOSIZE | SWP_NOMOVE | SWP_NOZORDER | SWP_NOACTIVATE);
  }

  private static void MaskAndHideFlyouts() {
    IntPtr cur = IntPtr.Zero;
    while ((cur = FindWindowEx(IntPtr.Zero, cur, "XamlExplorerHostIslandWindow", null)) != IntPtr.Zero) {
      try {
        if (!IsWin11HardwareIndicator(cur)) continue;
        MaskWindowProactively(cur);
        if (IsWindowVisible(cur)) {
          HideWindowNow(cur);
        }
      } catch {}
    }

    cur = IntPtr.Zero;
    while ((cur = FindWindowEx(IntPtr.Zero, cur, "NativeHWNDHost", null)) != IntPtr.Zero) {
      try {
        IntPtr child = FindWindowEx(cur, IntPtr.Zero, "DirectUIHWND", null);
        if (child == IntPtr.Zero) continue;
        MaskWindowProactively(cur);
        if (IsWindowVisible(cur)) {
          HideWindowNow(cur);
        }
      } catch {}
    }
  }

  private static void WinEventCallback(
    IntPtr hWinEventHook, uint eventType, IntPtr hwnd,
    int idObject, int idChild, uint dwEventThread, uint dwmsEventTime
  ) {
    if (hwnd == IntPtr.Zero || idObject != 0) return;
    try {
      var sb = new StringBuilder(64);
      GetClassName(hwnd, sb, sb.Capacity);
      string cls = sb.ToString();
      if (cls == "XamlExplorerHostIslandWindow") {
        if (IsWin11HardwareIndicator(hwnd)) {
          HideWindowNow(hwnd);
        }
      } else if (cls == "NativeHWNDHost") {
        IntPtr child = FindWindowEx(hwnd, IntPtr.Zero, "DirectUIHWND", null);
        if (child != IntPtr.Zero) {
          HideWindowNow(hwnd);
        }
      }
    } catch {}
  }

  private static IntPtr HookCallback(int nCode, IntPtr wParam, IntPtr lParam) {
    if (nCode >= 0) {
      int msg = wParam.ToInt32();
      bool isKeyDown = (msg == WM_KEYDOWN || msg == WM_SYSKEYDOWN);
      bool isKeyUp = (msg == WM_KEYUP || msg == WM_SYSKEYUP);
      if (isKeyDown || isKeyUp) {
        int vk = Marshal.ReadInt32(lParam);
        if (vk == VK_VOLUME_UP || vk == VK_VOLUME_DOWN || vk == VK_VOLUME_MUTE) {
          if (isKeyDown) {
            string action = vk == VK_VOLUME_UP ? "volume_up" : (vk == VK_VOLUME_DOWN ? "volume_down" : "volume_mute");
            _outQueue.TryAdd("{\"action\":\"" + action + "\"}");
          }
          return (IntPtr)1;
        }
      }
    }
    return CallNextHookEx(_kbHookId, nCode, wParam, lParam);
  }

  private static int ParseParentPid(string[] args) {
    if (args == null) return 0;
    for (int i = 0; i < args.Length - 1; i++) {
      if (string.Equals(args[i], "-ElectronPid", StringComparison.OrdinalIgnoreCase)) {
        int pid;
        if (int.TryParse(args[i + 1], out pid) && pid > 0) return pid;
      }
    }
    return 0;
  }

  public static void Main(string[] args) {
    Console.OutputEncoding = Encoding.UTF8;
    _loopThreadId = GetCurrentThreadId();
    int parentPid = ParseParentPid(args);

    var writerThread = new Thread(() => {
      try {
        foreach (var line in _outQueue.GetConsumingEnumerable()) {
          Console.WriteLine(line);
          Console.Out.Flush();
        }
      } catch {}
    }) { IsBackground = true };
    writerThread.Start();

    var stdinThread = new Thread(() => {
      try {
        string line;
        while ((line = Console.In.ReadLine()) != null) {
          if (line.Trim().Equals("stop", StringComparison.OrdinalIgnoreCase)) {
            break;
          }
        }
      } catch {}
      if (_loopThreadId != 0) {
        PostThreadMessage(_loopThreadId, WM_QUIT, UIntPtr.Zero, IntPtr.Zero);
      }
    }) { IsBackground = true };
    stdinThread.Start();

    if (parentPid > 0) {
      var parentWatchThread = new Thread(() => {
        try {
          using (var parent = Process.GetProcessById(parentPid)) {
            parent.WaitForExit();
          }
        } catch {}
        if (_loopThreadId != 0) {
          PostThreadMessage(_loopThreadId, WM_QUIT, UIntPtr.Zero, IntPtr.Zero);
        }
      }) { IsBackground = true };
      parentWatchThread.Start();
    }

    _kbHookId = SetWindowsHookEx(WH_KEYBOARD_LL, _kbProc, GetModuleHandle(null), 0);
    _showEventHook = SetWinEventHook(EVENT_OBJECT_SHOW, EVENT_OBJECT_SHOW, IntPtr.Zero, _winEventProc, 0, 0, WINEVENT_OUTOFCONTEXT);
    _uncloakEventHook = SetWinEventHook(EVENT_OBJECT_UNCLOAKED, EVENT_OBJECT_UNCLOAKED, IntPtr.Zero, _winEventProc, 0, 0, WINEVENT_OUTOFCONTEXT);

    MaskAndHideFlyouts();
    UIntPtr timerId = SetTimer(IntPtr.Zero, UIntPtr.Zero, 250, IntPtr.Zero);
    GC.Collect(2, GCCollectionMode.Optimized);

    _outQueue.TryAdd("{\"ok\":true,\"active\":true,\"hooked\":true}");

    try {
      MSG msg;
      while (GetMessage(out msg, IntPtr.Zero, 0, 0) > 0) {
        if (msg.message == WM_TIMER) {
          MaskAndHideFlyouts();
        }
        TranslateMessage(ref msg);
        DispatchMessage(ref msg);
      }
    } finally {
      if (timerId != UIntPtr.Zero) KillTimer(IntPtr.Zero, timerId);
      if (_showEventHook != IntPtr.Zero) { UnhookWinEvent(_showEventHook); _showEventHook = IntPtr.Zero; }
      if (_uncloakEventHook != IntPtr.Zero) { UnhookWinEvent(_uncloakEventHook); _uncloakEventHook = IntPtr.Zero; }
      if (_kbHookId != IntPtr.Zero) { UnhookWindowsHookEx(_kbHookId); _kbHookId = IntPtr.Zero; }
      RestoreAllMaskedWindows();
      _outQueue.CompleteAdding();
      writerThread.Join(300);
      Console.WriteLine("{\"ok\":true,\"active\":false,\"hooked\":false}");
      Console.Out.Flush();
    }
  }
}
