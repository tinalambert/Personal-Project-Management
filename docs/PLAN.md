# Project Plan

This plan is the single source of truth for the project. Parts 1 to 10 describe the MVP as it was built; part 11 changes some of its decisions. Each part includes a checklist, tests, and success criteria. The implementation should proceed one part at a time. Pause for user approval before starting a new part unless the plan explicitly says it is already approved.

## Working assumptions

- Local-only MVP.
- Single hardcoded login: `user` / `password`.
- Single board per user.
- SQLite is the persistence layer.
- FastAPI serves the API and the exported Next.js site.
- Docker is the primary local runtime.
- OpenRouter uses model `openai/gpt-oss-120b`.
- Keep the implementation simple and avoid unrelated features.

## Part 1: Planning and repository guidance

Status: complete

### Checklist

- [x] Review root AGENTS.md and existing documentation.
- [x] Review the existing Next.js frontend architecture and test setup.
- [x] Enrich this plan with detailed steps, tests, and success criteria.
- [x] Create frontend/AGENTS.md that accurately describes the frontend.
- [x] Get user approval before starting Part 2.

### Tests

- None.

### Success criteria

- The plan is actionable and the implementation phases have explicit stop points.
- Frontend guidance reflects the current source tree and tooling.
- The user approved Part 2 and implementation began.

## Part 2: Docker and FastAPI scaffolding

Status: complete; Docker build and container endpoints verified. Linux/Windows script execution was approved to skip.

### Implementation

1. Add a FastAPI application under backend/ using uv for Python dependencies.
2. Add a Dockerfile that builds a production container and starts FastAPI.
3. Add a `/health` endpoint returning a simple JSON readiness response.
4. Add a `/api/example` endpoint with deterministic JSON output.
5. Add start and stop scripts for macOS, Linux, and Windows.
6. Configure container port 8000 and load `.env` when provided.
7. Add minimal root README setup instructions.

### Scripts

- `scripts/start-mac.sh`
- `scripts/stop-mac.sh`
- `scripts/start-linux.sh`
- `scripts/stop-linux.sh`
- `scripts/start-windows.ps1`
- `scripts/stop-windows.ps1`

### Tests

- [x] Unit test `/health`.
- [x] Unit test the example API endpoint.
- [x] Integration test `/` returns HTML.
- [x] Integration test `/api/example` returns JSON.
- [x] Build and run the container from the repository root.

### Success criteria

- `docker build -t pm-app .` succeeds.
- `docker run --name pm-app -p 127.0.0.1:8000:8000 --env-file .env -v pm-data:/data pm-app` serves the app with persistent data.
- `/health` and `/api/example` return successful responses.
- `/` returns a valid HTML page.
- The container can be stopped with the platform script.

## Part 3: Add the existing frontend

Status: complete

### Implementation

1. Confirm the existing Next.js static export configuration in frontend/next.config.ts.
2. Build the frontend into an export directory in the Docker image.
3. Copy the export into the FastAPI runtime image.
4. Serve the exported page and assets from FastAPI.
5. Preserve `/api/*` routing for backend endpoints.
6. Verify the login and board UI loads through the backend-served origin. The browser smoke test mocks board data until the persistent API is implemented.

### Tests

- [x] Run the frontend unit tests.
- [x] Run frontend lint and static export build.
- [x] Add integration coverage for the backend-served `/` page and API routes.
- [x] Verify the login page, board heading, and five columns in Playwright using mocked board data.
- [x] Build and run the Docker image with the frontend export included.

### Success criteria

- The exported app loads at `http://127.0.0.1:8000/`.
- The static build, assets, and `/api/*` routes are served without conflict.
- Existing frontend unit tests, lint, and static build pass.
- A Playwright smoke test verifies login and board rendering with mocked API data.

## Part 4: Login experience

Status: complete

### Implementation

1. [x] Retain the existing login screen and hardcode `user` / `password`.
2. [x] Show the login screen for unauthenticated users.
3. [x] Show the Kanban board after successful login.
4. [x] Add logout behavior that clears session UI state.
5. [x] Keep board and chat state scoped to the active browser session.

### Tests

- [x] Unit test valid and invalid login.
- [x] Unit test logout state reset.
- [x] Playwright test unauthenticated, login, board, and logout flow.

### Success criteria

- Unauthenticated users only see the login screen.
- Valid credentials enter the board.
- Logout returns to login and clears board/chat state.

## Part 5: Database schema

Status: complete; schema approved

### Implementation

1. [x] Design normalized SQLite tables for users, boards, columns, cards, and ordering.
2. [x] Define foreign keys and user ownership.
3. [x] Save the proposal as JSON in docs/kanban-schema.json.
4. [x] Document rationale and migration approach in docs/DB_MODEL.md.
5. [x] Get user sign-off before implementation.

### Tests

- [x] Validate the schema JSON structure.
- [x] Validate required entities and ownership fields.

### Success criteria

- The proposal is clear and normalized.
- It supports one board per user while retaining future multi-user support.
- The user approves the schema.

## Part 6: Persistent Kanban API

Status: complete

### Implementation

1. [x] Create the SQLite database and schema on startup.
2. [x] Keep SQLite connections usable across FastAPI worker threads.
3. [x] Implement board read behavior.
4. [x] Implement column rename behavior.
5. [x] Implement card create, read, update, move, and delete behavior.
6. [x] Scope operations to the MVP/default user and owning board.
7. [x] Add request validation and HTTP error responses.

### API shape

