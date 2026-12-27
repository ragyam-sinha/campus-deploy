param(
    [switch]$WithTunnel
)

$ErrorActionPreference = "Stop"
$RepoRoot = Resolve-Path (Join-Path $PSScriptRoot "..\..")
Set-Location $RepoRoot

if (-not (Test-Path ".env.selfhost")) {
    Write-Error ".env.selfhost not found. Copy .env.selfhost.example to .env.selfhost first."
    exit 1
}

if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
    Write-Error "Docker CLI not found in PATH. Start Docker Desktop (or reopen your terminal after installing it)."
    exit 1
}

Write-Host "==> Starting CampusDeploy AI self-hosted stack (web + api + rag + worker + caddy)..." -ForegroundColor Cyan
docker compose --env-file .env.selfhost up -d --build
if ($LASTEXITCODE -ne 0) {
    exit $LASTEXITCODE
}

Write-Host "==> Waiting for http://localhost/health ..." -ForegroundColor Cyan
for ($i = 1; $i -le 30; $i++) {
    try {
        $health = Invoke-RestMethod -Uri "http://localhost/health" -TimeoutSec 3
        if ($health.status -eq "ok") {
            Write-Host "==> CampusDeploy AI is LIVE at http://localhost" -ForegroundColor Green
            break
        }
    } catch {
        Start-Sleep -Seconds 2
    }
}

if ($WithTunnel) {
    if (-not (Get-Command cloudflared -ErrorAction SilentlyContinue)) {
        Write-Warning "cloudflared not found in PATH. Reopen your terminal after installation to use -WithTunnel."
        exit 0
    }
    Write-Host "==> Opening free Cloudflare HTTPS tunnel for http://localhost ..." -ForegroundColor Cyan
    cloudflared tunnel --url http://localhost:80
}
