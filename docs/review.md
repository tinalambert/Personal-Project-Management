# Code review

Reviewed 2026-12-27 at commit `54b309e`. Scope: the application code, build, scripts and CI. No code was changed.

This follows the review in [codereview.md](./codereview.md) (commit `fc069d5`). Findings fixed since then are not repeated; its open items are listed at the end.

## Status

Every finding below was addressed on 2026-12-27, along with H5 from the previous review: the API now uses server-side sessions. L4 was resolved by removing plain chat mode. The contrast (L6) and Windows (L9) items from the previous review are still open. The rest of this document describes the code as it was reviewed.

## Summary

The code is in good shape for a local MVP: small, readable and well tested. There are no high-priority findings. The most useful fixes concern the AI chat, where valid requests can fail, and overlapping saves, which can store or show the wrong board.

| Priority | Count | Meaning |
|---|---|---|
| High | 0 | Data loss or broken core features in ordinary use |
| Medium | 4 | Wrong results or failed requests in plausible cases |
| Low | 8 | Edge cases, polish and cleanup |

Each finding is marked with how it was established:

- **Reproduced**: observed by running the code.
- **By reading**: follows from the code, not run.

## Medium priority

### M1. Large AI requests always fail, with an unhelpful error

`backend/app/models.py:89`, `backend/app/routes/chat.py:26-50,103-105`. Reproduced: a reply with 21 actions returned 502, "Assistant returned an invalid structured response."

Replies are limited to 20 actions, but neither the prompt nor the JSON schema tells the model. A request such as "delete everything in Done" fails on a column with more than 20 cards. Nothing is changed, but retrying is unlikely to help and the message does not explain why.

- [ ] State the limit in the system prompt, and tell the model to say in its reply when work remains.
- [ ] Consider raising the limit. All actions already run in one transaction.

### M2. OpenRouter may use a provider that ignores the JSON schema

`backend/app/ai.py:30-32`. By reading, and from OpenRouter's documentation; not tested against the live service.

Structured output support varies by provider, even for the same model. OpenRouter recommends setting `require_parameters` so requests only go to providers that support the schema. The app does not set it, and the prompt does not describe the reply format, so an unsuitable provider would cause intermittent 502 errors.

- [ ] Send `"provider": {"require_parameters": true}` with structured requests.
- [ ] Keep the Pydantic validation, as providers may not enforce the schema exactly.
- [ ] Run the live OpenRouter test afterwards. If no provider qualifies, requests will fail outright.

