import sqlite3

from fastapi import APIRouter, Depends, Header, HTTPException, Response

from backend.app.database import get_db
from backend.app.models import CardCreate, CardUpdate, ColumnUpdate

router = APIRouter()


def get_board_id(connection: sqlite3.Connection, username: str) -> int:
    row = connection.execute(
        """
        SELECT boards.id
        FROM boards
        JOIN users ON users.id = boards.user_id
        WHERE users.username = ?
        """,
        (username,),
    ).fetchone()
    if row is None:
        raise HTTPException(status_code=404, detail="Board not found.")
    return int(row["id"])


def get_column(
    connection: sqlite3.Connection, board_id: int, column_id: int
) -> sqlite3.Row:
    row = connection.execute(
        'SELECT id FROM "columns" WHERE id = ? AND board_id = ?',
        (column_id, board_id),
    ).fetchone()
    if row is None:
        raise HTTPException(status_code=404, detail="Column not found.")
    return row


def get_card(
    connection: sqlite3.Connection, board_id: int, card_id: int
) -> sqlite3.Row:
    row = connection.execute(
        """
        SELECT cards.id, cards.column_id, cards.title, cards.details
        FROM cards
        JOIN "columns" ON "columns".id = cards.column_id
        WHERE cards.id = ? AND "columns".board_id = ?
        """,
        (card_id, board_id),
    ).fetchone()
    if row is None:
        raise HTTPException(status_code=404, detail="Card not found.")
    return row


def get_ordered_card_ids(connection: sqlite3.Connection, column_id: int) -> list[int]:
    return [
        int(row["id"])
        for row in connection.execute(
            "SELECT id FROM cards WHERE column_id = ? ORDER BY position, id",
            (column_id,),
        ).fetchall()
    ]


def set_card_order(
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


@router.get("/api/board")
def fetch_board(
    username: str = Header(alias="X-User"),
    connection: sqlite3.Connection = Depends(get_db),
) -> dict:
    board_id = get_board_id(connection, username)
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


@router.patch("/api/columns/{column_id}")
def update_column(
    column_id: int,
    payload: ColumnUpdate,
    username: str = Header(alias="X-User"),
    connection: sqlite3.Connection = Depends(get_db),
) -> dict[str, str]:
    board_id = get_board_id(connection, username)
    get_column(connection, board_id, column_id)
    with connection:
        connection.execute(
            'UPDATE "columns" SET title = ? WHERE id = ?',
            (payload.title, column_id),
        )
    return {"status": "ok"}


@router.post("/api/cards", status_code=201)
def create_card(
    payload: CardCreate,
    username: str = Header(alias="X-User"),
    connection: sqlite3.Connection = Depends(get_db),
) -> dict[str, str]:
    board_id = get_board_id(connection, username)
    get_column(connection, board_id, payload.column_id)

    with connection:
        card_ids = get_ordered_card_ids(connection, payload.column_id)
        position = (
            len(card_ids)
            if payload.position is None
            else min(payload.position, len(card_ids))
        )
        max_position = connection.execute(
            "SELECT COALESCE(MAX(position), -1) FROM cards WHERE column_id = ?",
            (payload.column_id,),
        ).fetchone()[0]
        temporary_position = max_position + len(card_ids) + 1
        cursor = connection.execute(
            """
            INSERT INTO cards (column_id, title, details, position)
            VALUES (?, ?, ?, ?)
            """,
            (payload.column_id, payload.title, payload.details, temporary_position),
        )
        card_id = int(cursor.lastrowid)
        card_ids.insert(position, card_id)
        set_card_order(connection, payload.column_id, card_ids)

    return {"id": str(card_id)}


@router.patch("/api/cards/{card_id}")
def update_card(
    card_id: int,
    payload: CardUpdate,
    username: str = Header(alias="X-User"),
    connection: sqlite3.Connection = Depends(get_db),
) -> dict[str, str]:
    board_id = get_board_id(connection, username)
    card = get_card(connection, board_id, card_id)
    current_column_id = int(card["column_id"])
    target_column_id = (
        payload.column_id if payload.column_id is not None else current_column_id
    )
    get_column(connection, board_id, target_column_id)

    with connection:
        if payload.title is not None:
            connection.execute(
                "UPDATE cards SET title = ? WHERE id = ?",
                (payload.title, card_id),
            )
        if payload.details is not None:
            connection.execute(
                "UPDATE cards SET details = ? WHERE id = ?",
                (payload.details, card_id),
            )

        if payload.position is not None or target_column_id != current_column_id:
            source_ids = get_ordered_card_ids(connection, current_column_id)
            source_ids.remove(card_id)

            if target_column_id == current_column_id:
                target_ids = source_ids
            else:
                target_ids = get_ordered_card_ids(connection, target_column_id)
                max_position = connection.execute(
                    "SELECT COALESCE(MAX(position), -1) FROM cards WHERE column_id = ?",
                    (target_column_id,),
                ).fetchone()[0]
                temporary_position = max_position + len(target_ids) + 1
                connection.execute(
                    "UPDATE cards SET column_id = ?, position = ? WHERE id = ?",
                    (target_column_id, temporary_position, card_id),
                )
                set_card_order(connection, current_column_id, source_ids)

            position = (
                len(target_ids)
                if payload.position is None
                else min(payload.position, len(target_ids))
            )
            target_ids.insert(position, card_id)
            set_card_order(connection, target_column_id, target_ids)

    return {"status": "ok"}


@router.delete("/api/cards/{card_id}", status_code=204)
def delete_card(
    card_id: int,
    username: str = Header(alias="X-User"),
    connection: sqlite3.Connection = Depends(get_db),
) -> Response:
    board_id = get_board_id(connection, username)
    card = get_card(connection, board_id, card_id)
    column_id = int(card["column_id"])

    with connection:
        connection.execute("DELETE FROM cards WHERE id = ?", (card_id,))
        set_card_order(
            connection,
            column_id,
            get_ordered_card_ids(connection, column_id),
        )
    return Response(status_code=204)
