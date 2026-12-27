import sqlite3
from collections.abc import Callable

from backend.app.security import hash_password

# The MVP checked this login in the browser, so version 1 databases have no password.
DEFAULT_USERNAME = "user"
DEFAULT_PASSWORD = "password"

NOW = "strftime('%Y-%m-%dT%H:%M:%SZ', 'now')"


def _create_mvp_schema(connection: sqlite3.Connection) -> None:
    for statement in (
        """
        CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY,
            username TEXT NOT NULL UNIQUE
        )
        """,
        """
        CREATE TABLE IF NOT EXISTS boards (
            id INTEGER PRIMARY KEY,
            user_id INTEGER NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
            title TEXT NOT NULL DEFAULT 'My Board'
        )
        """,
        """
        CREATE TABLE IF NOT EXISTS "columns" (
            id INTEGER PRIMARY KEY,
            board_id INTEGER NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
            title TEXT NOT NULL,
            position INTEGER NOT NULL CHECK (position >= 0),
            UNIQUE (board_id, position)
        )
        """,
        """
        CREATE TABLE IF NOT EXISTS cards (
            id INTEGER PRIMARY KEY,
            column_id INTEGER NOT NULL REFERENCES "columns"(id) ON DELETE CASCADE,
            title TEXT NOT NULL,
            details TEXT NOT NULL DEFAULT '',
            position INTEGER NOT NULL CHECK (position >= 0),
            UNIQUE (column_id, position)
        )
        """,
    ):
        connection.execute(statement)


def _add_accounts_and_project_features(connection: sqlite3.Connection) -> None:
    for statement in (
        # Users and boards are rebuilt: SQLite cannot drop the UNIQUE constraint on
        # boards.user_id, or add a column whose default is the current time.
        f"""
        CREATE TABLE users_new (
            id INTEGER PRIMARY KEY,
            username TEXT NOT NULL UNIQUE,
            display_name TEXT NOT NULL,
            password_hash TEXT NOT NULL,
            is_admin INTEGER NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL DEFAULT ({NOW})
        )
        """,
        """
        INSERT INTO users_new (id, username, display_name, password_hash)
        SELECT id, username, username, '' FROM users
        """,
        "DROP TABLE users",
        "ALTER TABLE users_new RENAME TO users",
        f"""
        CREATE TABLE boards_new (
            id INTEGER PRIMARY KEY,
            owner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            title TEXT NOT NULL,
            description TEXT NOT NULL DEFAULT '',
            created_at TEXT NOT NULL DEFAULT ({NOW})
        )
        """,
        """
        INSERT INTO boards_new (id, owner_id, title)
        SELECT id, user_id, title FROM boards
        """,
        "DROP TABLE boards",
        "ALTER TABLE boards_new RENAME TO boards",
        "CREATE INDEX boards_owner ON boards (owner_id)",
        """
        CREATE TABLE sessions (
            token_hash TEXT PRIMARY KEY,
            user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            expires_at INTEGER NOT NULL
        )
        """,
        "CREATE INDEX sessions_user ON sessions (user_id)",
        """
        CREATE TABLE board_members (
            board_id INTEGER NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
            user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            role TEXT NOT NULL CHECK (role IN ('editor', 'viewer')),
            PRIMARY KEY (board_id, user_id)
        )
        """,
        "CREATE INDEX board_members_user ON board_members (user_id)",
        'ALTER TABLE "columns" ADD COLUMN is_done INTEGER NOT NULL DEFAULT 0',
        """UPDATE "columns" SET is_done = 1 WHERE title = 'Done'""",
        """
        ALTER TABLE cards ADD COLUMN priority TEXT NOT NULL DEFAULT 'none'
        CHECK (priority IN ('none', 'low', 'medium', 'high'))
        """,
        "ALTER TABLE cards ADD COLUMN due_date TEXT",
        """
        ALTER TABLE cards ADD COLUMN assignee_id INTEGER
        REFERENCES users(id) ON DELETE SET NULL
        """,
        "CREATE INDEX cards_assignee ON cards (assignee_id)",
        """
        CREATE TABLE labels (
            id INTEGER PRIMARY KEY,
            board_id INTEGER NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
            name TEXT NOT NULL,
            color TEXT NOT NULL,
            UNIQUE (board_id, name)
        )
        """,
        """
        CREATE TABLE card_labels (
            card_id INTEGER NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
            label_id INTEGER NOT NULL REFERENCES labels(id) ON DELETE CASCADE,
            PRIMARY KEY (card_id, label_id)
        )
        """,
        "CREATE INDEX card_labels_label ON card_labels (label_id)",
        """
        CREATE TABLE checklist_items (
            id INTEGER PRIMARY KEY,
            card_id INTEGER NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
            text TEXT NOT NULL,
            done INTEGER NOT NULL DEFAULT 0
        )
        """,
        "CREATE INDEX checklist_items_card ON checklist_items (card_id)",
        f"""
        CREATE TABLE comments (
            id INTEGER PRIMARY KEY,
            card_id INTEGER NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
            author_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
            body TEXT NOT NULL,
            created_at TEXT NOT NULL DEFAULT ({NOW})
        )
        """,
        "CREATE INDEX comments_card ON comments (card_id)",
        f"""
        CREATE TABLE activity (
            id INTEGER PRIMARY KEY,
            board_id INTEGER NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
            user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
            text TEXT NOT NULL,
            created_at TEXT NOT NULL DEFAULT ({NOW})
        )
        """,
        "CREATE INDEX activity_board ON activity (board_id)",
    ):
        connection.execute(statement)

    connection.execute(
        "UPDATE users SET password_hash = ?, is_admin = 1 WHERE username = ?",
        (hash_password(DEFAULT_PASSWORD), DEFAULT_USERNAME),
    )


# Entry N upgrades a database from version N to N + 1. Append only: never edit an
# entry that has been released.
MIGRATIONS: list[Callable[[sqlite3.Connection], None]] = [
    _create_mvp_schema,
    _add_accounts_and_project_features,
]
