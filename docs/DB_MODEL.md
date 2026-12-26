# SQLite database model

The schema is implemented in `backend/app/database.py`. It stores one board per user while retaining separate user records for future multi-user use.

## Tables

- `users` has a unique username. The MVP login remains hardcoded in the frontend, so credentials are not stored in SQLite.
- `boards` belongs to one user. A unique `user_id` enforces one board per user.
- `columns` belongs to a board and has an ordered position. The API creates the five fixed columns on first setup; users can rename them but cannot add, remove, or reorder them.
- `cards` belongs to a column and has a title, details, and position within that column. Deleting a card is a hard delete.

Foreign keys use `ON DELETE CASCADE`. SQLite connections must enable foreign-key enforcement. `position` values start at zero and remain contiguous after a move; writes that change order run in a transaction.

The schema is specified in [kanban-schema.json](./kanban-schema.json).

## Initial setup

When the database is empty, create the hardcoded `user`, one board, and the five existing demo columns. Seed the current frontend demo cards once during this initial setup. Do not reseed or reset board data on later starts.

## Identity and ownership

The MVP UI sends the username in `X-User`. The API can resolve that username to a user row and scope board operations through `boards.user_id`. This header is only an MVP-local identity convention, not secure authentication; a future authentication system should derive the user id from a server-validated session instead.

## Storage and migrations

Use a SQLite file at `/data/kanban.sqlite3` in the container, backed by a named Docker volume so data survives container replacement. Local non-container development uses `backend/data/kanban.sqlite3` unless `PM_DATABASE_PATH` is set.

The schema version is tracked using SQLite `PRAGMA user_version`. The first startup creates the schema and sets the version to `1`. No migrations exist yet; future schema changes should use forward-only migrations that run transactionally. Tests use temporary database files.
