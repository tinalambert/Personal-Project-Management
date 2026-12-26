# Code review

Reviewed 2026-12-26 at commit `fc069d5`. Scope: backend, frontend, tests, Docker, scripts, dependencies and docs.

## Remediation status

Updated 2026-12-26. The findings below describe the code as reviewed; ticked items have since been fixed. Three points remain open:

- **H5:** the app now accepts connections from this machine only. Server-side sessions are still needed before hosting it anywhere.
- **L6:** keyboard dragging and form labels are fixed. The low-contrast grey is part of the specified colour scheme, so it is unchanged pending a design decision.
- **L9:** the container no longer runs as root, and the Windows start script stops on a failed build. That script still needs a run on a real Windows machine.

Behaviour that changed as a result:

- Dropping a card on a card in another column now inserts it there instead of at the end (L3).
- Failed forms and chat messages keep their text, and chat shows the server's reason for a failure.
- Playwright no longer tries to start the app; run the start script first.

## Summary

The MVP is in good shape: small, readable, sensibly structured, and all 46 tests pass. The problems are in paths the tests do not cover. Four are user-facing bugs that change the board or break chat in ordinary use, and should be fixed first.

| Priority | Count | Meaning |
|---|---|---|
| High | 5 | Wrong board changes, broken chat, or network exposure |
| Medium | 9 | Errors in less common cases, lost input, or broken tooling |
| Low | 10 | Cleanup, polish and hardening |

Each finding is marked with how it was established:

- **Reproduced**: observed in an isolated copy of the app.
- **By reading**: follows from the code, not run.

## High priority

### H1. Dropping a card where it started moves it to the end of the column

`frontend/src/components/KanbanBoard.tsx:57-107`. Reproduced: picking up card 1 in Backlog and releasing it in place changed the order from `1, 2` to `2, 1`, and saved it.

Collision detection excludes the dragged card, so its own slot resolves to the column, which means "append to end".

- [x] Keep the active card in collision detection and do nothing when a card is dropped on itself.
- [x] Add a Playwright test for picking up and releasing in place.

### H2. Dropping a card outside the board still moves it

`frontend/src/components/KanbanBoard.tsx:73,101`. Reproduced: dropping a Discovery card in the top-left corner of the page moved it to Backlog.

`closestCorners` always finds a target, however far away, and `lastOverId` supplies another fallback.

- [x] Remove the `closestCorners` and `lastOverId` fallbacks so a drop with no target cancels the move.
- [x] Add a Playwright test. Fix together with H1.

### H3. Escape saves a column rename instead of cancelling it

`frontend/src/components/KanbanColumn.tsx:56-71`. Reproduced: typing "Oops" over "Discovery" and pressing Escape saved "Oops".

Escape resets the draft and immediately blurs the input. The blur handler still sees the old draft and saves it.

- [x] Make the blur handler skip saving when Escape triggered it, for example with a ref.
- [x] Add a component test for Escape.

### H4. One long chat message breaks chat until logout

`frontend/src/app/page.tsx:201-233`, `backend/app/models.py:10,16`. Reproduced: a 5,001-character message returned 422, and so did a following "hello".

The rejected message stays in the history sent with every later request, and the same 5,000-character limit applies there. The "Something went wrong" placeholder is also sent to the model as if the assistant had said it.

- [x] Add `maxLength={5000}` to the chat input.
- [x] Send only successful exchanges as history.
- [x] Test that chat works again after a failed message.

### H5. The app is exposed to the local network without authentication

`scripts/start-*`. By reading: `-p 8000:8000` publishes on all interfaces. The API trusts the `X-User` header, so anyone who can reach the machine can read or change the board and spend OpenRouter credit. Trusting the header is an accepted MVP decision, but it assumes local-only access.

- [x] Use `-p 127.0.0.1:8000:8000` in all three start scripts and the commands in `docs/PLAN.md`.
- [ ] Before hosting the app anywhere, replace `X-User` with server-side sessions.

