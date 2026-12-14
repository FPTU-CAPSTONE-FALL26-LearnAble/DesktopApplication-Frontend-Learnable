$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
$compiler = Join-Path $env:WINDIR 'Microsoft.NET/Framework64/v4.0.30319/csc.exe'
# Builds each standard-user native helper next to its source; skipped when the binary is newer than the source.
function Build-Helper($folder, $sourceFolder, $sourceName, $binaryName) {
    $output = Join-Path $repo "out/$folder"
    New-Item -ItemType Directory -Path $output -Force | Out-Null
    $source = Join-Path $repo "native/$sourceFolder/$sourceName"
    $binary = Join-Path $output $binaryName
    if ((Test-Path -LiteralPath $binary) -and (Get-Item -LiteralPath $binary).LastWriteTimeUtc -ge (Get-Item -LiteralPath $source).LastWriteTimeUtc) { return }
    & $compiler /nologo /optimize+ /target:exe /platform:x64 "/out:$binary" $source
    if ($LASTEXITCODE -ne 0) { throw "$binaryName compilation failed" }
}
Build-Helper 'watchdog' 'demo-watchdog' 'Watchdog.cs' 'LearnAble.DemoWatchdog.exe'
Build-Helper 'companion' 'exam-companion' 'Companion.cs' 'LearnAble.ExamCompanion.exe'
Build-Helper 'screen-reader' 'screen-reader-probe' 'ScreenReaderProbe.cs' 'LearnAble.ScreenReaderProbe.exe'
