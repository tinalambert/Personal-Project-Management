import sqlite3
from dataclasses import dataclass

from fastapi import HTTPException

ROLES = ["viewer", "editor", "owner"]

# How to find the board that each kind of item belongs to.
BOARD_QUERIES = {
    "Column": 'SELECT board_id FROM "columns" WHERE id = ?',
    "Label": "SELECT board_id FROM labels WHERE id = ?",
    "Card": """
        SELECT "columns".board_id FROM cards
        JOIN "columns" ON "columns".id = cards.column_id
        WHERE cards.id = ?
    """,
    "Comment": """
        SELECT "columns".board_id FROM comments
        JOIN cards ON cards.id = comments.card_id
        JOIN "columns" ON "columns".id = cards.column_id
        WHERE comments.id = ?
    """,
    "Checklist item": """
        SELECT "columns".board_id FROM checklist_items
        JOIN cards ON cards.id = checklist_items.card_id
        JOIN "columns" ON "columns".id = cards.column_id
        WHERE checklist_items.id = ?
    """,
}


@dataclass(frozen=True)
class BoardAccess:
    """A user's checked access to one board."""

    board_id: int
    user_id: int
    role: str


def board_role(
    connection: sqlite3.Connection, user_id: int, board_id: int
) -> str | None:
    """The user's role on a board, or None if they are not on it."""
    row = connection.execute(
        """
        SELECT 'owner' AS role FROM boards WHERE id = :board AND owner_id = :user
        UNION ALL
        SELECT role FROM board_members WHERE board_id = :board AND user_id = :user
        """,
        {"board": board_id, "user": user_id},
    ).fetchone()
    return row["role"] if row else None


def board_access(
    connection: sqlite3.Connection,
    user_id: int,
    board_id: int,
    minimum_role: str,
    item: str = "Board",
) -> BoardAccess:
    role = board_role(connection, user_id, board_id)
    # Without access, the board looks the same as one that does not exist.
    if role is None:
        raise HTTPException(status_code=404, detail=f"{item} not found.")
    if ROLES.index(role) < ROLES.index(minimum_role):
        raise HTTPException(
            status_code=403, detail="You do not have permission to do this."
        )
    return BoardAccess(board_id, user_id, role)


def item_access(
    connection: sqlite3.Connection,
    user_id: int,
    item: str,
    item_id: int,
    minimum_role: str,
) -> BoardAccess:
    row = connection.execute(BOARD_QUERIES[item], (item_id,)).fetchone()
    if row is None:
        raise HTTPException(status_code=404, detail=f"{item} not found.")
    return board_access(connection, user_id, row["board_id"], minimum_role, item)


def require_on_board(
    connection: sqlite3.Connection, access: BoardAccess, item: str, item_id: int
) -> None:
    row = connection.execute(BOARD_QUERIES[item], (item_id,)).fetchone()
    if row is None or row["board_id"] != access.board_id:
        raise HTTPException(status_code=404, detail=f"{item} not found.")


def log_activity(
    connection: sqlite3.Connection, access: BoardAccess, text: str
) -> None:
    connection.execute(
        "INSERT INTO activity (board_id, user_id, text) VALUES (?, ?, ?)",
        (access.board_id, access.user_id, text),
    )
