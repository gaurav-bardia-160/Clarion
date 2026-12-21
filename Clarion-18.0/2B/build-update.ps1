param([Parameter(Mandatory=$true)][string]$Destination,[switch]$Test)
$ErrorActionPreference='Stop'
$compiler=Join-Path $env:WINDIR 'Microsoft.NET/Framework64/v4.0.30319/csc.exe'
$files=@('Company.cs','Storage.cs','CompanyJobs.cs','Hybrid.cs','Provider.cs','Governance.cs','AIControl.cs','Admin.cs','Updates.cs')
$extra=@()
if($Test){$files+='tests/UpdateTests.cs';$extra+='/define:UPDATE_TEST'}else{$files+='UpdateConsole.cs'}
$paths=$files|ForEach-Object {Join-Path $PSScriptRoot $_}
& $compiler /nologo /optimize+ /codepage:65001 "/out:$Destination" /r:System.Security.dll /r:System.IO.Compression.dll /r:System.Web.Extensions.dll @extra @paths
if($LASTEXITCODE){throw 'Companion build failed'}