## Medium priority

### M1. Concurrent card changes can fail or corrupt ordering

`backend/app/routes/board.py:112-201`, `backend/app/ai_actions.py:102-164`. Reproduced: 200 overlapping writes on 8 threads gave 10 to 15 HTTP 500s (`UNIQUE constraint failed: cards.column_id, cards.position`) and gaps in positions.

Card order is read before SQLite takes a write lock, so two requests can work from the same stale order. This is unlikely with one user, but quick successive moves or a move during an AI update can overlap.

- [x] Run `BEGIN IMMEDIATE` before reading order in create, move, delete and chat actions. Re-read the card's current column inside the transaction.
- [x] Add a concurrent-write test; the existing one only covers reads.

A trial of this fix on create and update removed all errors and gaps under the same load.

### M2. Chat can report failure after changing the board

`frontend/src/lib/api.ts` (`DEFAULT_TIMEOUT`), `backend/app/ai.py:23`, `frontend/src/app/page.tsx:225-233`. Reproduced: after the client timed out, the server still applied the AI's change.

Browser and server both use 30 seconds, and the server's limit applies per network operation rather than to the whole call. The board is not refreshed after a chat error, so the user may retry and create duplicates.

- [x] Give chat a longer client timeout than the server's total limit.
- [x] Refresh the board after a chat error.

### M3. A failed column rename still shows the unsaved name

`frontend/src/components/KanbanColumn.tsx:26`. Reproduced: with the save failing, the input kept "Not saved" while the server had "In Progress". The draft is only initialised once and ignores later board updates.

- [x] Reset the draft when `column.title` changes, including after a failed save.

### M4. Failed card saves discard what the user typed

`frontend/src/components/NewCardForm.tsx:18-20`, `frontend/src/components/KanbanCard.tsx:40-41`. Reproduced for adding a card; editing is the same by reading. Both forms close before the save finishes. There are also no length limits in the UI, so titles over 500 or details over 5,000 characters always fail this way.

- [x] Await the save and close the form only on success.
- [x] Add matching `maxLength` values, including 200 for column titles.

### M5. Playwright cannot start the server itself

`frontend/playwright.config.ts:26-32`. Reproduced: with the port free, the run fails with "Process from config.webServer exited early", because the start script exits as soon as the container is launched. The container is also left running. `CLAUDE.md` and `frontend/README.md` wrongly say Playwright can start it.

- [x] Remove `webServer` and require the start script first, or run the container in the foreground for tests.
- [x] Correct both docs.

### M6. Frontend dependencies have known vulnerabilities

`npm audit` reports 28 (6 critical, 14 high), 7 of them in production packages. `pip-audit` found none in the Python dependencies. Real exposure is limited: the shipped site is static files, so Next.js, Vite and Vitest only run during development and builds.

- [x] Run `npm audit fix`.
- [x] Upgrade `next` and `eslint-config-next` together (audit suggests 16.5.3), then run all tests.

### M7. The assistant label is invisible, and replies can be hard to follow

`frontend/src/components/ChatSidebar.tsx:49-70`. Reproduced: the "Assistant" label is 70% white on white. New replies are not scrolled into view once the history overflows, and line breaks are collapsed. Card details collapse line breaks too.

- [x] Use a dark label colour on assistant messages.
- [x] Scroll to the newest message.
- [x] Use `whitespace-pre-wrap` for chat messages and card details.

### M8. Moves are sent from inside a state updater

`frontend/src/components/KanbanBoard.tsx:109-116`. Reproduced: under React StrictMode, which Next.js uses in development, each move sends two requests. Production currently sends one, but React expects updaters to have no side effects.

- [x] Compute the new columns from `board`, set the state, then call `onMoveCard` once.

### M9. Important paths are untested

Coverage is 91% backend and 77% frontend. The gaps match where the bugs are:

