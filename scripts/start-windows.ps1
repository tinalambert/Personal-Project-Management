Set-Location (Join-Path $PSScriptRoot "..")

# Build first, so that a failed build leaves the running app alone.
docker build -t pm-app .
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

# Fails harmlessly when no container exists.
docker rm -f pm-app 2>$null | Out-Null

$ErrorActionPreference = "Stop"

# Volumes created by older images belong to root; the app runs as a regular user.
docker run --rm --user root -v pm-data:/data pm-app chown -R app:app /data
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

if (Test-Path ".env") {
    docker run -d --name pm-app --env-file .env -p 127.0.0.1:8000:8000 -v pm-data:/data pm-app
} else {
    docker run -d --name pm-app -p 127.0.0.1:8000:8000 -v pm-data:/data pm-app
}
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

foreach ($attempt in 1..30) {
    try {
        Invoke-WebRequest -UseBasicParsing http://127.0.0.1:8000/health | Out-Null
        Write-Host "PM app started at http://127.0.0.1:8000"
        exit 0
    } catch {
        Start-Sleep -Seconds 1
    }
}
Write-Host "PM app did not start. Check: docker logs pm-app"
exit 1
