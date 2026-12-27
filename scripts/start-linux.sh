#!/bin/bash
set -euo pipefail

cd "$(dirname "$0")/.."

# Build first, so that a failed build leaves the running app alone.
docker build -t pm-app .
docker rm -f pm-app >/dev/null 2>&1 || true

# Volumes created by older images belong to root; the app runs as a regular user.
docker run --rm --user root -v pm-data:/data pm-app chown -R app:app /data

if [[ -f .env ]]; then
  docker run -d --name pm-app --env-file .env -p 127.0.0.1:8000:8000 -v pm-data:/data pm-app
else
  docker run -d --name pm-app -p 127.0.0.1:8000:8000 -v pm-data:/data pm-app
fi

for _ in {1..30}; do
  if curl -sf http://127.0.0.1:8000/health >/dev/null; then
    echo "PM app started at http://127.0.0.1:8000"
    exit 0
  fi
  sleep 1
done
echo "PM app did not start. Check: docker logs pm-app" >&2
exit 1
