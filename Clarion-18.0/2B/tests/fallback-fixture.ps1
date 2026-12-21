param([Parameter(Mandatory=$true)][string]$Port,[switch]$Read)
$ErrorActionPreference='Stop'
if($Port -notmatch '^5[0-9]{4}$|^6[01][0-9]{3}$'){throw 'Use a disposable test port.'}
$location=Join-Path ([IO.Path]::GetTempPath()) "ClareonTest-$Port"
$path=Join-Path $location 'team.bin.bak'
Add-Type -AssemblyName System.Security
$encrypted=[IO.File]::ReadAllBytes($path)
$scope=[Security.Cryptography.DataProtectionScope]::CurrentUser
$record=[Text.Encoding]::UTF8.GetString([Security.Cryptography.ProtectedData]::Unprotect($encrypted,$null,$scope))|ConvertFrom-Json
$workspace=$record.Data|ConvertFrom-Json
if($Read){
  if($workspace.sourceEvidence.text -contains 'expired fallback marker'){throw 'Fallback still retains expired content.'}
  if($workspace.sourceEvidence.text -notcontains 'current text'){throw 'Fallback lost current content.'}
  if($record.Accounts.Count -lt 2){throw 'Fallback lost protected users.'}
  exit 0
}
$workspace.sourceEvidence=@($workspace.sourceEvidence)+@(@{expires='2011-02-03';text='expired fallback marker'})
$record.Data=$workspace|ConvertTo-Json -Depth 60 -Compress
$plain=[Text.Encoding]::UTF8.GetBytes(($record|ConvertTo-Json -Depth 80 -Compress))
[IO.File]::WriteAllBytes($path,[Security.Cryptography.ProtectedData]::Protect($plain,$null,$scope))
