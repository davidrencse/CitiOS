param([switch]$NoBrowser, [switch]$SetupOnly)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$projectRoot = Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $projectRoot
$backendProcess = $null
$frontendProcess = $null

function Assert-Exit([string]$Action) {
    if ($LASTEXITCODE -ne 0) { throw "$Action failed (exit $LASTEXITCODE). See the output above." }
}

function Wait-Service([string]$Url, $Process, [string]$Log) {
    $deadline = (Get-Date).AddSeconds(120)
    while ((Get-Date) -lt $deadline) {
        $Process.Refresh()
        if ($Process.HasExited) { throw "Service exited. Check $Log" }
        try {
            $response = Invoke-WebRequest -Uri $Url -UseBasicParsing -TimeoutSec 3
            if ($response.StatusCode -eq 200) { return }
        } catch { }
        Start-Sleep -Milliseconds 500
    }
    throw "Timed out waiting for $Url. Check $Log"
}

try {
    Write-Host "`nCitiOS | Local workspace`n"
    if (-not (Get-Command node -ErrorAction SilentlyContinue)) { throw 'Install Node.js 22 LTS, then run start.bat again.' }
    if (-not (Get-Command npm.cmd -ErrorAction SilentlyContinue)) { throw 'npm is missing. Reinstall Node.js with npm included.' }
    $nodeVersion = & node --version
    if ([int]($nodeVersion.TrimStart('v').Split('.')[0]) -lt 20) { throw 'Node.js 20 or newer is required.' }

    if (-not (Test-Path '.venv/Scripts/python.exe')) {
        if (-not (Get-Command python -ErrorAction SilentlyContinue)) { throw 'Install Python 3.10 or newer and add it to PATH.' }
        & python -c 'import sys; assert sys.version_info >= (3, 10)'
        Assert-Exit 'Python version check'
        & python -m venv .venv
        Assert-Exit 'Creating the Python environment'
    }
    $pythonPath = Join-Path $projectRoot '.venv/Scripts/python.exe'
    New-Item -ItemType Directory -Force -Path '.cache', 'logs' | Out-Null

    $requirementsHash = (Get-FileHash 'backend/requirements.txt').Hash
    if (-not (Test-Path '.cache/backend-deps') -or (Get-Content '.cache/backend-deps' -Raw).Trim() -ne $requirementsHash) {
        Write-Host 'Installing Python dependencies...'
        & $pythonPath -m pip install -r backend/requirements.txt
        Assert-Exit 'Python dependency installation'
        Set-Content '.cache/backend-deps' $requirementsHash
    }

    $frontendHash = (Get-FileHash 'frontend/package-lock.json').Hash
    if (-not (Test-Path 'frontend/node_modules/next/dist/bin/next') -or -not (Test-Path '.cache/frontend-deps') -or (Get-Content '.cache/frontend-deps' -Raw).Trim() -ne $frontendHash) {
        Push-Location frontend
        try {
            Write-Host 'Installing frontend dependencies...'
            & npm.cmd ci --no-audit --no-fund
            Assert-Exit 'Frontend dependency installation'
        } finally { Pop-Location }
        Set-Content '.cache/frontend-deps' $frontendHash
    }

    if (-not (Test-Path 'backend/.env')) { Copy-Item 'backend/.env.example' 'backend/.env' }
    if (-not (Test-Path 'frontend/.env.local')) { Copy-Item 'frontend/.env.example' 'frontend/.env.local' }
    Write-Host 'Enter your OpenAI and Mapbox keys on the first-run setup screen.'
    Write-Host 'You can also explore without keys and add them later in Settings.'
    if ($SetupOnly) { Write-Host 'Setup complete.'; exit 0 }

    foreach ($port in @(3000, 8000)) {
        $listeners = [System.Net.NetworkInformation.IPGlobalProperties]::GetIPGlobalProperties().GetActiveTcpListeners()
        if ($listeners.Port -contains $port) { throw "Port $port is already in use. Close the existing service before starting CitiOS." }
    }

    $env:PYTHONIOENCODING = 'utf-8'
    $env:NEXT_TELEMETRY_DISABLED = '1'
    $backendProcess = Start-Process -FilePath $pythonPath -ArgumentList '-m uvicorn main:app --host 127.0.0.1 --port 8000' -WorkingDirectory (Join-Path $projectRoot 'backend') -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $projectRoot 'logs/backend.log') -RedirectStandardError (Join-Path $projectRoot 'logs/backend-error.log')
    Wait-Service 'http://127.0.0.1:8000/' $backendProcess 'logs/backend-error.log'

    $nodePath = (Get-Command node).Source
    $frontendProcess = Start-Process -FilePath $nodePath -ArgumentList 'node_modules/next/dist/bin/next dev --hostname 127.0.0.1 --port 3000' -WorkingDirectory (Join-Path $projectRoot 'frontend') -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $projectRoot 'logs/frontend.log') -RedirectStandardError (Join-Path $projectRoot 'logs/frontend-error.log')
    Wait-Service 'http://127.0.0.1:3000/' $frontendProcess 'logs/frontend-error.log'

    Write-Host "`nCitiOS is ready: http://localhost:3000"
    Write-Host 'API documentation: http://localhost:8000/docs'
    Write-Host 'Keep this window open. Press Ctrl+C to stop both services. Logs are in logs/.'
    if (-not $NoBrowser) { Start-Process 'http://localhost:3000' }
    while ($true) {
        Start-Sleep -Seconds 1
        $backendProcess.Refresh()
        $frontendProcess.Refresh()
        if ($backendProcess.HasExited -or $frontendProcess.HasExited) { throw 'A service stopped. Check logs/ for details.' }
    }
} catch {
    Write-Host "`nCitiOS could not start: $($_.Exception.Message)" -ForegroundColor Red
    exit 1
} finally {
    foreach ($service in @($frontendProcess, $backendProcess)) {
        if ($null -ne $service) {
            $service.Refresh()
            if (-not $service.HasExited) {
                try {
                    $stopResult = Start-Process -FilePath 'taskkill.exe' -ArgumentList "/PID $($service.Id) /T /F" -WindowStyle Hidden -Wait -PassThru
                    if ($stopResult.ExitCode -ne 0) { Write-Warning "Could not stop service $($service.Id). Close it before restarting CitiOS." }
                } catch { Write-Warning "Could not stop service $($service.Id): $($_.Exception.Message)" }
            }
        }
    }
}
