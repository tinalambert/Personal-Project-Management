import os
import sqlite3
from collections.abc import Generator
from contextlib import contextmanager
from pathlib import Path


DEFAULT_USERNAME = "user"
DEFAULT_BOARD_TITLE = "My Board"
SCHEMA_VERSION = 1

INITIAL_COLUMNS = [
    (
        "Backlog",
        [
            ("Align roadmap themes", "Draft quarterly themes with impact statements and metrics."),
            ("Gather customer signals", "Review support tags, sales notes, and churn feedback."),
        ],
    ),
    (
        "Discovery",
        [("Prototype analytics view", "Sketch initial dashboard layout and key drill-downs.")],
    ),
    (
        "In Progress",
        [
            ("Refine status language", "Standardize column labels and tone across the board."),
            ("Design card layout", "Add hierarchy and spacing for scanning dense lists."),
        ],
    ),
    ("Review", [("QA micro-interactions", "Verify hover, focus, and loading states.")]),
    (
        "Done",
        [
            ("Ship marketing page", "Final copy approved and asset pack delivered."),
            ("Close onboarding sprint", "Document release notes and share internally."),
        ],
    ),
]

SCHEMA = (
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
)


def get_database_path() -> Path:
    configured_path = os.getenv("PM_DATABASE_PATH")
    if configured_path:
        return Path(configured_path)
    return Path(__file__).resolve().parents[2] / "backend" / "data" / "kanban.sqlite3"


def connect_db() -> sqlite3.Connection:
    database_path = get_database_path()
    database_path.parent.mkdir(parents=True, exist_ok=True)
    connection = sqlite3.connect(
        database_path,
        timeout=10,
        check_same_thread=False,
    )
    connection.row_factory = sqlite3.Row
    connection.execute("PRAGMA foreign_keys = ON")
    return connection


def get_db() -> Generator[sqlite3.Connection, None, None]:
    connection = connect_db()
    try:
        yield connection
    finally:
        connection.close()


@contextmanager
def write_transaction(connection: sqlite3.Connection) -> Generator[None, None, None]:
    # Take the write lock before reading, so changes never use a stale card order.
    with connection:
        connection.execute("BEGIN IMMEDIATE")
        yield


def init_db() -> None:
    connection = connect_db()
    try:
        version = connection.execute("PRAGMA user_version").fetchone()[0]
        if version > SCHEMA_VERSION:
            raise RuntimeError(
                f"Database schema version {version} is newer than supported version "
                f"{SCHEMA_VERSION}."
            )

        with connection:
            for statement in SCHEMA:
                connection.execute(statement)
            if version < SCHEMA_VERSION:
                connection.execute(f"PRAGMA user_version = {SCHEMA_VERSION}")
            seed_default_board(connection)
    finally:
        connection.close()


def seed_default_board(connection: sqlite3.Connection) -> None:
    connection.execute(
        "INSERT OR IGNORE INTO users (username) VALUES (?)",
        (DEFAULT_USERNAME,),
    )
    user_id = connection.execute(
        "SELECT id FROM users WHERE username = ?",
        (DEFAULT_USERNAME,),
    ).fetchone()["id"]

    connection.execute(
        "INSERT OR IGNORE INTO boards (user_id, title) VALUES (?, ?)",
        (user_id, DEFAULT_BOARD_TITLE),
    )
    board_id = connection.execute(
        "SELECT id FROM boards WHERE user_id = ?",
        (user_id,),
    ).fetchone()["id"]

    existing_columns = connection.execute(
        'SELECT COUNT(*) FROM "columns" WHERE board_id = ?',
        (board_id,),
    ).fetchone()[0]
    if existing_columns:
        return

    for column_position, (title, cards) in enumerate(INITIAL_COLUMNS):
        cursor = connection.execute(
            'INSERT INTO "columns" (board_id, title, position) VALUES (?, ?, ?)',
            (board_id, title, column_position),
        )
        column_id = cursor.lastrowid
        connection.executemany(
            """
            INSERT INTO cards (column_id, title, details, position)
            VALUES (?, ?, ?, ?)
            """,
            [
                (column_id, card_title, details, position)
                for position, (card_title, details) in enumerate(cards)
            ],
        )


def fetch_board_payload(connection: sqlite3.Connection, board_id: int) -> dict:
    board = connection.execute(
        "SELECT id, title FROM boards WHERE id = ?",
        (board_id,),
    ).fetchone()
    column_rows = connection.execute(
        'SELECT id, title, position FROM "columns" WHERE board_id = ? ORDER BY position',
        (board_id,),
    ).fetchall()
    card_rows = connection.execute(
        """
        SELECT cards.id, cards.column_id, cards.title, cards.details
        FROM cards
        JOIN "columns" ON "columns".id = cards.column_id
        WHERE "columns".board_id = ?
        ORDER BY cards.column_id, cards.position
        """,
        (board_id,),
    ).fetchall()

    cards = {
        str(row["id"]): {
            "id": str(row["id"]),
            "title": row["title"],
            "details": row["details"],
        }
        for row in card_rows
    }
    cards_by_column: dict[int, list[str]] = {
        int(row["id"]): [] for row in column_rows
    }
    for row in card_rows:
        cards_by_column[int(row["column_id"])].append(str(row["id"]))

    return {
        "board": {"id": str(board["id"]), "title": board["title"]},
        "columns": [
            {
                "id": str(row["id"]),
                "title": row["title"],
                "position": row["position"],
                "cardIds": cards_by_column[int(row["id"])],
            }
            for row in column_rows
        ],
        "cards": cards,
    }
