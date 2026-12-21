param([Parameter(Mandatory=$true)][string]$Destination)
$ErrorActionPreference = 'Stop'
$manifest = Get-Content -Raw -LiteralPath (Join-Path $PSScriptRoot 'AI-DEPENDENCIES.json') | ConvertFrom-Json
$root = (New-Item -ItemType Directory -Path $Destination -Force).FullName
$modelDir = (New-Item -ItemType Directory -Path (Join-Path $root 'models') -Force).FullName
$runtimeDir = (New-Item -ItemType Directory -Path (Join-Path $root 'runtime') -Force).FullName
function Confirm-DependencyHash([string]$Path,[string]$Hash,[long]$Bytes) {
    return (Test-Path -LiteralPath $Path -PathType Leaf) -and
        (Get-Item -LiteralPath $Path).Length -eq $Bytes -and (Get-FileHash -LiteralPath $Path).Hash -eq $Hash
}
function Get-PinnedDependency([string]$Uri,[string]$Path,[string]$Hash,[long]$Bytes) {
    if (Confirm-DependencyHash $Path $Hash $Bytes) { return }
    if (Test-Path -LiteralPath $Path) { throw "Existing $Path failed verification. Move it aside and retry." }
    $partial = "$Path.part"
    if (!(Confirm-DependencyHash $partial $Hash $Bytes)) {
        & curl.exe --fail --location --retry 2 --continue-at - --output $partial $Uri
        if ($LASTEXITCODE -ne 0 -or !(Confirm-DependencyHash $partial $Hash $Bytes)) {
            throw "Download or integrity check failed for $partial."
        }
    }
    Move-Item -LiteralPath $partial -Destination $Path
}
$model = $manifest.model
$filename = Split-Path -Leaf $model.path
Get-PinnedDependency "https://huggingface.co/$($model.repository)/resolve/$($model.revision)/$filename" (Join-Path $modelDir $filename) $model.sha256 $model.bytes
$runtime = $manifest.runtime
$archive = Join-Path $root $runtime.archive
Get-PinnedDependency $runtime.url $archive $runtime.archiveSHA256 $runtime.archiveBytes
Expand-Archive -LiteralPath $archive -DestinationPath $runtimeDir -Force
foreach ($licence in @(@{ URL=$model.licenseURL; File=(Join-Path $modelDir 'Qwen-LICENSE') },@{ URL=$runtime.licenseURL; File=(Join-Path $runtimeDir 'LICENSE-llama.cpp') })) {
    & curl.exe --fail --location --output $licence.File $licence.URL
    if ($LASTEXITCODE -ne 0) { throw "Could not fetch $($licence.File)." }
}
Remove-Item -LiteralPath $archive
Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'AI-DEPENDENCIES.json') -Destination $root
& (Join-Path $PSScriptRoot 'build.ps1') -Destination (Join-Path $root 'Clarion-Hybrid.exe')
