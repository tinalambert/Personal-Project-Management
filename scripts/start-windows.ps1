Set-Location (Join-Path $PSScriptRoot "..")

# Fails harmlessly when no container exists.
docker rm -f pm-app 2>$null | Out-Null

$ErrorActionPreference = "Stop"

docker build -t pm-app .
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

# Volumes created by older images belong to root; the app runs as a regular user.
docker run --rm --user root -v pm-data:/data pm-app chown -R app:app /data
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

if (Test-Path ".env") {
    docker run -d --name pm-app --env-file .env -p 127.0.0.1:8000:8000 -v pm-data:/data pm-app
} else {
    docker run -d --name pm-app -p 127.0.0.1:8000:8000 -v pm-data:/data pm-app
}
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host "PM app started at http://127.0.0.1:8000"
