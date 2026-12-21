param(
    [string]$Clsid = "",
    [string]$AppId = "",
    [string]$InvokedArgs = "",
    [string]$InvokedArgsBase64 = "",
    [int]$TimeoutMs = 2500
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
    if (-not $resolvedClsid -and $cleanAppId) {
        $appIdCandidates = [System.Collections.Generic.List[string]]::new()
        $appIdCandidates.Add($cleanAppId)
        if ($cleanAppId -match '^([^.!]+)\.') {
            $basePrefix = $Matches[1]
            if ($basePrefix -and -not $appIdCandidates.Contains($basePrefix)) {
                $appIdCandidates.Add($basePrefix)
            }
        }
        foreach ($cand in $appIdCandidates) {
            if ($resolvedClsid) { break }
            foreach ($hive in @('HKCU:\Software\Classes\AppUserModelId', 'HKLM:\Software\Classes\AppUserModelId')) {
                $regPath = Join-Path $hive $cand
                if (Test-Path -LiteralPath $regPath) {
                    $prop = Get-ItemProperty -LiteralPath $regPath -Name 'CustomActivator' -ErrorAction SilentlyContinue
                    if ($prop -and $prop.CustomActivator) {
                        $resolvedClsid = [string]$prop.CustomActivator
                        break
                    }
                }
            }
        }
    }

    # 2. Resolve Packaged MSIX / WinUI3 ToastActivatorCLSID from AppxManifest.xml
    #    (WhatsApp Desktop, Microsoft Teams, Outlook for Windows, Microsoft Edge, Office Hub, etc.)
    if (-not $resolvedClsid -and $isPackagedAumid) {
        try {
            $packageFamily = ($cleanAppId -split '!')[0]
            if ($packageFamily) {
                $pkg = Get-AppxPackage -ErrorAction SilentlyContinue | Where-Object { $_.PackageFamilyName -eq $packageFamily } | Select-Object -First 1
                if ($pkg -and $pkg.InstallLocation) {
                    $manifestPath = Join-Path $pkg.InstallLocation 'AppxManifest.xml'
                    if (Test-Path -LiteralPath $manifestPath) {
                        $hit = Select-String -LiteralPath $manifestPath -Pattern 'ToastActivatorCLSID\s*=\s*"([^"]+)"' -ErrorAction SilentlyContinue | Select-Object -First 1
                        if ($hit -and $hit.Matches.Count -gt 0) {
                            $resolvedClsid = $hit.Matches[0].Groups[1].Value.Trim()
                        }
                    }
                }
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
    #    skip COM immediately so the caller can focus the exact app window without any delay.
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

    Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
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

    if ($isPackagedAumid) {
        $activatedPid = [ToastComActivator]::ActivatePackagedApp($cleanAppId, $effectiveArgs)
        Write-Output (@{ ok = $true; method = 'uwp-activation-manager'; pid = $activatedPid } | ConvertTo-Json -Compress)
        exit 0
    }

    Write-Output '{"ok":false,"reason":"no-activator"}'
} catch {
    $msg = ($_.Exception.Message | Out-String).Trim()
    Write-Output (@{ ok = $false; reason = 'com-activate-error'; error = $msg } | ConvertTo-Json -Compress)
}
