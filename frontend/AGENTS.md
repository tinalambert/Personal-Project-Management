# Frontend guidance

## Purpose

The frontend is a Next.js 16 / React 19 client for the Project Management MVP. It presents a single Kanban board, login state, card and column controls, drag-and-drop, and an AI chat panel below the board.

## Architecture

- `src/app/page.tsx`
  - Renders the login screen using the hardcoded MVP credentials `user` / `password`, then the workspace.
- `src/components/Workspace.tsx`
  - Owns board loading, chat state, mutations, and error state for the signed-in user.
- `src/app/layout.tsx`
  - Defines page metadata and loads the Manrope and Space Grotesk fonts.
- `src/app/globals.css`
  - Defines Tailwind imports and application color variables.
- `src/components/KanbanBoard.tsx`
  - Owns drag-and-drop context and coordinates board-level mutations.
- `src/components/KanbanColumn.tsx`
  - Renders a fixed board column, rename input, card list, and add-card form.
- `src/components/KanbanCard.tsx`
  - Renders sortable cards, inline editing, and delete controls.
- `src/components/KanbanCardPreview.tsx`
  - Renders the drag overlay.
- `src/components/ChatPanel.tsx`
  - Renders the chat panel below the board, including history, loading state, errors, and message submission.
- `src/components/NewCardForm.tsx`
  - Handles inline card creation.
- `src/lib/kanban.ts`
  - Defines board types, input length limits, test board data, id prefix helpers, card movement, and location lookup.
- `src/lib/api.ts`
  - Wraps backend fetch calls and converts backend board ids to frontend-prefixed ids.
- `src/test/setup.ts`
  - Configures the Vitest jsdom test environment.
- `tests/kanban.spec.ts`
  - Contains Playwright coverage for the user-facing board.
- `tests/static-page.spec.ts`
  - Smoke tests login and board rendering through the FastAPI-served export.

## Runtime state

- Board and chat state are held in React state in `Workspace`.
- The board is loaded from and persisted to the backend, which must be running. Chat history is not persisted.
- Login state is client-only for the MVP and does not use a persistent token.
- Logout unmounts `Workspace`, which clears board and chat state.
- Backend errors should be surfaced in the existing board or chat error areas.

## Backend integration

- API calls use relative `/api/*` URLs unless `NEXT_PUBLIC_API_BASE` is set.
- All API calls send `X-User` with the active username.
- Backend numeric ids are prefixed for drag-and-drop:
  - Columns use `col-`.
  - Cards use `card-`.
- Strip prefixes with `fromColumnId` or `fromCardId` before numeric API parameters.
- `toBoardData` converts API payloads into the frontend `BoardData` shape.

## Drag and drop

- `@dnd-kit/core` and `@dnd-kit/sortable` provide drag-and-drop behavior.
- `KanbanBoard` computes the next column and card position, updates local state, and invokes the mutation callback.
- `findCardLocation` resolves the resulting column and card position.
- Dropping on a card inserts at that card's position, in the same or another column. Dropping below the last card appends. Dropping in place or outside every column does nothing.
- Cards can also be moved with the keyboard: Space to pick up, arrow keys to move, Space to drop.

## Build and serving

- Next.js uses static export in `next.config.ts`.
- `npm run dev` proxies `/api/*` to a backend on port 8000; builds have no proxy.
- Static export settings include `output: "export"`, trailing slashes, and unoptimized images.
- The backend serves the exported site at `/`; API routes remain under `/api`.

## Styling

- Use Tailwind CSS 4 utility classes and existing global CSS variables.
- Preserve the project color scheme:
  - Accent yellow: `#ecad0a`
  - Primary blue: `#209dd7`
  - Secondary purple: `#753991`
  - Dark navy: `#032147`
  - Gray text: `#888888`
- Prefer existing spacing, border, shadow, and typography patterns.

## Testing

- Unit/component tests use Vitest, jsdom, React Testing Library, and jest-dom.
- Test files live next to source under `src/**/*.test.ts` or `src/**/*.test.tsx`.
- Playwright uses Chromium and targets the backend-served app at port 8000, which must already be running.
- Browser tests use the shared persistent board sequentially and clean up test mutations.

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
