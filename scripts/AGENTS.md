# Scripts guidance

Start and stop scripts for Mac, Linux, and Windows. Keep the three platforms equivalent.

- Start: rebuilds the `pm-app` image, then replaces the `pm-app` container, loads `.env` if present, and serves on port 8000, on this machine only, with the `pm-data` volume mounted at `/data`. Waits for `/health` before reporting success.
- Stop: removes the container. Board data stays in the `pm-data` volume.
