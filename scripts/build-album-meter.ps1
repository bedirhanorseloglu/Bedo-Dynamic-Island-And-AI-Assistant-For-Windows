$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot
& "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /unsafe /optimize+ /platform:x64 "/out:$root\electron\album-meter.exe" "$root\electron\native\AlbumMeter.cs"
if ($LASTEXITCODE) { throw 'Album meter compilation failed' }
