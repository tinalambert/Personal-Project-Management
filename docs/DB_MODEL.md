# SQLite database model

The schema is defined by the migrations in `backend/app/migrations.py`, and listed in [kanban-schema.json](./kanban-schema.json).

## Tables

- `users` has a unique lowercase username, a display name, a scrypt password hash, and an administrator flag.
- `sessions` holds the SHA-256 hash of each session token, and when it expires. The token itself is only in the user's cookie.
- `boards` belongs to one owner, who can have many.
- `board_members` gives other users the `editor` or `viewer` role on a board. The owner is not listed here.
- `columns` belongs to a board and has an ordered position. Cards in a column with `is_done` count as finished.
- `cards` belongs to a column and has a position within it, a title, details, priority, due date and assignee.
- `labels` belongs to a board, and `card_labels` connects them to cards.
- `checklist_items` and `comments` belong to a card.
- `activity` records changes to a board as text, so entries stay readable after the card or column is gone.

Deleting a user deletes the boards they own. On other boards their comments and activity stay without an author, and their cards become unassigned. Removing a member from a board also unassigns their cards there. All deletes are hard deletes.

Foreign keys use `ON DELETE CASCADE` or `SET NULL`. SQLite connections must enable foreign-key enforcement. `position` values start at zero and remain contiguous; writes that change order run in a transaction. Dates are `YYYY-MM-DD` text, and timestamps are UTC ISO 8601 text.

## Initial setup

An empty database gets the demo administrator `user` / `password`, with one board of demo cards. Later starts never seed again, even if that user is deleted. Other new users start with one empty board.

## Storage and migrations

The SQLite file is at `/data/kanban.sqlite3` in the container, backed by a named Docker volume. Local development uses `backend/data/kanban.sqlite3` unless `PM_DATABASE_PATH` is set.

The schema version is tracked using `PRAGMA user_version`. Migrations are forward-only and run in one transaction at startup. An existing database is first copied to `kanban.sqlite3.v<version>.bak`; to go back to an older release, restore that copy.

- Version 1: the MVP, with one board per user and no passwords.
- Version 2: accounts, sharing and the richer cards. The MVP user keeps their board and gets the password they already used, `password`.
