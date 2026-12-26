# Project Plan

This plan is the single source of truth for the MVP. Each part includes a checklist, tests, and success criteria. The implementation should proceed one part at a time. Pause for user approval before starting a new part unless the plan explicitly says it is already approved.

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
- [ ] Get user approval before starting Part 2.

### Tests

- None.

### Success criteria

- The plan is actionable and the implementation phases have explicit stop points.
- Frontend guidance reflects the current source tree and tooling.
- The user approves Part 1 and Part 2 may begin.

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
- `docker run --name pm-app -p 8000:8000 pm-app` serves the app.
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

- [x] Run all existing frontend unit tests (12 passed).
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

Status: not started

### Implementation

1. Replace or retain the existing login screen and hardcode `user` / `password`.
2. Show the login screen for unauthenticated users.
3. Show the Kanban board after successful login.
4. Add logout behavior that clears session UI state.
5. Keep board and chat state scoped to the active browser session.

### Tests

- Unit test valid login.
- Unit test invalid login and validation.
- Unit test logout state reset.
- Playwright test unauthenticated, login, board, and logout flow.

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

- Validate the schema JSON structure.
- Validate required entities and ownership fields.

### Success criteria

- The proposal is clear and normalized.
- It supports one board per user while retaining future multi-user support.
- The user approves the schema.

## Part 6: Persistent Kanban API

Status: complete

### Implementation

1. [x] Create the SQLite database and schema on startup.
2. [x] Implement board read behavior.
3. [x] Implement column rename behavior.
4. [x] Implement card create, read, update, move, and delete behavior.
5. [x] Scope operations to the MVP/default user and owning board.
6. [x] Add request validation and HTTP error responses.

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
- [x] Verify board data survives replacing the Docker container.

### Success criteria

- Board data persists across Docker container replacement using the `pm-data` volume.
- Card and column operations are scoped to the owning user.
- Backend, live-container, and Playwright tests pass.

The UI now displays an actionable error and retry button instead of staying on the loading screen if the board request fails.

## Part 7: Frontend and backend integration

Status: not started

### Implementation

1. Replace demo-state-only operations with `/api/board`, column, and card calls.
2. Convert backend numeric ids to prefixed frontend ids for drag-and-drop stability.
3. Strip frontend prefixes before API calls.
4. Use optimistic UI updates where useful without masking server failures.
5. Re-fetch the board after failed mutations and refresh after successful mutations.
6. Run Playwright against the backend-served frontend.

### Tests

- Update frontend unit tests for API-driven state.
- Test id prefix conversion and board conversion.
- Test card create, rename, delete, move, loading, and error states.
- Run end-to-end Playwright flows through the backend.

### Success criteria

- Reloading preserves board changes.
- Drag-and-drop updates card position and column.
- Backend errors produce visible UI feedback.

## Part 8: OpenRouter connectivity

Status: not started

### Implementation

1. Add an OpenRouter client in the backend.
2. Read `OPENROUTER_API_KEY` from `.env`.
3. Hardcode the OpenRouter base URL.
4. Use `openai/gpt-oss-120b`.
5. Add `POST /api/chat` with a minimal connectivity response.

### Tests

- Unit test missing API key returns HTTP 500.
- Run a live OpenRouter `2+2` call when the key is available.
- Skip the live test when the key is unavailable.

### Success criteria

- Live OpenRouter connectivity is verified.
- Missing configuration fails clearly.
- No API key is logged or committed.

## Part 9: Structured AI board updates

Status: not started

### Implementation

1. Define a structured chat response schema.
2. Send current board JSON and conversation history to the model.
3. Validate model output before applying changes.
4. Support create, edit, move, and delete card actions.
5. Persist validated actions and return the refreshed board.

### Tests

- Unit test schema validation.
- Unit test each supported action.
- Unit test invalid actions and unknown ids.
- Integration test mocked end-to-end chat updates.

### Success criteria

- AI responses produce only validated board updates.
- Failed updates do not partially corrupt persisted data.
- The refreshed board matches the requested changes.

## Part 10: AI chat sidebar

Status: not started

### Implementation

1. Add or refine the sidebar chat UI.
2. Display user and assistant history.
3. Send the current history and user message to `/api/chat`.
4. Apply the returned board and refresh immediately.
5. Display loading and error states.

### Tests

- Unit test message rendering and submit behavior.
- Unit test sending, loading, and error states.
- Integration test AI-triggered board updates with a mocked backend.
- Playwright test chat interaction and reflected board changes.

### Success criteria

- The sidebar is stable, readable, and responsive.
- AI-created or moved cards appear immediately in the UI.
- Chat remains usable when the backend returns an error.

## Verification commands

Run the smallest relevant test first, then the complete suite for the final phase.

### Frontend

```bash
cd frontend
npm install
npm run lint
npm run test:unit
npm run build
npm run test:e2e
npm run test:all
```

### Backend

```bash
PYTHONPATH=/absolute/path/to/repo pytest backend
```

### Container

```bash
docker build -t pm-app .
docker rm -f pm-app 2>/dev/null || true
docker run -d --name pm-app --env-file .env -p 8000:8000 pm-app
curl -sf http://127.0.0.1:8000/health
docker rm -f pm-app
```
