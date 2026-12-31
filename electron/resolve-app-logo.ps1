$ErrorActionPreference = 'SilentlyContinue'
$appName = [string]$env:TWOCODE_APP_NAME
$appId = [string]$env:TWOCODE_APP_ID
$cands = @(([string]$env:TWOCODE_APP_CANDIDATES) -split '\|' | Where-Object { $_ -and $_.Length -ge 2 })

Add-Type -AssemblyName System.Drawing -ErrorAction SilentlyContinue
if (-not ([System.Management.Automation.PSTypeName]'BedoIconNative').Type) {
  $csCode = @'
using System;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.Runtime.InteropServices;

public static class BedoIconNative {
  [DllImport("shell32.dll", CharSet = CharSet.Unicode)]
  private static extern uint ExtractIconEx(string lpszFile, int nIconIndex, IntPtr[] phiconLarge, IntPtr[] phiconSmall, uint nIcons);

  [DllImport("user32.dll", SetLastError = true)]
  private static extern bool DestroyIcon(IntPtr hIcon);

  public static int GetIconCount(string path) {
    if (string.IsNullOrEmpty(path) || !File.Exists(path)) return 0;
    try { return (int)ExtractIconEx(path, -1, null, null, 0); } catch { return 0; }
  }

  public static string ExtractIconDataUri(string path, int index) {
    if (string.IsNullOrEmpty(path) || !File.Exists(path)) return "";
    string ext = Path.GetExtension(path).ToLowerInvariant();
    if (ext == ".png" || ext == ".jpg" || ext == ".jpeg" || ext == ".bmp" || ext == ".gif" || ext == ".webp" || ext == ".ico") {
      try {
        byte[] raw = File.ReadAllBytes(path);
        if (raw.Length == 0 || raw.Length > 524288) return "";
        if (ext == ".ico") {
          using (var ico = new Icon(path, 48, 48))
          using (var bmp = ico.ToBitmap())
          using (var ms = new MemoryStream()) {
            bmp.Save(ms, ImageFormat.Png);
            byte[] png = ms.ToArray();
            if (png.Length > 0 && png.Length <= 524288) return "data:image/png;base64," + Convert.ToBase64String(png);
          }
        }
        string mime = ext == ".jpg" || ext == ".jpeg" ? "image/jpeg" : (ext == ".webp" ? "image/webp" : (ext == ".bmp" ? "image/bmp" : (ext == ".gif" ? "image/gif" : "image/png")));
        return "data:" + mime + ";base64," + Convert.ToBase64String(raw);
      } catch { return ""; }
    }
    if (GetIconCount(path) <= 0) return "";
    IntPtr[] large = new IntPtr[1];
    IntPtr[] small = new IntPtr[1];
    try {
      uint extracted = ExtractIconEx(path, index, large, small, 1);
      IntPtr h = large[0] != IntPtr.Zero ? large[0] : small[0];
      if (extracted == 0 || h == IntPtr.Zero) return "";
      using (var ico = Icon.FromHandle(h))
      using (var bmp = ico.ToBitmap())
      using (var ms = new MemoryStream()) {
        bmp.Save(ms, ImageFormat.Png);
        byte[] png = ms.ToArray();
        if (png.Length > 0 && png.Length <= 524288) return "data:image/png;base64," + Convert.ToBase64String(png);
      }
    } catch { } finally {
      if (large[0] != IntPtr.Zero) try { DestroyIcon(large[0]); } catch { }
      if (small[0] != IntPtr.Zero) try { DestroyIcon(small[0]); } catch { }
    }
    return "";
  }
}
'@
  Add-Type -TypeDefinition $csCode -ReferencedAssemblies System.Drawing
}

