import sqlite3

from fastapi import APIRouter, Depends, HTTPException

from backend.app import boards
from backend.app.access import board_access, item_access, log_activity
from backend.app.auth import current_user
from backend.app.database import get_db, write_transaction
from backend.app.models import (
    BoardCreate,
    BoardUpdate,
    ColumnCreate,
    ColumnUpdate,
    Id,
    LabelCreate,
    MemberAdd,
    MemberUpdate,
)
from backend.app.ordering import close_gaps, next_position, place
from backend.app.users import get_user

router = APIRouter(prefix="/api")


@router.get("/boards")
def list_boards(
    user: sqlite3.Row = Depends(current_user),
    connection: sqlite3.Connection = Depends(get_db),
) -> list[dict]:
    return boards.fetch_boards(connection, user["id"])


@router.post("/boards", status_code=201)
def create_board(
    payload: BoardCreate,
    user: sqlite3.Row = Depends(current_user),
    connection: sqlite3.Connection = Depends(get_db),
) -> dict[str, str]:
    with write_transaction(connection):
        board_id = boards.create_board(
            connection, user["id"], payload.title, payload.description
        )
    return {"id": str(board_id)}


@router.get("/boards/{board_id}")
def fetch_board(
    board_id: Id,
    user: sqlite3.Row = Depends(current_user),
    connection: sqlite3.Connection = Depends(get_db),
) -> dict:
    access = board_access(connection, user["id"], board_id, "viewer")
    return boards.fetch_board_payload(connection, board_id, access.role)


@router.patch("/boards/{board_id}", status_code=204)
def update_board(
    board_id: Id,
    payload: BoardUpdate,
    user: sqlite3.Row = Depends(current_user),
    connection: sqlite3.Connection = Depends(get_db),
) -> None:
    with write_transaction(connection):
        access = board_access(connection, user["id"], board_id, "owner")
        connection.execute(
            """
            UPDATE boards
            SET title = COALESCE(?, title), description = COALESCE(?, description)
            WHERE id = ?
            """,
            (payload.title, payload.description, board_id),
        )
        log_activity(connection, access, "updated the board details")


@router.delete("/boards/{board_id}", status_code=204)
def delete_board(
    board_id: Id,
    user: sqlite3.Row = Depends(current_user),
    connection: sqlite3.Connection = Depends(get_db),
) -> None:
    with write_transaction(connection):
        board_access(connection, user["id"], board_id, "owner")
        connection.execute("DELETE FROM boards WHERE id = ?", (board_id,))


@router.get("/boards/{board_id}/activity")
def list_activity(
    board_id: Id,
    user: sqlite3.Row = Depends(current_user),
    connection: sqlite3.Connection = Depends(get_db),
) -> list[dict]:
    board_access(connection, user["id"], board_id, "viewer")
    rows = connection.execute(
        """
        SELECT activity.id, activity.text, activity.created_at, users.display_name
        FROM activity LEFT JOIN users ON users.id = activity.user_id
        WHERE activity.board_id = ?
        ORDER BY activity.id DESC
        LIMIT 50
        """,
        (board_id,),
    ).fetchall()
    return [
        {
            "id": str(row["id"]),
            "user": row["display_name"],
            "text": row["text"],
            "createdAt": row["created_at"],
        }
        for row in rows
    ]


@router.post("/boards/{board_id}/members", status_code=204)
def add_member(
    board_id: Id,
    payload: MemberAdd,
    user: sqlite3.Row = Depends(current_user),
    connection: sqlite3.Connection = Depends(get_db),
) -> None:
    with write_transaction(connection):
        access = board_access(connection, user["id"], board_id, "owner")
        member = connection.execute(
            "SELECT id, display_name FROM users WHERE username = ?",
            (payload.username.strip().lower(),),
        ).fetchone()
        if member is None:
            raise HTTPException(status_code=404, detail="User not found.")
        already_member = connection.execute(
            "SELECT 1 FROM board_members WHERE board_id = ? AND user_id = ?",
            (board_id, member["id"]),
        ).fetchone()
        if already_member or member["id"] == access.user_id:
            raise HTTPException(
                status_code=409, detail="That user is already on this board."
            )
        connection.execute(
            "INSERT INTO board_members (board_id, user_id, role) VALUES (?, ?, ?)",
            (board_id, member["id"], payload.role),
        )
        log_activity(
            connection, access, f"added {member['display_name']} as {payload.role}"
        )


