$ErrorActionPreference = "Stop"
Set-Location (Join-Path $PSScriptRoot "..")

docker rm -f pm-app 2>$null
docker build -t pm-app .

if (Test-Path ".env") {
    docker run -d --name pm-app --env-file .env -p 8000:8000 -v pm-data:/data pm-app
} else {
    docker run -d --name pm-app -p 8000:8000 -v pm-data:/data pm-app
}

Write-Host "PM app started at http://127.0.0.1:8000"
