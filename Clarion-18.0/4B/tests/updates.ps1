param([string]$Model)
$ErrorActionPreference='Stop'
$root=Split-Path -Parent $PSScriptRoot
$test=Join-Path $root ('build\update-'+[Guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory "$test\new","$test\models"|Out-Null
$compiler=Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
foreach($version in '18.0.0.0','18.0.1.0'){
 $folder=if($version -eq '18.0.0.0'){$test}else{"$test\new"}
 $code='[assembly:System.Reflection.AssemblyVersion("'+$version+'")] class Fixture { static void Main(){} }'
 $code|Set-Content -Encoding ASCII -LiteralPath "$folder\fixture.cs"
 & $compiler /nologo "/out:$folder\Clareon-Hybrid.exe" "$folder\fixture.cs"
 if($LASTEXITCODE){throw 'Release fixture failed'}
}
& "$root\build-update.ps1" -Test -Destination "$test\UpdateTests.exe"
if($Model){& "$test\UpdateTests.exe" $Model}else{& "$test\UpdateTests.exe"}
if($LASTEXITCODE){throw 'Update tests failed'}