See [Structured outputs](https://openrouter.ai/docs/guides/features/structured-outputs) and [OpenAI compatibility](https://openrouter.ai/docs/guides/features/compatibility).

### M3. Quick successive changes can be saved in the wrong order

`frontend/src/components/Workspace.tsx:74-97`. Reproduced in two parts: two quick changes send overlapping requests, and the backend gives a different result if they arrive swapped. Moving card 1 and then card 2 to the top of Discovery gives `2, 1, 3`; swapped, it gives `1, 2, 3`.

Each move sends a position based on the previous move having been applied, but nothing makes the second request wait. The backend's write lock prevents corruption, not reordering. The same applies to renaming a column twice. This is unlikely on a local connection, but the wrong order is saved without an error.

- [ ] Send saves one at a time by chaining each onto the previous promise.
- [ ] Add a test that the second request starts only after the first finishes.

### M4. A chat response can replace the board with an older version

`frontend/src/components/Workspace.tsx:164-167`. Reproduced: a column renamed while chat was finishing went back to its old name on screen.

The sequence is:

1. The server reads the board for the chat response.
2. A rename is saved, and the browser starts reloading the board.
3. The chat response arrives. It is treated as the newest data, so the correct reload is discarded.

The saved data is right, but the screen stays wrong until the next change or page load. The window is short.

- [ ] After a successful chat, call `loadBoard()` instead of using `response.board`.
- [ ] Add a regression test. The existing stale-response test only covers board loads.

## Low priority

- [ ] **L1. Very large numbers cause a 500.** `backend/app/models.py`, `backend/app/routes/board.py`. Reproduced with `10**30` as a card id, column id and position, including a position from the AI. Python or SQLite raises `OverflowError`. The transaction rolls back, so no data is harmed. Add an upper bound to the id and position types.
- [ ] **L2. Enter sends unfinished text for some languages.** `frontend/src/components/ChatPanel.tsx:103-108`. Reproduced with a simulated event. Japanese, Chinese and Korean input uses Enter to confirm a word, which here also sends the message. Skip sending when `event.nativeEvent.isComposing` is true. The column title at `KanbanColumn.tsx:62-69` has the same pattern.
- [ ] **L3. Board errors stay after a successful chat.** `frontend/src/components/Workspace.tsx:148-168`. Reproduced: "Unable to save column changes." remained after chat had returned a fresh board. Clear `boardError` when a new board is applied. Once a board is on screen, a failed reload also offers no Retry button.
- [ ] **L4. Plain chat mode is unused and skips the user check.** `backend/app/routes/chat.py:111-114`. Reproduced: an unknown `X-User` got a 200 response with `apply_updates: false`, which would spend OpenRouter credit. The frontend always sends `true`. Remove the option, or resolve the board before the branch.
- [ ] **L5. Chat history grows without limit.** `backend/app/models.py:27`, `frontend/src/components/Workspace.tsx:149-156`. By reading: each message resends the whole conversation, so long sessions get slower, cost more and could exceed the model's context. Send only the most recent messages, for example 20.
- [ ] **L6. A locked database can stall the whole server.** `backend/app/routes/chat.py:94,140`. By reading: the chat endpoint is `async` but makes blocking SQLite calls, which can wait up to 10 seconds for the write lock and hold up every other request. Run the database work with `run_in_threadpool`. SQLite connections already allow use from another thread.
- [ ] **L7. Accessibility gaps.** By reading: the column title input removes its focus outline without a replacement (`KanbanColumn.tsx:70`), and errors and new chat replies are not announced to screen readers. Add a focus style, `role="alert"` on errors and `aria-live="polite"` on the chat history.
- [ ] **L8. Build and script polish.**
  - The start scripts remove the running container before building, so a failed build leaves no app running. Build first. By reading.
  - The start scripts report success without checking that the app responds. Wait for `/health`, which nothing uses at present. By reading.
  - `.dockerignore` excludes `__pycache__` and `*.pyc` only at the top level, so compiled files are copied into the image. Confirmed in the current image. Use `**/__pycache__` and `**/*.pyc`.
  - CI never builds the Docker image, so a broken Dockerfile would go unnoticed. By reading.

## Still open from the previous review

- **H5, authentication:** login is checked only in the browser and the API trusts `X-User`. This is an accepted MVP decision, with the port limited to this machine. Server-side sessions are required before hosting it anywhere.
- **L6, contrast:** `#888888` on white is below the WCAG AA minimum. It is part of the specified colour scheme, so it needs a design decision.
- **L9, Windows:** the start script still needs a run on a real Windows machine.

## What is working well

- Ordering logic lives in one module and runs under a write lock, for both the API and the AI.
- AI output is validated, and its actions succeed or fail together.
- SQL values are parameterised, and card and column access is scoped to the user's board.
- OpenRouter failures and timeouts are handled separately, with messages suitable for display.
- Forms and chat keep the user's text when a request fails.

## Suggested order

1. **Chat reliability:** M1 and M2, both small backend changes.
2. **Board state:** M3, M4 and L3, all in `Workspace.tsx`.
3. **Quick fixes:** L1, L2, L4 and L8.
4. **The rest:** L5, L6 and L7.

Add a failing test for each bug before fixing it.

## How this was checked

| Check | Result |
|---|---|
| Backend tests | 23 passed, 2 skipped; 98% coverage |
| Frontend unit tests | 30 passed |
| ESLint and `tsc --noEmit` | No errors |
| `npm audit` | 0 vulnerabilities |

Backend bugs were reproduced against a temporary database with a mocked AI. Frontend bugs were reproduced with temporary component tests, since removed.

Not checked: Playwright tests, live OpenRouter calls, a Python dependency audit, the Linux and Windows scripts, and touch or mobile use.
