# Kanban Studio

The Next.js frontend for the project management app. It is exported as a static site and served by the FastAPI backend.

## Run

Use the start script for your platform, as described in the root [README](../README.md). For live reload, also run `npm run dev` and open `http://localhost:3000`; it uses the API on port 8000.

## Tests

```bash
npm ci
npm run lint
npm run test:unit
npm run test:e2e
```

The end-to-end tests run against the app on port 8000. Run the start script first, and again after code changes.