- `backend/app/ai.py` is at 33%: OpenRouter errors, timeouts and malformed replies are never exercised.
- Reordering within a column by drag, and dropping onto a specific card, have no browser test.
- Failed add, delete, move, rename and chat requests have no page-level tests.
- There is no CI, so tests only run when someone remembers.

Actions:

- [x] Test `request_openrouter` failures with a mocked `httpx` transport.
- [x] Add tests for the failure paths above alongside their fixes.
- [x] Add a small GitHub Actions workflow for backend tests, lint, unit tests and build.

## Low priority

- [x] **L1. Duplicated ordering logic.** `board.py` and `ai_actions.py` each implement lookups, ordering and moves. Extract one shared module; doing this with M1 means fixing it once.
- [x] **L2. Repeated validation.** `strip_title` appears five times in `models.py`. Use one annotated type with `StringConstraints(strip_whitespace=True, min_length=1)`.
- [x] **L3. Cross-column drops always go to the end.** `KanbanBoard.tsx:94-101` ignores the card being hovered. This looks deliberate, but users cannot choose a position in one step. Confirm the intended behaviour.
- [x] **L4. Overlapping board refreshes.** Each change triggers a full refetch, and an older response can briefly overwrite a newer one. A chat or board response arriving after logout also restores cleared state. Ignore outdated responses. By reading.
- [x] **L5. Misleading chat errors.** Every failure shows "Unable to reach the assistant", including a missing API key or an AI action with an unknown id (returned as 404). Return 502 for bad AI actions and show the server's `detail`.
- [ ] **L6. Accessibility.** Cards are focusable and announced as draggable, but there is no keyboard sensor. Add `KeyboardSensor`. Placeholder-only labels in `NewCardForm` need `aria-label`. The `#888888` grey is about 3.5:1 on white, below the 4.5:1 AA minimum; changing it is a design decision.
- [x] **L7. Tooling friction.** `pytest` needs `PYTHONPATH=.`; set `pythonpath = ["."]` under pytest settings in `pyproject.toml`. `npx tsc --noEmit` fails on test files; referencing `vitest/globals` in `src/test/vitest.d.ts` fixes it (verified). Local Python is 3.15 but Docker uses 3.12; add a `.python-version`. `npm run dev` cannot reach the API.
- [x] **L8. Unused code and files.** Remove `/api/example` (and its tests), the unused SVGs in `frontend/public`, the tracked `frontend/test-results/.last-run.json` (then ignore the folder), and the no-op `cardsById` memo. The local-only add and edit fallbacks in `KanbanBoard` exist only for tests. `ChatSidebar` is no longer a sidebar.
- [ ] **L9. Container and scripts.** The container runs as root; if changed, existing `pm-data` files need their ownership updated. The Windows start script does not check whether `docker build` succeeded, so it could start an old image. It has never been run, so test it on Windows.
- [x] **L10. Placeholder saved as data.** Empty details are stored as "No details yet." (`page.tsx:120`), which the AI then sees as real content. Store an empty string and show the placeholder in the UI.

## What is working well

- All SQL values are parameterised, and card and column access is scoped to the user's board.
- AI output is validated and applied in one transaction; a failed action rolls back the rest.
- No API key was found in the branch history, and `.env` is excluded from git and the Docker image.
- Backend tests use temporary databases, and browser tests restore the data they change.

## Suggested order

1. **Drag and rename bugs:** H1, H2, H3, M3, M8. These are all in two components.
2. **Chat reliability:** H4, M2, M7, L5.
3. **Local exposure:** H5, a one-line change per command.
4. **Data integrity:** M1 with L1.
5. **Tooling:** M5, M6, M9, L7.
6. **Everything else:** M4 and the remaining low-priority items.

Add a failing test for each bug before fixing it.

## How this was checked

All tracked source, tests, scripts and docs were read. Also run: the full test suites, lint, type checking, coverage, `npm audit` and `pip-audit`. Bugs were reproduced against a temporary container with its own data, since removed.

Not checked: the Linux and Windows scripts, browsers other than Chromium, and mobile or touch use.
