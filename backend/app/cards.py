import sqlite3

from fastapi import HTTPException


def require_column(
    connection: sqlite3.Connection, board_id: int, column_id: int
) -> None:
    row = connection.execute(
        'SELECT id FROM "columns" WHERE id = ? AND board_id = ?',
        (column_id, board_id),
    ).fetchone()
    if row is None:
        raise HTTPException(status_code=404, detail="Column not found.")


def require_card(
    connection: sqlite3.Connection, board_id: int, card_id: int
) -> sqlite3.Row:
    row = connection.execute(
        """
        SELECT cards.id, cards.column_id
        FROM cards
        JOIN "columns" ON "columns".id = cards.column_id
        WHERE cards.id = ? AND "columns".board_id = ?
        """,
        (card_id, board_id),
    ).fetchone()
    if row is None:
        raise HTTPException(status_code=404, detail="Card not found.")
    return row


def _ordered_ids(connection: sqlite3.Connection, column_id: int) -> list[int]:
    rows = connection.execute(
        "SELECT id FROM cards WHERE column_id = ? ORDER BY position",
        (column_id,),
    ).fetchall()
    return [int(row["id"]) for row in rows]


def _next_position(connection: sqlite3.Connection, column_id: int) -> int:
    return connection.execute(
        "SELECT COALESCE(MAX(position), -1) + 1 FROM cards WHERE column_id = ?",
        (column_id,),
    ).fetchone()[0]


def _set_order(
    connection: sqlite3.Connection, column_id: int, card_ids: list[int]
) -> None:
    # Shift every card clear of the final range first, so that no update breaks
    # the UNIQUE (column_id, position) constraint.
    offset = _next_position(connection, column_id) + len(card_ids)
    connection.execute(
        "UPDATE cards SET position = position + ? WHERE column_id = ?",
        (offset, column_id),
    )
    connection.executemany(
        "UPDATE cards SET position = ? WHERE id = ?",
        list(enumerate(card_ids)),
    )


def _place(
    connection: sqlite3.Connection, column_id: int, card_id: int, position: int | None
) -> None:
    card_ids = _ordered_ids(connection, column_id)
    card_ids.remove(card_id)
    card_ids.insert(len(card_ids) if position is None else position, card_id)
    _set_order(connection, column_id, card_ids)


# The functions below change card order. Call them inside write_transaction.


def create_card(
    connection: sqlite3.Connection,
    board_id: int,
    column_id: int,
    title: str,
    details: str,
    position: int | None,
) -> int:
    require_column(connection, board_id, column_id)
    cursor = connection.execute(
        "INSERT INTO cards (column_id, title, details, position) VALUES (?, ?, ?, ?)",
        (column_id, title, details, _next_position(connection, column_id)),
    )
    card_id = int(cursor.lastrowid)
    _place(connection, column_id, card_id, position)
    return card_id


def update_card(
    connection: sqlite3.Connection,
    board_id: int,
    card_id: int,
    title: str | None,
    details: str | None,
) -> None:
    require_card(connection, board_id, card_id)
    connection.execute(
        """
        UPDATE cards
        SET title = COALESCE(?, title), details = COALESCE(?, details)
        WHERE id = ?
        """,
        (title, details, card_id),
    )


def move_card(
    connection: sqlite3.Connection,
    board_id: int,
    card_id: int,
    column_id: int | None,
    position: int | None,
) -> None:
    source_id = int(require_card(connection, board_id, card_id)["column_id"])
    target_id = source_id if column_id is None else column_id
    require_column(connection, board_id, target_id)
    if target_id != source_id:
        connection.execute(
            "UPDATE cards SET column_id = ?, position = ? WHERE id = ?",
            (target_id, _next_position(connection, target_id), card_id),
        )
        _set_order(connection, source_id, _ordered_ids(connection, source_id))
    _place(connection, target_id, card_id, position)


def delete_card(connection: sqlite3.Connection, board_id: int, card_id: int) -> None:
    column_id = int(require_card(connection, board_id, card_id)["column_id"])
    connection.execute("DELETE FROM cards WHERE id = ?", (card_id,))
    _set_order(connection, column_id, _ordered_ids(connection, column_id))
