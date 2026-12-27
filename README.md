# Kanban Studio

A project management app with accounts, shared Kanban boards and an AI assistant.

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

Open `http://127.0.0.1:8000` and create an account, or sign in with `user` / `password`. That demo account is an administrator, so change its password on the Account page.

Stop the container:

```bash
./scripts/stop-mac.sh
```

Use the matching Linux or Windows stop script on other platforms.

Data is stored in the Docker volume `pm-data` and survives container rebuilds. When a new version upgrades the database, it first saves a copy next to it, such as `kanban.sqlite3.v1.bak`.

The app is meant for this machine only. Before hosting it anywhere, serve it over HTTPS, set `secure=True` on the session cookie in `backend/app/auth.py`, and add rate limiting to the login.
