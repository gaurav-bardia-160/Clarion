param([int]$launcher,[string]$ids,[string]$folder)
$chrome=$ids.Split(',')|ForEach-Object {[int]$_}
$tail=0
while($tail -lt 6){
 $native=Get-Process -Id $launcher -ErrorAction SilentlyContinue
 if(!$native){$tail++}
 $c=(Get-Process -Id $chrome -ErrorAction SilentlyContinue|Measure-Object WorkingSet64 -Sum).Sum
 $worker=Get-Process llama-server -ErrorAction SilentlyContinue|Where-Object {$_.Path -eq "$folder\runtime\llama-server.exe"}
 Write-Output "$([DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()) sample $([long]$native.WorkingSet64) $c $([long]$worker.WorkingSet64) $([int]$worker.Id)"
 Start-Sleep -Milliseconds 250
}
