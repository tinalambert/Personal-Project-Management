# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

@AGENTS.md

`backend/AGENTS.md` and `frontend/AGENTS.md` hold per-directory file maps and conventions; read the relevant one before working there.

## Commands

Run the full app at http://127.0.0.1:8000 (rebuilds the image and replaces the `pm-app` container; use the `linux` or `windows` variants as needed):

```bash
./scripts/start-mac.sh
./scripts/stop-mac.sh
```

Backend, from the repository root. Python is pinned to 3.12, matching Docker:

```bash
uv run pytest backend
uv run pytest backend/tests/test_board_api.py -k "test_name"
PM_BASE_URL=http://127.0.0.1:8000 uv run pytest backend/tests/test_integration.py  # needs a running container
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

Playwright tests the app on port 8000 and does not start it. Run the start script first, and again after code changes, or it will test a stale build. Set `PLAYWRIGHT_BASE_URL` to test another instance. E2E tests change the persistent `pm-data` board and then restore it.

For frontend work with live reload, run the backend on port 8000 and `npm run dev` on port 3000, which proxies `/api/*` to it.

CI (`.github/workflows/ci.yml`) runs the backend tests, lint, unit tests and build, but not Playwright.

## Architecture

FastAPI serves both `/api/*` and the Next.js static export (`frontend/out`), so the frontend must stay statically exportable: no server-side Next.js features. The export is mounted only if `frontend/out` exists when the backend starts; otherwise `/` is a placeholder page. `next.config.ts` proxies the API in development only, because static exports do not support rewrites.

**Identity:** Login is checked only in `frontend/src/app/page.tsx`. The backend trusts the `X-User` header and resolves username to board through `get_board_id`; every column and card lookup is scoped by that board id. Only `user` is seeded, so other usernames get a 404.

**State flow:** `page.tsx` handles login only. `Workspace` owns board and chat state and makes all API calls; logging out unmounts it. `KanbanBoard` applies moves, renames and deletes optimistically, then calls back into `Workspace`, where `saveChange` persists them and reloads the board on success and on failure. Only the latest board load is applied, so stale responses cannot overwrite newer changes. Forms close only once a save succeeds.

**Drag and drop:** `detectCollisions` in `KanbanBoard` returns nothing when the pointer is outside every column, which cancels the move. The active card stays in collision detection so that dropping it in place is a no-op.

**IDs:** SQLite ids are integers, API responses return them as strings, and the frontend prefixes them (`col-`, `card-`) for dnd-kit. Convert with the helpers in `lib/kanban.ts` and `toBoardData` in `lib/api.ts`.

**Card ordering:** All card changes, from the API and the AI, go through `backend/app/cards.py`. Call its functions inside `write_transaction`, which takes the SQLite write lock before reading; otherwise concurrent requests work from a stale order. `UNIQUE (column_id, position)` means positions cannot be updated naively: `_set_order` shifts them clear, then rewrites them from zero.

**AI chat:** `POST /api/chat` sends the board JSON and history to OpenRouter with a strict JSON schema, validates the reply as `StructuredChatOutput`, applies all actions in one transaction (any failure rolls back everything), and returns the refreshed board. Adding or changing an action type means updating the hand-written schema in `routes/chat.py`, the Pydantic models in `models.py`, `apply_chat_actions` in `ai_actions.py`, and the `ChatAction` type in `lib/api.ts`. With `apply_updates: false`, it is plain chat without the board. `CHAT_TIMEOUT` in `lib/api.ts` must stay longer than `OPENROUTER_TIMEOUT` in `ai.py`, so the browser does not give up on a change the server then applies.

**Schema changes:** The version is tracked with `PRAGMA user_version` in `database.py`. There is no migration code yet; tables are created with `IF NOT EXISTS`, so altering one requires adding a migration as well as bumping `SCHEMA_VERSION`.
