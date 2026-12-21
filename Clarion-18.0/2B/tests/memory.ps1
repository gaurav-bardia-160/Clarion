param([int]$Launcher,[string]$ChromeIds)
$ErrorActionPreference='Stop'
$ids = $ChromeIds.Split(',') | ForEach-Object {[int]$_}
$peak=0L
$worker=0L
$system=0L
$samples=0
$machine=Get-CimInstance -ClassName Win32_OperatingSystem
$start=($machine.TotalVisibleMemorySize-$machine.FreePhysicalMemory)*1024
while(Get-Process -Id $Launcher -ErrorAction SilentlyContinue){
  $workers=Get-CimInstance Win32_Process -Filter "ParentProcessId = $Launcher AND Name = 'llama-server.exe'"
  $w=($workers | Measure-Object -Property WorkingSetSize -Sum).Sum
  $app=(Get-Process -Id (@($ids)+$Launcher) -ErrorAction SilentlyContinue | Measure-Object -Property WorkingSet64 -Sum).Sum
  $machine=Get-CimInstance -ClassName Win32_OperatingSystem
  $used=($machine.TotalVisibleMemorySize-$machine.FreePhysicalMemory)*1024
  if($system -lt $used){$system=$used}
  if($worker -lt $w){$worker=$w}
  if($peak -lt ($app+$w)){$peak=$app+$w}
  $samples++
  Start-Sleep -Milliseconds 300
}
Write-Output "samples=$samples appPeakBytes=$peak workerPeakBytes=$worker systemPeakBytes=$system systemFirstBytes=$start installedUsableBytes=$($machine.TotalVisibleMemorySize*1024) chromePidCount=$($ids.Count)"