- `GET /api/board`
- `PATCH /api/columns/{column_id}`
- `POST /api/cards`
- `PATCH /api/cards/{card_id}`
- `DELETE /api/cards/{card_id}`

### Tests

- [x] Unit test endpoint handlers.
- [x] Integration test board creation and retrieval.
- [x] Integration test column rename.
- [x] Integration test card create, edit, move, and delete.
- [x] Integration test user scoping, invalid requests, and missing resources.
- [x] Test concurrent requests against SQLite.
- [x] Verify board data survives replacing the Docker container.

### Success criteria

- Board data persists across Docker container replacement using the `pm-data` volume.
- Card and column operations are scoped to the owning user.
- Backend, live-container, and Playwright tests pass.

## Part 7: Frontend and backend integration

Status: complete

### Implementation

1. [x] Use backend APIs for board, column rename, and card operations.
2. [x] Prefix backend numeric ids for drag-and-drop and strip prefixes for API requests.
3. [x] Use optimistic updates where appropriate without hiding failures.
4. [x] Support inline card editing and save column renames on blur or Enter.
5. [x] Refresh after mutations and display backend errors.
6. [x] Show a retryable error state when the initial board load fails.
7. [x] Run Playwright against the backend-served frontend.

### Tests

- [x] Test id prefix conversion and board conversion.
- [x] Test card create, edit, rename, delete, move, loading, and error states.
- [x] Run end-to-end Playwright flows through the backend.
- [x] Verify card edits and column renames persist across reloads.
- [x] Verify card action buttons stay within cards at desktop board width.

### Success criteria

- Reloading preserves card edits and column renames.
- Drag-and-drop persists card position and column changes.
- Backend errors produce visible UI feedback and refresh authoritative board data.
- Initial board-load failures show a retryable error instead of an indefinite loading screen.
- The five board columns use the available width, with chat rendered below them.

## Part 8: OpenRouter connectivity

Status: complete

### Implementation

1. [x] Add an asynchronous OpenRouter client in the backend.
2. [x] Read `OPENROUTER_API_KEY` from the process environment (Docker loads `.env`).
3. [x] Hardcode the OpenRouter base URL.
4. [x] Use `openai/gpt-oss-120b`.
5. [x] Add `POST /api/chat` with request validation and provider error handling.

### Tests

- [x] Unit test missing API key returns HTTP 500.
- [x] Run a live OpenRouter `2+2` call when the key is available.
- [x] Skip the live test when the key is unavailable.

### Success criteria

- Live OpenRouter connectivity was verified with a `2+2` request.
- Missing configuration fails clearly.
- No API key is logged or committed.

## Part 9: Structured AI board updates

Status: complete; provider calls mocked in tests

### Implementation

1. [x] Define a strict structured chat response schema.
2. [x] Send the current board and conversation history to the model.
3. [x] Validate model output before applying changes.
4. [x] Support create, edit, move, and delete card actions.
5. [x] Apply actions transactionally and return the refreshed board.

### Tests

- [x] Unit test structured response validation and supported actions.
- [x] Test invalid structured output and unknown ids.
- [x] Verify failed multi-action updates roll back atomically.
- [x] Integration test mocked chat-driven board updates.

### Success criteria

- AI responses produce only validated board updates.
- Failed updates roll back without partially changing persisted data.
- The refreshed board matches the requested changes.

## Part 10: AI chat panel

Status: complete

### Implementation

1. [x] Render the chat panel below the full-width Kanban board.
2. [x] Display conversation history and AI responses.
3. [x] Send the current history and user message to `/api/chat`.
4. [x] Apply the returned board immediately.
5. [x] Display loading and error states.
6. [x] Keep long conversation history in a bounded, independently scrollable area.

### Tests

- [x] Unit test message rendering, submit, loading, and error states.
- [x] Test AI board updates with mocked responses.
- [x] Playwright test chat interaction and reflected board changes.
- [x] Verify the chat panel appears below the board and spans its available width.

### Success criteria

- The full-width board retains enough space for card content and actions.
- The chat panel is stable and responsive below the board.
- AI-created or moved cards appear immediately in the UI.
- Chat displays errors without blocking subsequent use.

## Part 11: Multi-user, multi-board application

Status: complete. This replaces the single login, single board and fixed columns of the MVP.

### Implementation

1. [x] Add registration, server-side sessions, account settings and user administration.
2. [x] Migrate existing databases to schema version 2, keeping a backup.
3. [x] Support many boards per user, shared with editors and viewers.
4. [x] Add, reorder and delete columns, and mark which ones count as done.
5. [x] Add priority, due date, assignee, labels, checklist and comments to cards.
6. [x] Add search and filters, an activity log, and a list of the user's tasks.
7. [x] Let the assistant set the new card fields.
8. [x] Fix the open findings in docs/review.md.

### Tests

- [x] Every API route rejects requests without a session, and boards are closed to non-members.
- [x] An MVP database upgrades without losing data, and a failed upgrade changes nothing.
- [x] Component tests cover each view, dialog and role.
- [x] Playwright covers accounts, sharing, boards, columns, cards and drag and drop.

## Verification commands

Run the smallest relevant test first, then the complete suite for the final phase.

### Frontend

```bash
cd frontend
npm ci
npm run lint
npm run test:unit
npm run build
npm run test:e2e
npm run test:all
```

### Backend

```bash
uv run pytest backend
```

### Container

```bash
docker build -t pm-app .
docker rm -f pm-app 2>/dev/null || true
docker run -d --name pm-app --env-file .env -p 127.0.0.1:8000:8000 -v pm-data:/data pm-app
curl -sf http://127.0.0.1:8000/health
```
