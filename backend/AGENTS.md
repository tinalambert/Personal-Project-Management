# Backend guidance

The backend is a FastAPI application packaged with the repository.

- Entry point and lifespan: `backend/app/main.py`
- SQLite connection, schema initialization, and demo seed: `backend/app/database.py`
- Board and card endpoints: `backend/app/routes/board.py`
- Card lookups, ordering, and changes, shared by the API and AI: `backend/app/cards.py`
- OpenRouter client and structured board actions: `backend/app/ai.py` and `backend/app/ai_actions.py`
- Chat endpoint: `backend/app/routes/chat.py`
- Request validation models: `backend/app/models.py`
- Package manager: uv
- Runtime: Python 3.12
- Local server port: 8000
- Test suite: `backend/tests`

Use `PM_DATABASE_PATH` to override the local default database path. The Docker image
stores data at `/data/kanban.sqlite3`; the start scripts mount the persistent `pm-data`
volume there. Keep endpoint logic small, scope board operations by the `X-User`
username, change cards only inside `write_transaction`, and preserve the database schema version/migration behavior.
