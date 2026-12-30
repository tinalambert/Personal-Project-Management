import os
import sqlite3
from collections.abc import Generator
from contextlib import contextmanager
from pathlib import Path
from typing import Annotated

from fastapi import Depends

from backend.app.boards import create_board
from backend.app.migrations import DEFAULT_PASSWORD, DEFAULT_USERNAME, MIGRATIONS
from backend.app.security import hash_password

SCHEMA_VERSION = len(MIGRATIONS)

DEMO_CARDS = {
    "Backlog": [
        ("Align roadmap themes", "Draft quarterly themes with impact statements and metrics."),
        ("Gather customer signals", "Review support tags, sales notes, and churn feedback."),
    ],
    "Discovery": [
        ("Prototype analytics view", "Sketch initial dashboard layout and key drill-downs."),
    ],
    "In Progress": [
        ("Refine status language", "Standardize column labels and tone across the board."),
        ("Design card layout", "Add hierarchy and spacing for scanning dense lists."),
    ],
    "Review": [("QA micro-interactions", "Verify hover, focus, and loading states.")],
    "Done": [
        ("Ship marketing page", "Final copy approved and asset pack delivered."),
        ("Close onboarding sprint", "Document release notes and share internally."),
    ],
}


def get_database_path() -> Path:
    configured_path = os.getenv("PM_DATABASE_PATH")
    if configured_path:
        return Path(configured_path)
    return Path(__file__).resolve().parents[1] / "data" / "kanban.sqlite3"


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


Database = Annotated[sqlite3.Connection, Depends(get_db)]


@contextmanager
def read_transaction(connection: sqlite3.Connection) -> Generator[None, None, None]:
    # Several reads in one transaction all see the same state of the database.
    with connection:
        connection.execute("BEGIN")
        yield


@contextmanager
def write_transaction(connection: sqlite3.Connection) -> Generator[None, None, None]:
    # Take the write lock before reading, so changes never use a stale order.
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
        if version < SCHEMA_VERSION:
            migrate(connection, version)
        with write_transaction(connection):
            seed_demo_account(connection)
    finally:
        connection.close()


def migrate(connection: sqlite3.Connection, version: int) -> None:
    # Older releases cannot open an upgraded database, so keep a copy to go back to.
    if version > 0:
        path = get_database_path()
        backup = path.with_name(f"{path.name}.v{version}.bak")
        backup.unlink(missing_ok=True)
        connection.execute("VACUUM INTO ?", (str(backup),))

    # With foreign keys on, rebuilding a table would delete the rows that refer to it.
    connection.execute("PRAGMA foreign_keys = OFF")
    with write_transaction(connection):
        for step in MIGRATIONS[version:]:
            step(connection)
        if connection.execute("PRAGMA foreign_key_check").fetchone():
            raise RuntimeError("Database migration broke a foreign key.")
        connection.execute(f"PRAGMA user_version = {SCHEMA_VERSION}")
    connection.execute("PRAGMA foreign_keys = ON")


def seed_demo_account(connection: sqlite3.Connection) -> None:
    if connection.execute("SELECT 1 FROM users").fetchone():
        return
    user_id = connection.execute(
        """
        INSERT INTO users (username, display_name, password_hash, is_admin)
        VALUES (?, 'Demo User', ?, 1)
        """,
        (DEFAULT_USERNAME, hash_password(DEFAULT_PASSWORD)),
    ).lastrowid
    board_id = create_board(connection, user_id, "My Board")
    for title, cards in DEMO_CARDS.items():
        connection.executemany(
            """
            INSERT INTO cards (column_id, title, details, position)
            SELECT id, ?, ?, ? FROM "columns" WHERE board_id = ? AND title = ?
            """,
            [
                (card_title, details, position, board_id, title)
                for position, (card_title, details) in enumerate(cards)
            ],
        )
