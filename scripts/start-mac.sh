#!/bin/bash
set -euo pipefail

cd "$(dirname "$0")/.."

docker rm -f pm-app >/dev/null 2>&1 || true
docker build -t pm-app .

# Volumes created by older images belong to root; the app runs as a regular user.
docker run --rm --user root -v pm-data:/data pm-app chown -R app:app /data

if [[ -f .env ]]; then
  docker run -d --name pm-app --env-file .env -p 127.0.0.1:8000:8000 -v pm-data:/data pm-app
else
  docker run -d --name pm-app -p 127.0.0.1:8000:8000 -v pm-data:/data pm-app
fi

echo "PM app started at http://127.0.0.1:8000"
