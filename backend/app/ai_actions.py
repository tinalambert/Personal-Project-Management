import sqlite3

from fastapi import HTTPException

from backend.app.models import (
    ChatAction,
    CreateCardAction,
    DeleteCardAction,
    MoveCardAction,
    UpdateCardAction,
)


def _require_column(
    connection: sqlite3.Connection, board_id: int, column_id: int
) -> None:
    row = connection.execute(
        'SELECT id FROM "columns" WHERE id = ? AND board_id = ?',
        (column_id, board_id),
    ).fetchone()
    if row is None:
        raise HTTPException(status_code=404, detail="Column not found.")


def _require_card(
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
        "SELECT id FROM cards WHERE column_id = ? ORDER BY position, id",
        (column_id,),
    ).fetchall()
    return [int(row["id"]) for row in rows]


def _set_order(
    connection: sqlite3.Connection, column_id: int, card_ids: list[int]
) -> None:
    if not card_ids:
        return
    max_position = connection.execute(
        "SELECT COALESCE(MAX(position), -1) FROM cards WHERE column_id = ?",
        (column_id,),
    ).fetchone()[0]
    offset = max_position + len(card_ids) + 1
    connection.execute(
        "UPDATE cards SET position = position + ? WHERE column_id = ?",
        (offset, column_id),
    )
    connection.executemany(
        "UPDATE cards SET position = ? WHERE id = ? AND column_id = ?",
        [(position, card_id, column_id) for position, card_id in enumerate(card_ids)],
    )


def _move_card(
    connection: sqlite3.Connection,
    board_id: int,
    card_id: int,
    column_id: int,
    position: int | None,
) -> None:
    card = _require_card(connection, board_id, card_id)
    _require_column(connection, board_id, column_id)
    source_column_id = int(card["column_id"])
    source_ids = _ordered_ids(connection, source_column_id)
    source_ids.remove(card_id)

    if source_column_id == column_id:
        target_ids = source_ids
    else:
        target_ids = _ordered_ids(connection, column_id)
        max_position = connection.execute(
            "SELECT COALESCE(MAX(position), -1) FROM cards WHERE column_id = ?",
            (column_id,),
        ).fetchone()[0]
        connection.execute(
            "UPDATE cards SET column_id = ?, position = ? WHERE id = ?",
            (column_id, max_position + len(target_ids) + 1, card_id),
        )
        _set_order(connection, source_column_id, source_ids)

    insert_position = len(target_ids) if position is None else min(position, len(target_ids))
    target_ids.insert(insert_position, card_id)
    _set_order(connection, column_id, target_ids)


def apply_chat_actions(
    connection: sqlite3.Connection,
    board_id: int,
    actions: list[ChatAction],
) -> None:
    with connection:
        for action in actions:
            if isinstance(action, CreateCardAction):
                _require_column(connection, board_id, action.column_id)
                card_ids = _ordered_ids(connection, action.column_id)
                position = (
                    len(card_ids)
                    if action.position is None
                    else min(action.position, len(card_ids))
                )
                max_position = connection.execute(
                    "SELECT COALESCE(MAX(position), -1) FROM cards WHERE column_id = ?",
                    (action.column_id,),
                ).fetchone()[0]
                cursor = connection.execute(
                    """
                    INSERT INTO cards (column_id, title, details, position)
                    VALUES (?, ?, ?, ?)
                    """,
                    (
                        action.column_id,
                        action.title,
                        action.details,
                        max_position + len(card_ids) + 1,
                    ),
                )
                card_ids.insert(position, int(cursor.lastrowid))
                _set_order(connection, action.column_id, card_ids)
            elif isinstance(action, UpdateCardAction):
                _require_card(connection, board_id, action.card_id)
                updates = []
                values = []
                if action.title is not None:
                    updates.append("title = ?")
                    values.append(action.title)
                if action.details is not None:
                    updates.append("details = ?")
                    values.append(action.details)
                connection.execute(
                    f"UPDATE cards SET {', '.join(updates)} WHERE id = ?",
                    (*values, action.card_id),
                )
            elif isinstance(action, MoveCardAction):
                _move_card(
                    connection,
                    board_id,
                    action.card_id,
                    action.column_id,
                    action.position,
                )
            elif isinstance(action, DeleteCardAction):
                card = _require_card(connection, board_id, action.card_id)
                column_id = int(card["column_id"])
                connection.execute(
                    "DELETE FROM cards WHERE id = ?",
                    (action.card_id,),
                )
                _set_order(connection, column_id, _ordered_ids(connection, column_id))
