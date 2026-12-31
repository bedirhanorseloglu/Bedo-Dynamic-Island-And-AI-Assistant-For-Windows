using System;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Threading;

// ASUS reuses the same surface for several hotkeys. Only look for it while
// handling a microphone key, and leave every other window and service alone.
internal static class AsusMicOsd {
    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    private static extern IntPtr FindWindow(string className, string title);
    [DllImport("user32.dll")]
    private static extern bool IsWindowVisible(IntPtr window);
    [DllImport("user32.dll")]
    private static extern uint GetWindowThreadProcessId(IntPtr window, out int processId);
    [DllImport("user32.dll")]
    private static extern bool ShowWindowAsync(IntPtr window, int command);

    private static readonly object Sync = new object();
    private static readonly Stopwatch Elapsed = new Stopwatch();
    private static readonly Timer Retry = new Timer(Check, null, Timeout.Infinite, Timeout.Infinite);
    private static bool requested;

    internal static void OnMicKey() {
        lock (Sync) {
            requested = false;
            Elapsed.Restart();
            Check(null);
        }
    }

    private static void Check(object unused) {
        lock (Sync) {
            if (!Elapsed.IsRunning || Elapsed.ElapsedMilliseconds > 350) return;
            try {
                IntPtr window = FindWindow("CNewOsd", "ATKOSD2");
                if (window != IntPtr.Zero && IsWindowVisible(window)) {
                    int pid;
                    GetWindowThreadProcessId(window, out pid);
                    using (var owner = Process.GetProcessById(pid)) {
                        if (!String.Equals(owner.ProcessName, "AsusOSD", StringComparison.OrdinalIgnoreCase)) return;
                    }
                    requested = ShowWindowAsync(window, 0 /* SW_HIDE */);
                } else if (requested) {
                    Elapsed.Stop();
                    return;
                }
                // The OEM window may appear a few frames after the key log.
                Retry.Change(16, Timeout.Infinite);
            } catch (ArgumentException) {
                // The owner exited between the window lookup and the process check.
            } catch (InvalidOperationException) {
            } catch (System.ComponentModel.Win32Exception) {
            }
        }
    }
}
