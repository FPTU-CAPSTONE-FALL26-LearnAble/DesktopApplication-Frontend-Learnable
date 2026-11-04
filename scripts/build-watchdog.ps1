$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
$output = Join-Path $repo 'out/watchdog'
New-Item -ItemType Directory -Path $output -Force | Out-Null
$source = Join-Path $repo 'native/demo-watchdog/Watchdog.cs'
$binary = Join-Path $output 'LearnAble.DemoWatchdog.exe'
if ((Test-Path -LiteralPath $binary) -and (Get-Item -LiteralPath $binary).LastWriteTimeUtc -ge (Get-Item -LiteralPath $source).LastWriteTimeUtc) { return }
$compiler = Join-Path $env:WINDIR 'Microsoft.NET/Framework64/v4.0.30319/csc.exe'
& $compiler /nologo /optimize+ /target:exe /platform:x64 "/out:$binary" $source
if ($LASTEXITCODE -ne 0) { throw 'Watchdog compilation failed' }
