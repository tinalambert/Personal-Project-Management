import sqlite3

from fastapi import HTTPException

from backend.app.access import BoardAccess, log_activity, require_on_board
from backend.app.ordering import close_gaps, next_position, place

# Card changes shared by the API and the AI. Call these functions inside
# write_transaction. `fields` holds validated columns of the cards table, plus
# label_ids.
CARD_COLUMNS = ("title", "details", "priority", "due_date", "assignee_id")


def _get_card(
    connection: sqlite3.Connection, access: BoardAccess, card_id: int
) -> sqlite3.Row:
    require_on_board(connection, access, "Card", card_id)
    return connection.execute(
        "SELECT title, column_id FROM cards WHERE id = ?", (card_id,)
    ).fetchone()


def _require_member(
    connection: sqlite3.Connection, access: BoardAccess, user_id: int
) -> None:
    row = connection.execute(
        """
        SELECT 1 FROM boards WHERE id = :board AND owner_id = :user
        UNION ALL
        SELECT 1 FROM board_members WHERE board_id = :board AND user_id = :user
        """,
        {"board": access.board_id, "user": user_id},
    ).fetchone()
    if row is None:
        raise HTTPException(status_code=404, detail="Board member not found.")


def _set_fields(
    connection: sqlite3.Connection, access: BoardAccess, card_id: int, fields: dict
) -> None:
    if fields.get("assignee_id") is not None:
        _require_member(connection, access, fields["assignee_id"])
    for column in CARD_COLUMNS:
        if column in fields:
            connection.execute(
                f"UPDATE cards SET {column} = ? WHERE id = ?", (fields[column], card_id)
            )
    if "label_ids" in fields:
        connection.execute("DELETE FROM card_labels WHERE card_id = ?", (card_id,))
        for label_id in set(fields["label_ids"]):
            require_on_board(connection, access, "Label", label_id)
            connection.execute(
                "INSERT INTO card_labels (card_id, label_id) VALUES (?, ?)",
                (card_id, label_id),
            )


def create_card(
    connection: sqlite3.Connection,
    access: BoardAccess,
    column_id: int,
    position: int | None,
    fields: dict,
) -> int:
    require_on_board(connection, access, "Column", column_id)
    card_id = connection.execute(
        "INSERT INTO cards (column_id, title, position) VALUES (?, ?, ?)",
        (column_id, fields["title"], next_position(connection, "cards", column_id)),
    ).lastrowid
    _set_fields(connection, access, card_id, fields)
    place(connection, "cards", column_id, card_id, position)
    log_activity(connection, access, f'added card "{fields["title"]}"')
    return card_id


def update_card(
    connection: sqlite3.Connection, access: BoardAccess, card_id: int, fields: dict
) -> None:
    title = _get_card(connection, access, card_id)["title"]
    _set_fields(connection, access, card_id, fields)
    log_activity(connection, access, f'updated card "{fields.get("title", title)}"')


def move_card(
    connection: sqlite3.Connection,
    access: BoardAccess,
    card_id: int,
    column_id: int | None,
    position: int | None,
) -> None:
    card = _get_card(connection, access, card_id)
    source_id = card["column_id"]
    target_id = source_id if column_id is None else column_id
    require_on_board(connection, access, "Column", target_id)
    if target_id != source_id:
        connection.execute(
            "UPDATE cards SET column_id = ?, position = ? WHERE id = ?",
            (target_id, next_position(connection, "cards", target_id), card_id),
        )
        close_gaps(connection, "cards", source_id)
        column = connection.execute(
            'SELECT title FROM "columns" WHERE id = ?', (target_id,)
        ).fetchone()
        log_activity(
            connection, access, f'moved card "{card["title"]}" to {column["title"]}'
        )
    place(connection, "cards", target_id, card_id, position)


def delete_card(
    connection: sqlite3.Connection, access: BoardAccess, card_id: int
) -> None:
    card = _get_card(connection, access, card_id)
    connection.execute("DELETE FROM cards WHERE id = ?", (card_id,))
    close_gaps(connection, "cards", card["column_id"])
    log_activity(connection, access, f'deleted card "{card["title"]}"')
