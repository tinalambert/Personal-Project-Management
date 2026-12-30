# Backend guidance

The backend is a FastAPI application packaged with the repository.

- Entry point and lifespan: `backend/app/main.py`
- SQLite connection, startup and demo seed: `backend/app/database.py`; schema: `backend/app/migrations.py`
- Sessions and the current user: `backend/app/auth.py`; password hashing: `backend/app/security.py`
- Board roles and the activity log: `backend/app/access.py`
- User, board and card logic: `backend/app/users.py`, `backend/app/boards.py`, `backend/app/cards.py`
- Card and column positions: `backend/app/ordering.py`
- OpenRouter client and structured board actions: `backend/app/ai.py` and `backend/app/ai_actions.py`
- Endpoints: `backend/app/routes/` (`auth`, `users`, `boards`, `cards`, `chat`)
- Request validation models: `backend/app/models.py`
- Package manager: uv
- Runtime: Python 3.12
- Local server port: 8000
- Test suite: `backend/tests`. The `client` fixture is signed in as the demo user; `sign_up` and `share` add more users.

Use `PM_DATABASE_PATH` to override the local default database path. The Docker image
stores data at `/data/kanban.sqlite3`; the start scripts mount the persistent `pm-data`
volume there. Keep endpoint logic small, check access with `board_access` or `item_access`
inside the same `write_transaction` as the change, and add a migration for every schema change.
Wrap related reads in `read_transaction`, so that they see the same state of the database.
Requests use snake_case fields, and responses use camelCase.
