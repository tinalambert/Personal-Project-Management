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

Playwright tests the app on port 8000 and does not start it. Run the start script first, and again after code changes, or it will test a stale build. Set `PLAYWRIGHT_BASE_URL` to test another instance. E2E and container tests register temporary accounts and delete them afterwards, so they run in parallel and never touch existing data. Use the `account` and `createAccount` fixtures in `tests/fixtures.ts`.

For frontend work with live reload, run the backend on port 8000 and `npm run dev` on port 3000, which proxies `/api/*` to it.

CI (`.github/workflows/ci.yml`) runs the backend tests, lint, unit tests and build, then builds the image and runs the container and Playwright tests against it.

## Architecture

FastAPI serves both `/api/*` and the Next.js static export (`frontend/out`), so the frontend must stay statically exportable: no server-side Next.js features. The export is mounted only if `frontend/out` exists when the backend starts; otherwise `/` is a placeholder page. `next.config.ts` proxies the API in development only, because static exports do not support rewrites.

**Identity:** `auth.py` issues an HttpOnly session cookie and stores only its hash. `current_user` resolves it for every route except register, login and logout; `test_every_api_route_requires_a_session` checks this. A 401 makes `lib/api.ts` send `SIGNED_OUT_EVENT`, which returns the app to the login form. Failed logins are 400 for that reason.

**Access:** Every board route goes through `board_access` or `item_access` in `access.py` with a minimum role (viewer, editor, owner). Boards the user cannot see return 404, and actions above their role return 403. Ids inside a request body, such as a target column, assignee or label, must also be checked against the board with `require_on_board` or `_require_member`.

**Views:** The app is one static page, so the current view is in the URL hash (`lib/route.ts`), including the open card (`#/boards/1/cards/2`).

**State flow:** `page.tsx` holds the signed-in user and picks the view. `Workspace` shows one board and its chat, whose state is in `lib/useBoard.ts` and `lib/useChat.ts`. `KanbanBoard` applies moves, renames and card deletes optimistically, then calls back into `Workspace`, which saves through `saveChange` in `useBoard`. It sends saves one at a time and reloads the board after the last one, on success and on failure. Only the latest board load is applied, so stale responses cannot overwrite newer changes. Dialogs save through `useAction`, show their own errors, and then reload the board. Forms close only once a save succeeds.

**Drag and drop:** `detectCollisions` in `KanbanBoard` returns nothing when the pointer is outside every column, which cancels the move. The active card stays in collision detection so that dropping it in place is a no-op.

**IDs:** SQLite ids are integers, API responses return them as strings, and the frontend prefixes them (`col-`, `card-`) for dnd-kit. Convert with the helpers in `lib/kanban.ts` and `toBoardData` in `lib/api.ts`.

**Ordering:** Cards within a column, and columns within a board, share `ordering.py`. Call its functions inside `write_transaction`, which takes the SQLite write lock before reading; otherwise concurrent requests work from a stale order. The `UNIQUE` position constraints mean positions cannot be updated naively: `_set_order` shifts them clear, then rewrites them from zero. All card changes, from the API and the AI, go through `cards.py`.

**Partial updates:** Models based on `Update` tell omitted fields from null ones, so sending null clears a due date or assignee but is rejected for a title.

**AI chat:** `POST /api/boards/{id}/chat` sends the board JSON and recent history to OpenRouter with a strict JSON schema, validates the reply as `StructuredChatOutput`, and applies all actions in one transaction (any failure rolls back everything). The frontend then reloads the board. Adding or changing an action type means updating the hand-written schema and prompt in `routes/chat.py`, the Pydantic models in `models.py`, and `apply_chat_actions` in `ai_actions.py`. `CHAT_TIMEOUT` in `lib/api.ts` must stay longer than `OPENROUTER_TIMEOUT` in `ai.py`, so the browser does not give up on a change the server then applies.

**Schema changes:** Append a function to `MIGRATIONS` in `migrations.py`; never edit a released one. The version is the length of that list, tracked with `PRAGMA user_version`. New databases run every migration too. Migrations run in one transaction with foreign keys off, after saving a backup.
