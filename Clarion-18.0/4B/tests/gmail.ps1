$ErrorActionPreference = 'Stop'
$compiler = Join-Path $env:WINDIR 'Microsoft.NET/Framework64/v4.0.30319/csc.exe'
if (-not (Test-Path -LiteralPath $compiler)) {
    $compiler = Join-Path $env:WINDIR 'Microsoft.NET/Framework/v4.0.30319/csc.exe'
}
$root = Split-Path -Parent $PSScriptRoot
$folder = New-Item -ItemType Directory -Path (Join-Path $root 'build') -Force
$exe = Join-Path $folder.FullName 'GmailFixtures.exe'
& $compiler /codepage:65001 /nologo "/out:$exe" /r:System.Net.Http.dll /r:System.Security.dll /r:System.Web.dll /r:System.Web.Extensions.dll /r:System.Windows.Forms.dll /r:System.Drawing.dll (Join-Path $root 'Gmail.cs') (Join-Path $PSScriptRoot 'GmailFixtures.cs')
if ($LASTEXITCODE -ne 0) { throw 'Gmail fixture compilation failed.' }
& $exe
if ($LASTEXITCODE -ne 0) { throw 'Gmail fixture test failed.' }