function Parse-IconSpec([string]$raw) {
  if (-not $raw) { return $null }
  $s = $raw.Trim()
  $idx = 0
  if ($s -match '^"([^"]+)"(?:\s*,\s*(-?\d+))?$') {
    $s = $Matches[1]
    if ($Matches[2]) { $idx = [int]$Matches[2] }
  } elseif ($s -match '^(.*),\s*(-?\d+)\s*$') {
    $s = $Matches[1].Trim().Trim('"')
    $idx = [int]$Matches[2]
  } else {
    $s = $s.Trim('"')
  }
  if ($s -match '^file:///') {
    $s = [System.Uri]::UnescapeDataString(($s -replace '^file:///', '')).Replace('/', '\')
  }
  $s = [Environment]::ExpandEnvironmentVariables($s)
  return @{ Path = $s; Index = $idx }
}

function Try-EmitIconSpec([string]$raw) {
  $spec = Parse-IconSpec $raw
  if ($null -eq $spec -or -not $spec.Path -or -not (Test-Path -LiteralPath $spec.Path)) { return $false }
  $uri = [BedoIconNative]::ExtractIconDataUri($spec.Path, $spec.Index)
  if ($uri) {
    [Console]::WriteLine('DATA:' + $uri)
    return $true
  }
  return $false
}

function Find-BestExeInDir([string]$dir, [string[]]$searchCands) {
  if (-not $dir -or -not (Test-Path -LiteralPath $dir)) { return '' }
  $exes = @(Get-ChildItem -LiteralPath $dir -Filter '*.exe' -File -ErrorAction SilentlyContinue | Where-Object {
    $_.Name -notmatch '^(unins|uninstall|setup|update|squirrel|crashpad|elevate|helper|createdump)'
  })
  if ($exes.Count -eq 0) { return '' }
  $bestPath = ''
  $bestScore = -1
  foreach ($exe in $exes) {
    if ([BedoIconNative]::GetIconCount($exe.FullName) -le 0) { continue }
    $stem = [System.IO.Path]::GetFileNameWithoutExtension($exe.Name).ToLowerInvariant()
    $score = 10
    for ($i = 0; $i -lt $searchCands.Count; $i++) {
      $low = $searchCands[$i].ToLowerInvariant()
      if ($stem -eq $low) { $score = [Math]::Max($score, 500 - $i * 10) }
      elseif ($low.Length -ge 4 -and $stem.StartsWith($low)) { $score = [Math]::Max($score, 300 - $i * 10 - ($stem.Length - $low.Length)) }
      elseif ($low.Length -ge 4 -and $stem.Contains($low)) { $score = [Math]::Max($score, 200 - $i * 10 - ($stem.Length - $low.Length)) }
    }
    if ($score -gt $bestScore) {
      $bestScore = $score
      $bestPath = $exe.FullName
    }
  }
  return $bestPath
}

# 1. Registry AppUserModelId (exact AUMID first, then DisplayName match)
$aumidRoots = @('HKCU:\Software\Classes\AppUserModelId', 'HKLM:\Software\Classes\AppUserModelId')
foreach ($root in $aumidRoots) {
  if (-not (Test-Path -LiteralPath $root)) { continue }
  if ($appId) {
    $directKey = Join-Path $root $appId
    if (Test-Path -LiteralPath $directKey) {
      $props = Get-ItemProperty -LiteralPath $directKey -ErrorAction SilentlyContinue
      if ($props -and $props.IconUri -and (Try-EmitIconSpec ([string]$props.IconUri))) { exit 0 }
    }
  }
  $entries = Get-ChildItem -LiteralPath $root -ErrorAction SilentlyContinue
  foreach ($entry in $entries) {
    $props = Get-ItemProperty -LiteralPath $entry.PSPath -ErrorAction SilentlyContinue
    if ($null -eq $props -or -not $props.IconUri) { continue }
    $dn = [string]$props.DisplayName
    $kn = [string]$entry.PSChildName
    $matched = $false
    if ($appId -and $kn.Equals($appId, [System.StringComparison]::OrdinalIgnoreCase)) { $matched = $true }
    if (-not $matched -and $dn) {
      $dnLow = $dn.ToLowerInvariant()
      foreach ($cand in $cands) {
        $low = $cand.ToLowerInvariant()
        if ($dnLow -eq $low -or ($low.Length -ge 4 -and $dnLow.Contains($low))) { $matched = $true; break }
      }
    }
    if ($matched -and (Try-EmitIconSpec ([string]$props.IconUri))) { exit 0 }
  }
}

# 2. Ranked Running Processes (never accept an exe with 0 embedded icons; check parent/sibling dirs)
$procs = Get-Process
$genericTitleHosts = @('antigravity', 'code', 'cursor', 'windsurf', 'devenv', 'chrome', 'msedge', 'firefox', 'brave', 'opera', 'vivaldi', 'arc', 'explorer', 'powershell', 'pwsh', 'cmd', 'windowsterminal')
$scoredProcs = New-Object System.Collections.Generic.List[object]
foreach ($p in $procs) {
  if (-not $p.Path) { continue }
  $pName = $p.ProcessName.ToLowerInvariant()
  $wTitle = if ($p.MainWindowTitle) { $p.MainWindowTitle.ToLowerInvariant() } else { '' }
  $best = 0
  for ($i = 0; $i -lt $cands.Count; $i++) {
    $low = $cands[$i].ToLowerInvariant()
    $boost = [Math]::Max(0, 30 - $i * 5)
    if ($pName -eq $low) { $best = [Math]::Max($best, 520 + $boost) }
    elseif ($low.Length -ge 4 -and $pName.StartsWith($low)) { $best = [Math]::Max($best, 320 + $boost - [Math]::Min(80, $pName.Length - $low.Length)) }
    elseif ($low.Length -ge 4 -and $pName.Contains($low)) { $best = [Math]::Max($best, 220 + $boost - [Math]::Min(80, $pName.Length - $low.Length)) }
    elseif ($wTitle -and $low.Length -ge 4 -and ($genericTitleHosts -notcontains $pName) -and $wTitle.Contains($low)) { $best = [Math]::Max($best, 120 + $boost) }
  }
  if ($best -gt 0) {
    if ($wTitle) { $best += 25 }
    $scoredProcs.Add([PSCustomObject]@{ Path = $p.Path; Score = $best })
  }
}
foreach ($item in ($scoredProcs | Sort-Object Score -Descending | Select-Object -Unique Path)) {
  if (Try-EmitIconSpec $item.Path) { exit 0 }
  $dir = Split-Path $item.Path -Parent
  $sib = Find-BestExeInDir $dir $cands
  if ($sib -and (Try-EmitIconSpec $sib)) { exit 0 }
  $parentDir = Split-Path $dir -Parent
  $par = Find-BestExeInDir $parentDir $cands
  if ($par -and (Try-EmitIconSpec $par)) { exit 0 }
}

# 3. Registry Uninstall Keys (covers almost every installed Win32 app even when not running)
$uninstallRoots = @(
  'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*',
  'HKLM:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*',
  'HKLM:\Software\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\*'
)
$bestUninstall = $null
$bestUninstallScore = 0
foreach ($uRoot in $uninstallRoots) {
  $items = Get-ItemProperty -Path $uRoot -ErrorAction SilentlyContinue
  foreach ($it in $items) {
    $dn = [string]$it.DisplayName
    if (-not $dn) { continue }
    $dnLow = $dn.ToLowerInvariant()
    $score = 0
    for ($i = 0; $i -lt $cands.Count; $i++) {
      $low = $cands[$i].ToLowerInvariant()
      $boost = [Math]::Max(0, 30 - $i * 5)
      if ($dnLow -eq $low) { $score = [Math]::Max($score, 500 + $boost) }
      elseif ($low.Length -ge 4 -and $dnLow.StartsWith($low)) { $score = [Math]::Max($score, 300 + $boost - [Math]::Min(80, $dnLow.Length - $low.Length)) }
      elseif ($low.Length -ge 4 -and $dnLow.Contains($low)) { $score = [Math]::Max($score, 200 + $boost - [Math]::Min(80, $dnLow.Length - $low.Length)) }
    }
    if ($score -gt $bestUninstallScore) {
      $bestUninstallScore = $score
      $bestUninstall = $it
    }
  }
}
if ($null -ne $bestUninstall) {
  if ($bestUninstall.DisplayIcon -and (Try-EmitIconSpec ([string]$bestUninstall.DisplayIcon))) { exit 0 }
  if ($bestUninstall.InstallLocation) {
    $instExe = Find-BestExeInDir ([string]$bestUninstall.InstallLocation) $cands
    if ($instExe -and (Try-EmitIconSpec $instExe)) { exit 0 }
  }
}

# 4. Registry App Paths
$appPathRoots = @(
  'HKCU:\Software\Microsoft\Windows\CurrentVersion\App Paths\*',
  'HKLM:\Software\Microsoft\Windows\CurrentVersion\App Paths\*'
)
foreach ($apRoot in $appPathRoots) {
  $items = Get-ItemProperty -Path $apRoot -ErrorAction SilentlyContinue
  foreach ($it in $items) {
    $stem = [System.IO.Path]::GetFileNameWithoutExtension([string]$it.PSChildName).ToLowerInvariant()
    if (-not $stem) { continue }
    $hit = $false
    foreach ($cand in $cands) {
      $low = $cand.ToLowerInvariant()
      if ($stem -eq $low -or ($low.Length -ge 4 -and $stem.Contains($low))) { $hit = $true; break }
    }
    if ($hit) {
      $defPath = [string]$it.'(default)'
      if ($defPath -and (Try-EmitIconSpec $defPath)) { exit 0 }
    }
  }
}

# 5. Get-StartApps + AppxManifest (UWP / MSIX)
$pfn = ''
if ($appId -match '^([^!]+)!') {
  $pfn = $Matches[1]
}
if (-not $pfn -and $cands.Count -gt 0) {
  $startApps = Get-StartApps
  foreach ($cand in $cands) {
    $low = $cand.ToLowerInvariant()
    $sa = $startApps | Where-Object {
      ($_.AppID -and $appId -and $_.AppID.ToLowerInvariant() -eq $appId.ToLowerInvariant()) -or
      ($_.Name -and $_.Name.ToLowerInvariant() -eq $low) -or
      ($_.Name -and $low.Length -ge 4 -and $_.Name.ToLowerInvariant().Contains($low))
    } | Select-Object -First 1
    if ($null -ne $sa -and $sa.AppID) {
      if ($sa.AppID -match '^[A-Za-z]:\\' -and (Try-EmitIconSpec $sa.AppID)) { exit 0 }
      if ($sa.AppID -match '^([^!]+)!') {
        $pfn = $Matches[1]
        break
      }
    }
  }
}

if ($pfn) {
  $pkg = Get-AppxPackage | Where-Object { $_.PackageFamilyName -eq $pfn } | Select-Object -First 1
  if ($null -ne $pkg -and $pkg.InstallLocation) {
    $manifestPath = Join-Path $pkg.InstallLocation 'AppxManifest.xml'
    if (Test-Path -LiteralPath $manifestPath) {
      [xml]$xml = Get-Content -LiteralPath $manifestPath -Raw
      $ns = New-Object System.Xml.XmlNamespaceManager($xml.NameTable)
      $ns.AddNamespace('m', 'http://schemas.microsoft.com/appx/manifest/foundation/windows10')
      $ns.AddNamespace('uap', 'http://schemas.microsoft.com/appx/manifest/uap/windows10')
      $vis = $xml.SelectSingleNode('//uap:VisualElements', $ns)
      if ($null -eq $vis) { $vis = $xml.SelectSingleNode('//m:VisualElements', $ns) }
      $logoRel = ''
      if ($null -ne $vis) {
        $logoRel = $vis.GetAttribute('Square44x44Logo')
        if (-not $logoRel) { $logoRel = $vis.GetAttribute('Square150x150Logo') }
        if (-not $logoRel) { $logoRel = $vis.GetAttribute('SmallLogo') }
        if (-not $logoRel) { $logoRel = $vis.GetAttribute('Logo') }
      }
      if (-not $logoRel) {
        $logoNode = $xml.SelectSingleNode('//m:Properties/m:Logo', $ns)
        if ($null -ne $logoNode) { $logoRel = $logoNode.InnerText }
      }
      if ($logoRel) {
        $full = Join-Path $pkg.InstallLocation $logoRel
        $dir = Split-Path $full -Parent
        $base = [System.IO.Path]::GetFileNameWithoutExtension($full)
        $ext = [System.IO.Path]::GetExtension($full)
        $files = @(Get-ChildItem -LiteralPath $dir -Filter "$base*$ext" | Where-Object { $_.Name -notmatch 'contrast-' })
        $pick = $files | Where-Object { $_.Name -match 'scale-200|targetsize-48|targetsize-64' } | Select-Object -First 1
        if ($null -eq $pick) { $pick = $files | Where-Object { $_.Name -match 'scale-150|scale-100|targetsize-32' } | Select-Object -First 1 }
        if ($null -eq $pick) { $pick = $files | Select-Object -First 1 }
        if ($null -ne $pick -and (Test-Path -LiteralPath $pick.FullName)) {
          if (Try-EmitIconSpec $pick.FullName) { exit 0 }
        }
      }
    }
  }
}
