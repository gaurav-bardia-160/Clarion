param([Parameter(Mandatory = $true)] [string] $Destination)

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression.FileSystem

$staging = New-Item -ItemType Directory -Path (Join-Path $PSScriptRoot 'build') -Force
$archive = Join-Path $staging.FullName 'assets.zip'
if (Test-Path -LiteralPath $archive) { Remove-Item -LiteralPath $archive }
[System.IO.Compression.ZipFile]::CreateFromDirectory((Join-Path $PSScriptRoot 'dist'), $archive, 'Optimal', $false)

$config = Get-Content -Raw (Join-Path $PSScriptRoot 'dist/brand.js')
$brand = $config.Substring($config.IndexOf('{'), $config.LastIndexOf('}') - $config.IndexOf('{') + 1) | ConvertFrom-Json
if ($brand.edition -ne 'Hybrid') { throw 'This launcher packages Clareon Hybrid only.' }
$iconOption = @()
if ($brand.windowsIcon) {
    $iconOption = @("/win32icon:" + (Join-Path $PSScriptRoot $brand.windowsIcon))
}

$framework = Join-Path $env:WINDIR 'Microsoft.NET/Framework64/v4.0.30319'
if (-not (Test-Path -LiteralPath (Join-Path $framework 'csc.exe'))) {
    $framework = Join-Path $env:WINDIR 'Microsoft.NET/Framework/v4.0.30319'
}
$launcher = Join-Path $PSScriptRoot 'Clareon.cs'
# Retain the signed updater's assembly identity regardless of the portable filename.
$portable = $Destination
$Destination = Join-Path $staging.FullName 'Clareon-Hybrid.exe'
& (Join-Path $framework 'csc.exe') /codepage:65001 /nologo /target:winexe /platform:anycpu /optimize+ "/out:$Destination" @iconOption "/resource:$archive,ClareonAssets.zip" /r:System.IO.Compression.dll /r:System.Windows.Forms.dll /r:System.Drawing.dll /r:System.Net.Http.dll /r:System.Security.dll /r:System.Web.dll /r:System.Web.Extensions.dll $launcher (Join-Path $PSScriptRoot 'Gmail.cs') (Join-Path $PSScriptRoot 'Company.cs') (Join-Path $PSScriptRoot 'Storage.cs') (Join-Path $PSScriptRoot 'CompanyJobs.cs') (Join-Path $PSScriptRoot 'LocalAi.cs') (Join-Path $PSScriptRoot 'Hybrid.cs') (Join-Path $PSScriptRoot 'Provider.cs') (Join-Path $PSScriptRoot 'Governance.cs') (Join-Path $PSScriptRoot 'AIControl.cs') (Join-Path $PSScriptRoot 'Admin.cs') (Join-Path $PSScriptRoot 'Updates.cs')
if ($LASTEXITCODE -ne 0) { throw 'Clareon compilation failed.' }
if ([IO.Path]::GetFullPath($portable) -ne $Destination) { Copy-Item -LiteralPath $Destination -Destination $portable -Force }
Get-Item -LiteralPath $portable
