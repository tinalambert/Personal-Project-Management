# Project Management MVP

## Run locally

Requires Docker. For the AI chat, set `OPENROUTER_API_KEY` in a `.env` file in the project root.

Mac:

```bash
./scripts/start-mac.sh
```

Linux:

```bash
./scripts/start-linux.sh
```

Windows PowerShell:

```powershell
.\scripts\start-windows.ps1
```

Open `http://127.0.0.1:8000` and sign in with `user` / `password`.

Stop the container:

```bash
./scripts/stop-mac.sh
```

Use the matching Linux or Windows stop script on other platforms.

Board data is stored in the Docker volume `pm-data` and survives container rebuilds.