@router.patch("/boards/{board_id}/members/{member_id}", status_code=204)
def update_member(
    board_id: Id,
    member_id: Id,
    payload: MemberUpdate,
    user: sqlite3.Row = Depends(current_user),
    connection: sqlite3.Connection = Depends(get_db),
) -> None:
    with write_transaction(connection):
        access = board_access(connection, user["id"], board_id, "owner")
        updated = connection.execute(
            "UPDATE board_members SET role = ? WHERE board_id = ? AND user_id = ?",
            (payload.role, board_id, member_id),
        ).rowcount
        if not updated:
            raise HTTPException(status_code=404, detail="Board member not found.")
        name = get_user(connection, member_id)["display_name"]
        role = "an editor" if payload.role == "editor" else "a viewer"
        log_activity(connection, access, f"made {name} {role}")


@router.delete("/boards/{board_id}/members/{member_id}", status_code=204)
def remove_member(
    board_id: Id,
    member_id: Id,
    user: sqlite3.Row = Depends(current_user),
    connection: sqlite3.Connection = Depends(get_db),
) -> None:
    with write_transaction(connection):
        # Members may remove themselves.
        leaving = member_id == user["id"]
        access = board_access(
            connection, user["id"], board_id, "viewer" if leaving else "owner"
        )
        removed = connection.execute(
            "DELETE FROM board_members WHERE board_id = ? AND user_id = ?",
            (board_id, member_id),
        ).rowcount
        if not removed:
            raise HTTPException(status_code=404, detail="Board member not found.")
        connection.execute(
            """
            UPDATE cards SET assignee_id = NULL
            WHERE assignee_id = ?
            AND column_id IN (SELECT id FROM "columns" WHERE board_id = ?)
            """,
            (member_id, board_id),
        )
        name = get_user(connection, member_id)["display_name"]
        log_activity(
            connection, access, "left the board" if leaving else f"removed {name}"
        )


@router.post("/boards/{board_id}/labels", status_code=201)
def create_label(
    board_id: Id,
    payload: LabelCreate,
    user: sqlite3.Row = Depends(current_user),
    connection: sqlite3.Connection = Depends(get_db),
) -> dict[str, str]:
    with write_transaction(connection):
        board_access(connection, user["id"], board_id, "editor")
        if connection.execute(
            "SELECT 1 FROM labels WHERE board_id = ? AND name = ?",
            (board_id, payload.name),
        ).fetchone():
            raise HTTPException(status_code=409, detail="That label already exists.")
        label_id = connection.execute(
            "INSERT INTO labels (board_id, name, color) VALUES (?, ?, ?)",
            (board_id, payload.name, payload.color),
        ).lastrowid
    return {"id": str(label_id)}


@router.delete("/labels/{label_id}", status_code=204)
def delete_label(
    label_id: Id,
    user: sqlite3.Row = Depends(current_user),
    connection: sqlite3.Connection = Depends(get_db),
) -> None:
    with write_transaction(connection):
        item_access(connection, user["id"], "Label", label_id, "editor")
        connection.execute("DELETE FROM labels WHERE id = ?", (label_id,))


@router.post("/boards/{board_id}/columns", status_code=201)
def create_column(
    board_id: Id,
    payload: ColumnCreate,
    user: sqlite3.Row = Depends(current_user),
    connection: sqlite3.Connection = Depends(get_db),
) -> dict[str, str]:
    with write_transaction(connection):
        access = board_access(connection, user["id"], board_id, "editor")
        column_id = connection.execute(
            'INSERT INTO "columns" (board_id, title, position) VALUES (?, ?, ?)',
            (board_id, payload.title, next_position(connection, "columns", board_id)),
        ).lastrowid
        log_activity(connection, access, f'added column "{payload.title}"')
    return {"id": str(column_id)}


@router.patch("/columns/{column_id}", status_code=204)
def update_column(
    column_id: Id,
    payload: ColumnUpdate,
    user: sqlite3.Row = Depends(current_user),
    connection: sqlite3.Connection = Depends(get_db),
) -> None:
    with write_transaction(connection):
        access = item_access(connection, user["id"], "Column", column_id, "editor")
        connection.execute(
            """
            UPDATE "columns"
            SET title = COALESCE(?, title), is_done = COALESCE(?, is_done)
            WHERE id = ?
            """,
            (payload.title, payload.is_done, column_id),
        )
        if payload.position is not None:
            place(
                connection, "columns", access.board_id, column_id, payload.position
            )
        if payload.title is not None:
            log_activity(connection, access, f'renamed a column to "{payload.title}"')


@router.delete("/columns/{column_id}", status_code=204)
def delete_column(
    column_id: Id,
    user: sqlite3.Row = Depends(current_user),
    connection: sqlite3.Connection = Depends(get_db),
) -> None:
    with write_transaction(connection):
        access = item_access(connection, user["id"], "Column", column_id, "editor")
        title = connection.execute(
            'SELECT title FROM "columns" WHERE id = ?', (column_id,)
        ).fetchone()["title"]
        connection.execute('DELETE FROM "columns" WHERE id = ?', (column_id,))
        close_gaps(connection, "columns", access.board_id)
        log_activity(connection, access, f'deleted column "{title}"')
