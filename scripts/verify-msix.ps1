param([string]$Package, [string]$Resources, [string]$Identity, [string]$Publisher,
      [string]$Version, [string]$ApplicationId)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression.FileSystem
function Get-StreamDigest([IO.Stream]$Stream) {
    $sha = [Security.Cryptography.SHA256]::Create()
    try { return [Convert]::ToBase64String($sha.ComputeHash($Stream)) }
    finally { $sha.Dispose(); $Stream.Dispose() }
}
$archive = [IO.Compression.ZipFile]::OpenRead($Package)
try {
    $reader = [IO.StreamReader]::new($archive.GetEntry('AppxManifest.xml').Open())
    try { [xml]$manifest = $reader.ReadToEnd() } finally { $reader.Dispose() }
    $id = $manifest.Package.Identity
    if ($id.Name -cne $Identity -or $id.Publisher -cne $Publisher -or
        $id.Version -cne $Version -or $id.ProcessorArchitecture -ne 'x64' -or
        $manifest.Package.Applications.Application.Id -cne $ApplicationId) {
        throw "Unexpected Microsoft Store identity, architecture or version. Expected $Identity $Version x64."
    }
    foreach ($name in @('app.asar', 'app.asar.unpacked', 'bedo-runtime')) {
        foreach ($local in Get-ChildItem -LiteralPath (Join-Path $Resources $name) -File -Recurse) {
            $key = 'app/resources/' + $local.FullName.Substring($Resources.Length + 1).Replace('\','/')
            $entry = $archive.GetEntry($key)
            if (!$entry -or $entry.Length -ne $local.Length) { throw "Missing or incomplete MSIX file $key" }
            if ((Get-StreamDigest $entry.Open()) -cne (Get-StreamDigest $local.OpenRead())) {
                throw "MSIX content mismatch $key"
            }
        }
    }
    Write-Output "Verified Microsoft Store package $Identity $Version x64"
} finally { $archive.Dispose() }
