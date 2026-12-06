# Starter den lokale Kokebok <-> T3 Code AI-broen
# Bruk: powershell -ExecutionPolicy Bypass -File .\agent\Start-KokebokAgent.ps1

$ErrorActionPreference = "Stop"
$RepoRoot = Split-Path -Parent $PSScriptRoot
$WorkflowSource = Join-Path $RepoRoot "workflows\kokebok-agent.ts"
$T3WorkflowsDir = Join-Path $env:USERPROFILE ".t3\workflows"
$WorkflowTarget = Join-Path $T3WorkflowsDir "kokebok-agent.ts"

if (Test-Path $T3WorkflowsDir) {
    Copy-Item -Path $WorkflowSource -Destination $WorkflowTarget -Force
    Write-Host "[Kokebok Agent] Synkroniserte T3-workflow til $WorkflowTarget"
} else {
    Write-Warning "[Kokebok Agent] Fant ikke $T3WorkflowsDir — sørg for at T3 Code er installert."
}

$AgentDir = $PSScriptRoot
if (-not (Test-Path (Join-Path $AgentDir "node_modules"))) {
    Write-Host "[Kokebok Agent] Installerer agent-avhengigheter..."
    Push-Location $AgentDir
    npm.cmd install
    Pop-Location
}

Write-Host "[Kokebok Agent] Starter Firestore <-> T3 Code bro..."
Push-Location $AgentDir
node kokebok-bridge.mjs
Pop-Location
