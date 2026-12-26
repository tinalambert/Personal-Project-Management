import sqlite3

from fastapi import APIRouter, Depends, Header, HTTPException, Response

from backend.app import cards
from backend.app.database import fetch_board_payload, get_db, write_transaction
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


@router.get("/api/board")
def fetch_board(
    username: str = Header(alias="X-User"),
    connection: sqlite3.Connection = Depends(get_db),
) -> dict:
    board_id = get_board_id(connection, username)
    return fetch_board_payload(connection, board_id)


@router.patch("/api/columns/{column_id}")
def update_column(
    column_id: int,
    payload: ColumnUpdate,
    username: str = Header(alias="X-User"),
    connection: sqlite3.Connection = Depends(get_db),
) -> dict[str, str]:
    board_id = get_board_id(connection, username)
    with write_transaction(connection):
        cards.require_column(connection, board_id, column_id)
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
    with write_transaction(connection):
        card_id = cards.create_card(
            connection,
            board_id,
            payload.column_id,
            payload.title,
            payload.details,
            payload.position,
        )
    return {"id": str(card_id)}


@router.patch("/api/cards/{card_id}")
def update_card(
    card_id: int,
    payload: CardUpdate,
    username: str = Header(alias="X-User"),
    connection: sqlite3.Connection = Depends(get_db),
) -> dict[str, str]:
    board_id = get_board_id(connection, username)
    with write_transaction(connection):
        cards.update_card(
            connection, board_id, card_id, payload.title, payload.details
        )
        if payload.column_id is not None or payload.position is not None:
            cards.move_card(
                connection, board_id, card_id, payload.column_id, payload.position
            )
    return {"status": "ok"}


@router.delete("/api/cards/{card_id}", status_code=204)
def delete_card(
    card_id: int,
    username: str = Header(alias="X-User"),
    connection: sqlite3.Connection = Depends(get_db),
) -> Response:
    board_id = get_board_id(connection, username)
    with write_transaction(connection):
        cards.delete_card(connection, board_id, card_id)
    return Response(status_code=204)
