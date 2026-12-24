param([string] $Destination = (Join-Path $PSScriptRoot 'outputs\Clarion-Automation-Offline.exe'))

$ErrorActionPreference = 'Stop'
$Destination = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($Destination)
New-Item -ItemType Directory -Path (Split-Path -Parent $Destination) -Force | Out-Null
Add-Type -AssemblyName System.IO.Compression.FileSystem

$staging = New-Item -ItemType Directory -Path (Join-Path $PSScriptRoot 'build') -Force
$archive = Join-Path $staging.FullName 'assets.zip'
$iconPath = Join-Path $staging.FullName 'clarion.ico'
if (Test-Path -LiteralPath $archive) { Remove-Item -LiteralPath $archive }
[System.IO.Compression.ZipFile]::CreateFromDirectory((Join-Path $PSScriptRoot 'dist'), $archive, 'Optimal', $false)

Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'clarion.ico') -Destination $iconPath -Force

$framework = Join-Path $env:WINDIR 'Microsoft.NET/Framework64/v4.0.30319'
if (-not (Test-Path -LiteralPath (Join-Path $framework 'csc.exe'))) {
    $framework = Join-Path $env:WINDIR 'Microsoft.NET/Framework/v4.0.30319'
}
$launcher = Join-Path $PSScriptRoot 'Clarion.cs'
& (Join-Path $framework 'csc.exe') /nologo /target:winexe /platform:anycpu /optimize+ /codepage:65001 "/out:$Destination" "/win32icon:$iconPath" "/resource:$archive,RelayAssets.zip" /r:System.IO.Compression.dll /r:System.Windows.Forms.dll /r:System.Drawing.dll $launcher
if ($LASTEXITCODE -ne 0) { throw 'Clarion compilation failed.' }
Get-Item -LiteralPath $Destination
