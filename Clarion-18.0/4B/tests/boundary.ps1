$ErrorActionPreference='Stop'
$compiler=Join-Path $env:WINDIR 'Microsoft.NET/Framework64/v4.0.30319/csc.exe'
$root=Split-Path -Parent $PSScriptRoot
$folder=New-Item -ItemType Directory -Path (Join-Path $root 'build') -Force
$exe=Join-Path $folder.FullName 'Boundary.exe'
& $compiler /codepage:65001 /nologo "/out:$exe" /r:System.Security.dll /r:System.IO.Compression.dll /r:System.Web.Extensions.dll (Join-Path $root 'Company.cs') (Join-Path $root 'Storage.cs') (Join-Path $root 'CompanyJobs.cs') (Join-Path $root 'Hybrid.cs') (Join-Path $root 'Provider.cs') (Join-Path $root 'Governance.cs') (Join-Path $root 'AIControl.cs') (Join-Path $root 'Admin.cs') (Join-Path $root 'Updates.cs') (Join-Path $PSScriptRoot 'Boundary.cs')
if($LASTEXITCODE){throw 'Test compilation failed'}
& $exe
if($LASTEXITCODE){throw 'Boundary test failed'}
