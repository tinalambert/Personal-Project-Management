# The Project Management web app

## Business Requirements

This project is building a Project Management App. Key features:
- A user can register, sign in, and manage their account; administrators manage all users
- A user can have many Kanban boards, and share each one with others as editors or viewers
- Columns can be added, renamed, reordered and deleted
- Cards can be moved with drag and drop, and have details, a priority, a due date, an assignee, labels, a checklist and comments
- Boards can be searched and filtered, and record their activity; "My tasks" lists a user's cards from every board
- There is an AI chat panel below the board; the AI is able to create / edit / move / delete one or more cards

## Limitations

This runs locally (in a docker container), and is not hardened for hosting on the internet

## Technical Decisions

- NextJS frontend
- Python FastAPI backend, including serving the static NextJS site at /
- Everything packaged into a Docker container
- Use "uv" as the package manager for python in the Docker container
- Use OpenRouter for the AI calls. An OPENROUTER_API_KEY is in .env in the project root
- Use `openai/gpt-oss-120b` as the model
- Use SQLite local database for the database, creating a new db if it doesn't exist
- Start and Stop server scripts for Mac, PC, Linux in scripts/

## Current Status

The MVP (parts 1 to 10 of docs/PLAN.md) and the expansion to a multi-user, multi-board app (part 11) are complete.

## Color Scheme

- Accent Yellow: `#ecad0a` - accent lines, highlights
- Blue Primary: `#209dd7` - links, key sections
- Purple Secondary: `#753991` - submit buttons, important actions
- Dark Navy: `#032147` - main headings
- Gray Text: `#888888` - supporting text, labels

## Coding standards

1. Use latest versions of libraries and idiomatic approaches as of today
2. Keep it simple - NEVER over-engineer, ALWAYS simplify, NO unnecessary defensive programming. No extra features - focus on simplicity.
3. Be concise. Keep README minimal. IMPORTANT: no emojis ever
4. When hitting issues, always identify root cause before trying a fix. Do not guess. Prove with evidence, then fix the root cause.

## Working documentation

All documents for planning and executing this project will be in the docs/ directory.
Please review the docs/PLAN.md document before proceeding.