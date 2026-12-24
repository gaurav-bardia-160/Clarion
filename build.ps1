param([Parameter(Mandatory = $true)] [string] $Destination)

$ErrorActionPreference = 'Stop'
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
& (Join-Path $framework 'csc.exe') /nologo /target:winexe /platform:anycpu /optimize+ "/out:$Destination" "/win32icon:$iconPath" "/resource:$archive,RelayAssets.zip" /r:System.IO.Compression.dll /r:System.Windows.Forms.dll /r:System.Drawing.dll $launcher
if ($LASTEXITCODE -ne 0) { throw 'Clarion compilation failed.' }
Get-Item -LiteralPath $Destination
