# Runs the Report 5 end-to-end suite against the GCP dev backend.
#   pwsh -ExecutionPolicy Bypass -File .\e2e\run-e2e.ps1
# Asks for the accounts and their passwords (hidden). The passwords live only in this process's environment while the
# suite runs, and are cleared when it ends. Needs: the learnable-dev VM and Judge0 running, the app built with
# `npx electron-vite build --mode gcp`. Do not use the mouse or keyboard while it runs (about 45 minutes).
param(
    [string]$Lecturer = 'LEC0001',
    [string]$Examiner = 'examiner002',
    [string]$StudentA,
    [string]$StudentB,
    [string]$StudentC,
    [string]$Web = $env:LA_WEB
)
$ErrorActionPreference = 'Stop'
$gcloudBin = "$env:LOCALAPPDATA\Google\Cloud SDK\google-cloud-sdk\bin"
if (-not (Get-Command gcloud -ErrorAction SilentlyContinue) -and (Test-Path $gcloudBin)) { $env:Path = "$gcloudBin;$env:Path" }
$ip = gcloud compute instances describe learnable-dev --zone us-west1-b --format 'value(networkInterfaces[0].accessConfigs[0].natIP)'
if (-not $ip) { throw 'learnable-dev is not running.' }
$api = "https://$($ip -replace '\.', '-').sslip.io/api/v1"
if (-not $Web) { $Web = Read-Host 'Web app address (https://...)' }
if (-not $StudentA) { $StudentA = Read-Host 'Student code A' }
if (-not $StudentB) { $StudentB = Read-Host 'Student code B (stays not checked in)' }
if (-not $StudentC) { $StudentC = Read-Host 'Student code C (low-vision profile)' }

function Read-Secret([string]$Prompt) {
    $s = Read-Host $Prompt -AsSecureString
    return [Net.NetworkCredential]::new('', $s).Password
}
$names = 'LA_LECTURER_PW', 'LA_EXAMINER_PW', 'LA_STUDENT_A_PW', 'LA_STUDENT_B_PW', 'LA_STUDENT_C_PW'
try {
    $env:LA_LECTURER_PW = Read-Secret "Password for $Lecturer"
    $env:LA_EXAMINER_PW = Read-Secret "Password for $Examiner"
    $env:LA_STUDENT_A_PW = Read-Secret "Password for $StudentA"
    $env:LA_STUDENT_B_PW = Read-Secret "Password for $StudentB (Enter = same as $StudentA)"
    if (-not $env:LA_STUDENT_B_PW) { $env:LA_STUDENT_B_PW = $env:LA_STUDENT_A_PW }
    $env:LA_STUDENT_C_PW = Read-Secret "Password for $StudentC (Enter = same as $StudentA)"
    if (-not $env:LA_STUDENT_C_PW) { $env:LA_STUDENT_C_PW = $env:LA_STUDENT_A_PW }
    $env:LA_API = $api; $env:LA_WEB = $Web
    $env:LA_LECTURER = $Lecturer; $env:LA_EXAMINER = $Examiner
    $env:LA_STUDENT_A = $StudentA; $env:LA_STUDENT_B = $StudentB; $env:LA_STUDENT_C = $StudentC
    Write-Host "`nBackend $api. Starting; keep hands off the keyboard and mouse." -ForegroundColor Cyan
    node "$PSScriptRoot\gcp\run.mjs"
} finally {
    foreach ($n in $names) { Remove-Item "Env:$n" -ErrorAction SilentlyContinue }
}
