# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

@AGENTS.md

`backend/AGENTS.md` and `frontend/AGENTS.md` hold per-directory file maps and conventions; read the relevant one before working there. All ten parts of `docs/PLAN.md` are complete, so the "Starting Point" section above is historical: the frontend is now fully integrated with the backend and Docker.

## Commands

Run the full app at http://127.0.0.1:8000 (rebuilds the image and replaces the `pm-app` container; use the `linux` or `windows` variants as needed):

```bash
./scripts/start-mac.sh
./scripts/stop-mac.sh
```

Backend, from the repository root. `PYTHONPATH=.` is required because code imports from `backend.app`:

```bash
PYTHONPATH=. uv run pytest backend
PYTHONPATH=. uv run pytest backend/tests/test_board_api.py -k "test_name"
PM_BASE_URL=http://127.0.0.1:8000 PYTHONPATH=. uv run pytest backend/tests/test_integration.py  # needs a running container
uv run uvicorn backend.app.main:app --reload  # without Docker
```

Two tests skip by default: the container integration test (needs `PM_BASE_URL`) and the live OpenRouter test (needs `OPENROUTER_API_KEY` in the environment; `.env` is only loaded by Docker).

Frontend, from `frontend/`:

```bash
npm run lint
npm run build                                   # static export to frontend/out
npm run test:unit -- src/lib/kanban.test.ts     # omit the path to run all
npm run test:e2e -- tests/kanban.spec.ts -g "test name"
```

Playwright tests the app on port 8000, not a dev server. It starts the container if nothing is listening but reuses one that is, so rerun the start script after code changes or it will test a stale build. E2E tests mutate the persistent `pm-data` board.

## Architecture

FastAPI serves both `/api/*` and the Next.js static export (`frontend/out`), so the frontend must stay statically exportable: no server-side Next.js features. The export is mounted only if `frontend/out` exists when the backend starts; otherwise `/` is a placeholder page. There is no CORS middleware or dev proxy, so `npm run dev` alone cannot reach the API.

**Identity:** Login is checked only in `frontend/src/app/page.tsx`. The backend trusts the `X-User` header and resolves username to board through `get_board_id`; every column and card lookup is scoped by that board id. Only `user` is seeded, so other usernames get a 404.

**State flow:** `page.tsx` owns board and chat state and makes all API calls. `KanbanBoard` applies drag-and-drop changes optimistically, then calls back into `page.tsx`, which persists them and refetches the board, both on success and on failure (a successful column rename is the exception and does not refetch).

**IDs:** SQLite ids are integers, API responses return them as strings, and the frontend prefixes them (`col-`, `card-`) for dnd-kit. Convert with the helpers in `lib/kanban.ts` and `toBoardData` in `lib/api.ts`.

**Card ordering:** `UNIQUE (column_id, position)` means positions cannot be updated naively. `set_card_order` shifts all positions past the current maximum, then rewrites them contiguously from zero. This logic exists twice, in `routes/board.py` and `ai_actions.py`; keep the two in step.

**AI chat:** `POST /api/chat` sends the board JSON and history to OpenRouter with a strict JSON schema, validates the reply as `StructuredChatOutput`, applies all actions in one transaction (any failure rolls back everything), and returns the refreshed board. Adding or changing an action type means updating the hand-written schema in `routes/chat.py`, the Pydantic models in `models.py`, `apply_chat_actions` in `ai_actions.py`, and the `ChatAction` type in `lib/api.ts`. With `apply_updates: false`, it is plain chat without the board.

**Schema changes:** The version is tracked with `PRAGMA user_version` in `database.py`. There is no migration code yet; tables are created with `IF NOT EXISTS`, so altering one requires adding a migration as well as bumping `SCHEMA_VERSION`.
