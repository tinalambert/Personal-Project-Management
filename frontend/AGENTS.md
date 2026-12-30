# Frontend guidance

## Purpose

The frontend is a Next.js 16 / React 19 client for the project management app: accounts, boards, cards, user administration, and an AI chat panel below each board.

## Architecture

- `src/app/page.tsx`: checks the session, then shows the login form or the view in the URL hash.
- `src/app/layout.tsx`, `src/app/globals.css`: metadata, fonts, Tailwind and color variables.
- `src/components/`
  - `AuthForm`, `AppShell` (header and navigation), `Backdrop`
  - `BoardList`, `TasksView`, `UsersView`, `AccountView`: one per view
  - `LoadError`: load error with a Retry button
  - `Workspace`: one open board, with its filters, chat and dialogs
  - `BoardToolbar`: board heading, filters and buttons
  - `KanbanBoard`, `KanbanColumn`, `ColumnMenu`, `KanbanCard`, `KanbanCardPreview`, `NewCardForm`: the board and drag and drop
  - `Dialog`, and the `CardDialog`, `BoardSettings` and `ActivityDialog` built on it
  - `CardDiscussion`: the checklist and comments in `CardDialog`
  - `ChatPanel`
- `src/lib/`
  - `kanban.ts`: board types, input limits, filters, dates, id prefixes, and card movement
  - `api.ts`: one function per backend endpoint, and `toBoardData`
  - `hooks.ts`: `useLoad` for a view's data, `useAction` for a form's busy and error state
  - `useBoard.ts`: loads one board, saves changes one at a time, and reloads
  - `useChat.ts`: chat messages, sending and errors
  - `route.ts`: URL hash routes
  - `ui.ts`: shared Tailwind class names
- `src/test/data.ts`: test data and `mockServer`, which replaces `fetch`.
- `src/test/workspace.tsx`: opens a board in `Workspace` for component tests.
- `tests/`: Playwright tests. `fixtures.ts` creates a temporary account for each test.

## Runtime state

- The session is an HttpOnly cookie, so scripts cannot read it. `GET /api/auth/me` says who is signed in.
- Leaving a board unmounts `Workspace`, which clears its chat and filters. Chat history is not persisted.
- Boards reload when the window regains focus, to pick up changes by other members.
- Viewers get a read-only board. Hide controls they cannot use; the backend enforces the roles.
- Show `errorMessage(error, fallback)` near the control that failed, with `role="alert"`.

## Backend integration

- API calls use relative `/api/*` URLs.
- Column and card ids are prefixed (`col-`, `card-`) for drag-and-drop by `toBoardData`. The functions in `api.ts` take prefixed ids and strip them. Other ids are not prefixed.

## Drag and drop

- `@dnd-kit/core` and `@dnd-kit/sortable` provide drag-and-drop behavior.
- `KanbanBoard` computes the next column and card position, updates local state, and invokes the mutation callback.
- `findCardLocation` resolves the resulting column and card position.
- Filters only hide cards. Moves are computed on the full columns, so hidden cards keep their place.
- Dropping on a card inserts at that card's position, in the same or another column. Dropping below the last card appends. Dropping in place or outside every column does nothing.
- On touch screens, hold a card to pick it up; a swipe scrolls.
- Cards can also be moved with the keyboard: Space to pick up, arrow keys to move, Space to drop.

## Build and serving

- Next.js uses static export in `next.config.ts`.
- `npm run dev` proxies `/api/*` to a backend on port 8000; builds have no proxy.
- Static export settings include `output: "export"`, trailing slashes, and unoptimized images.
- The backend serves the exported site at `/`; API routes remain under `/api`.

## Styling

- Use Tailwind CSS 4 utility classes, the shared class names in `lib/ui.ts`, and existing global CSS variables.
- Preserve the project color scheme:
  - Accent yellow: `#ecad0a`
  - Primary blue: `#209dd7`
  - Secondary purple: `#753991`
  - Dark navy: `#032147`
  - Gray text: `#888888`
- Use `lucide-react` for icons. Icon-only buttons need an `aria-label` and a `title`.
- Columns share the board width and scroll sideways below 220px each; the page itself must not scroll sideways.
- Prefer existing spacing, border, shadow, and typography patterns.

## Testing

- Unit/component tests use Vitest, jsdom, React Testing Library, and jest-dom.
- Test files live next to source under `src/**/*.test.ts` or `src/**/*.test.tsx`.
- Playwright uses Chromium and WebKit (install both with `npx playwright install chromium webkit`) and targets the backend-served app at port 8000, which must already be running.
- Browser tests run in parallel, each with its own temporary accounts.

Commands:

```bash
npm run lint
npm run test:unit
npm run build
npm run test:e2e
npm run test:all
```

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
