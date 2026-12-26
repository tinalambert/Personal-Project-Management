# Kanban Studio

The Next.js frontend for the Project Management MVP. It is exported as a static site and served by the FastAPI backend.

## Run

Use the start script for your platform, as described in the root [README](../README.md). `npm run dev` alone shows the login page but cannot reach the API.

## Tests

```bash
npm ci
npm run lint
npm run test:unit
npm run test:e2e
```

The end-to-end tests run against the app on port 8000. They start the container if needed, but reuse one that is already running, so rerun the start script after code changes.
