param(
    [string]$Clsid = "",
    [string]$AppId = "",
    [string]$InvokedArgs = "",
    [string]$InvokedArgsBase64 = "",
    [int]$TimeoutMs = 2500,
    [switch]$ComOnly
)

[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$ErrorActionPreference = 'Stop'

try {
    $resolvedClsid = ($Clsid | Out-String).Trim()
    $cleanAppId = ($AppId | Out-String).Trim()
    $isPackagedAumid = ($cleanAppId -like '*!*')

    $effectiveArgs = $InvokedArgs
    if ($InvokedArgsBase64) {
        try {
            $bytes = [Convert]::FromBase64String($InvokedArgsBase64.Trim())
            $effectiveArgs = [System.Text.Encoding]::UTF8.GetString($bytes)
        } catch {}
    }

    # 1. Resolve Win32 CustomActivator from HKCU/HKLM AppUserModelId (exact + base prefix)
    #    Use .NET Microsoft.Win32.Registry directly so AppIds containing '/' (e.g. C:/.../App.exe)
    #    are opened as literal single key names rather than split by PowerShell's provider.
    if (-not $resolvedClsid -and $cleanAppId) {
        $appIdCandidates = [System.Collections.Generic.List[string]]::new()
        $appIdCandidates.Add($cleanAppId)
        if ($cleanAppId -match '^([^.!]+)\.') {
            $basePrefix = $Matches[1]
            if ($basePrefix -and -not $appIdCandidates.Contains($basePrefix)) {
                $appIdCandidates.Add($basePrefix)
            }
        }
        $regRoots = @(
            [Microsoft.Win32.Registry]::CurrentUser,
            [Microsoft.Win32.Registry]::LocalMachine
        )
        foreach ($cand in $appIdCandidates) {
            if ($resolvedClsid) { break }
            foreach ($root in $regRoots) {
                $aumidRoot = $null
                $sub = $null
                try {
                    $aumidRoot = $root.OpenSubKey('Software\Classes\AppUserModelId', $false)
                    if ($null -eq $aumidRoot) { continue }
                    $sub = $aumidRoot.OpenSubKey($cand, $false)
                    if ($null -ne $sub) {
                        $val = $sub.GetValue('CustomActivator', $null)
                        if ($val) {
                            $resolvedClsid = ([string]$val).Trim()
                            break
                        }
                    }
                } catch {
                } finally {
                    if ($null -ne $sub) { $sub.Close() }
                    if ($null -ne $aumidRoot) { $aumidRoot.Close() }
                }
            }
        }
    }

    Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;

[StructLayout(LayoutKind.Sequential)]
public struct NOTIFICATION_USER_INPUT_DATA {
    [MarshalAs(UnmanagedType.LPWStr)] public string Key;
    [MarshalAs(UnmanagedType.LPWStr)] public string Value;
}

[ComImport, Guid("53E31837-6600-4A81-9395-75CFFE746F94"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
public interface INotificationActivationCallback {
    void Activate(
        [In, MarshalAs(UnmanagedType.LPWStr)] string appUserModelId,
        [In, MarshalAs(UnmanagedType.LPWStr)] string invokedArgs,
        [In, MarshalAs(UnmanagedType.LPArray, SizeParamIndex = 3)] NOTIFICATION_USER_INPUT_DATA[] data,
        [In, MarshalAs(UnmanagedType.U4)] uint count
    );
}

[ComImport, Guid("2E941141-7F97-4756-BA1D-9DECDE894A3D"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
public interface IApplicationActivationManager {
    [PreserveSig]
    int ActivateApplication(
        [In, MarshalAs(UnmanagedType.LPWStr)] string appUserModelId,
        [In, MarshalAs(UnmanagedType.LPWStr)] string arguments,
        [In] uint options,
        [Out] out uint processId
    );
}

public static class ToastComActivator {
    [DllImport("user32.dll")]
    private static extern bool AllowSetForegroundWindow(int dwProcessId);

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

    public static string ResolvePackagedToastClsidFast(string appUserModelId) {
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

                // If the package has multiple <Application Id="..."> entries, prefer the one matching appEntryId.
                if (!string.IsNullOrEmpty(appEntryId)) {
                    var appBlockRe = new Regex(
                        "<Application\\b[^>]*\\bId\\s*=\\s*\"" + Regex.Escape(appEntryId) + "\"[^>]*>[\\s\\S]*?</Application>",
                        RegexOptions.IgnoreCase
                    );
                    var blockMatch = appBlockRe.Match(xml);
                    if (blockMatch.Success) {
                        var clsidInBlock = Regex.Match(blockMatch.Value, "ToastActivatorCLSID\\s*=\\s*\"([^\"]+)\"", RegexOptions.IgnoreCase);
                        if (clsidInBlock.Success) {
                            return clsidInBlock.Groups[1].Value.Trim();
                        }
                    }
                }

                var anyClsid = Regex.Match(xml, "ToastActivatorCLSID\\s*=\\s*\"([^\"]+)\"", RegexOptions.IgnoreCase);
                if (anyClsid.Success) {
                    return anyClsid.Groups[1].Value.Trim();
                }
            }
        } catch {}
        return "";
    }

    public static void ActivateToastWithTimeout(Guid clsid, string appId, string invokedArgs, int timeoutMs) {
        Exception workerError = null;
        bool completed = false;
        Thread worker = new Thread(() => {
            try {
                AllowSetForegroundWindow(-1);
                Guid iid = new Guid("53E31837-6600-4A81-9395-75CFFE746F94");
                object obj = null;
                // CLSCTX_INPROC_SERVER (1) | CLSCTX_LOCAL_SERVER (4) = 5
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
        if (workerError != null) {
            throw workerError;
        }
        if (!completed) {
            throw new Exception("COM toast activation did not complete");
        }
    }

    public static uint ActivatePackagedApp(string appUserModelId, string arguments) {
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
            if (actHr < 0) {
                Marshal.ThrowExceptionForHR(actHr);
            }
            return procId;
        } finally {
            try { Marshal.ReleaseComObject(obj); } catch {}
        }
    }
}
'@

    # 2. Fast Win32 MSIX / WinUI3 ToastActivatorCLSID lookup (< 1ms via GetPackagesByPackageFamily)
    #    Covers WhatsApp Desktop, Microsoft Teams, Outlook for Windows, Microsoft Edge, Store apps, etc.
    if (-not $resolvedClsid -and $isPackagedAumid) {
        try {
            $fastClsid = [ToastComActivator]::ResolvePackagedToastClsidFast($cleanAppId)
            if ($fastClsid) {
                $resolvedClsid = $fastClsid
            }
        } catch {}
    }

    $clsidGuid = [Guid]::Empty
    $hasValidClsid = ($resolvedClsid -and [Guid]::TryParse($resolvedClsid, [ref]$clsidGuid) -and $clsidGuid -ne [Guid]::Empty)

    if (-not $hasValidClsid -and -not $isPackagedAumid) {
        Write-Output '{"ok":false,"reason":"no-clsid-or-aumid"}'
        exit 0
    }

    # 3. Classify the COM server before invoking CoCreateInstance:
    #    Electron apps (Antigravity, VS Code, Cursor, Gemini, Discord, Slack) often register their
    #    main .exe as LocalServer32 without registering a COM class factory at runtime, which causes
    #    CoCreateInstance to hang for 120s. If there are no invokedArgs and the CLSID is just a plain
    #    desktop app .exe (not PackagedCom, not InprocServer32, not a dedicated notification helper),
    #    skip COM immediately so the caller can invoke Action Center or focus the exact window cleanly.
    $shouldAttemptCom = $false
    if ($hasValidClsid) {
        $guidB = $clsidGuid.ToString('B')
        $isPackagedCom = (Test-Path -LiteralPath "HKLM:\SOFTWARE\Classes\PackagedCom\ClassIndex\$guidB") -or (Test-Path -LiteralPath "HKCU:\Software\Classes\PackagedCom\ClassIndex\$guidB")
        $hasInproc = (Test-Path -LiteralPath "HKCU:\Software\Classes\CLSID\$guidB\InprocServer32") -or (Test-Path -LiteralPath "HKLM:\SOFTWARE\Classes\CLSID\$guidB\InprocServer32")
        $localServerCmd = ''
        foreach ($lsPath in @("HKCU:\Software\Classes\CLSID\$guidB\LocalServer32", "HKLM:\SOFTWARE\Classes\CLSID\$guidB\LocalServer32")) {
            if (Test-Path -LiteralPath $lsPath) {
                $val = (Get-ItemProperty -LiteralPath $lsPath -ErrorAction SilentlyContinue).'(default)'
                if ($val) {
                    $localServerCmd = [string]$val
                    break
                }
            }
        }
        $isDedicatedHelper = ($localServerCmd -match '(?i)(notification_helper|notification_click_helper|toast|wpn|runtimebroker|dllhost|svchost|explorer\.exe|outlook|powertoys)')
        if ($isPackagedCom -or $hasInproc -or $isDedicatedHelper -or -not [string]::IsNullOrEmpty($effectiveArgs)) {
            $shouldAttemptCom = $true
        } else {
            if (-not $isPackagedAumid) {
                Write-Output (@{ ok = $false; reason = 'skip-empty-app-exe-com'; clsid = $guidB } | ConvertTo-Json -Compress)
                exit 0
            }
        }
    }

    if ($shouldAttemptCom -and $hasValidClsid) {
        try {
            [ToastComActivator]::ActivateToastWithTimeout($clsidGuid, $cleanAppId, $effectiveArgs, $TimeoutMs)
            Write-Output (@{ ok = $true; method = 'com-toast-activator'; clsid = $clsidGuid.ToString('B') } | ConvertTo-Json -Compress)
            exit 0
        } catch {
            if (-not $isPackagedAumid) {
                throw
            }
        }
    }

    if ($isPackagedAumid -and -not $ComOnly) {
        $activatedPid = [ToastComActivator]::ActivatePackagedApp($cleanAppId, $effectiveArgs)
        Write-Output (@{ ok = $true; method = 'uwp-activation-manager'; pid = $activatedPid } | ConvertTo-Json -Compress)
        exit 0
    }

    Write-Output '{"ok":false,"reason":"no-activator"}'
} catch {
    $msg = ($_.Exception.Message | Out-String).Trim()
    Write-Output (@{ ok = $false; reason = 'com-activate-error'; error = $msg } | ConvertTo-Json -Compress)
}
