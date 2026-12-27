import sqlite3

from fastapi import APIRouter, Depends, HTTPException

from backend.app import cards
from backend.app.access import item_access, log_activity
from backend.app.auth import current_user
from backend.app.database import get_db, write_transaction
from backend.app.models import (
    CardCreate,
    CardUpdate,
    ChecklistItemCreate,
    ChecklistItemUpdate,
    CommentCreate,
    Id,
)

router = APIRouter(prefix="/api")

LOCATION_FIELDS = {"column_id", "position"}


@router.get("/tasks")
def list_tasks(
    user: sqlite3.Row = Depends(current_user),
    connection: sqlite3.Connection = Depends(get_db),
) -> list[dict]:
    """Unfinished cards assigned to the user, on every board."""
    rows = connection.execute(
        """
        SELECT cards.id, cards.title, cards.priority, cards.due_date,
            "columns".title AS column_title, boards.id AS board_id,
            boards.title AS board_title
        FROM cards
        JOIN "columns" ON "columns".id = cards.column_id
        JOIN boards ON boards.id = "columns".board_id
        WHERE cards.assignee_id = ? AND NOT "columns".is_done
        ORDER BY cards.due_date IS NULL, cards.due_date, cards.id
        """,
        (user["id"],),
    ).fetchall()
    return [
        {
            "id": str(row["id"]),
            "title": row["title"],
            "priority": row["priority"],
            "dueDate": row["due_date"],
            "column": row["column_title"],
            "boardId": str(row["board_id"]),
            "board": row["board_title"],
        }
        for row in rows
    ]


@router.post("/cards", status_code=201)
def create_card(
    payload: CardCreate,
    user: sqlite3.Row = Depends(current_user),
    connection: sqlite3.Connection = Depends(get_db),
) -> dict[str, str]:
    with write_transaction(connection):
        access = item_access(
            connection, user["id"], "Column", payload.column_id, "editor"
        )
        card_id = cards.create_card(
            connection,
            access,
            payload.column_id,
            payload.position,
            payload.model_dump(mode="json", exclude=LOCATION_FIELDS),
        )
    return {"id": str(card_id)}


@router.get("/cards/{card_id}")
def fetch_card_discussion(
    card_id: Id,
    user: sqlite3.Row = Depends(current_user),
    connection: sqlite3.Connection = Depends(get_db),
) -> dict:
    """The parts of a card that the board payload only counts."""
    item_access(connection, user["id"], "Card", card_id, "viewer")
    checklist = connection.execute(
        "SELECT id, text, done FROM checklist_items WHERE card_id = ? ORDER BY id",
        (card_id,),
    ).fetchall()
    comments = connection.execute(
        """
        SELECT comments.id, comments.body, comments.created_at, comments.author_id,
            users.display_name
        FROM comments LEFT JOIN users ON users.id = comments.author_id
        WHERE comments.card_id = ?
        ORDER BY comments.id
        """,
        (card_id,),
    ).fetchall()
    return {
        "checklist": [
            {"id": str(row["id"]), "text": row["text"], "done": bool(row["done"])}
            for row in checklist
        ],
        "comments": [
            {
                "id": str(row["id"]),
                "body": row["body"],
                "createdAt": row["created_at"],
                "authorId": str(row["author_id"]) if row["author_id"] else None,
                "author": row["display_name"],
            }
            for row in comments
        ],
    }


@router.patch("/cards/{card_id}", status_code=204)
def update_card(
    card_id: Id,
    payload: CardUpdate,
    user: sqlite3.Row = Depends(current_user),
    connection: sqlite3.Connection = Depends(get_db),
) -> None:
    fields = payload.model_dump(
        mode="json", exclude_unset=True, exclude=LOCATION_FIELDS
    )
    with write_transaction(connection):
        access = item_access(connection, user["id"], "Card", card_id, "editor")
        if fields:
            cards.update_card(connection, access, card_id, fields)
        if payload.model_fields_set & LOCATION_FIELDS:
            cards.move_card(
                connection, access, card_id, payload.column_id, payload.position
            )


@router.delete("/cards/{card_id}", status_code=204)
def delete_card(
    card_id: Id,
    user: sqlite3.Row = Depends(current_user),
    connection: sqlite3.Connection = Depends(get_db),
) -> None:
    with write_transaction(connection):
        access = item_access(connection, user["id"], "Card", card_id, "editor")
        cards.delete_card(connection, access, card_id)


@router.post("/cards/{card_id}/comments", status_code=201)
def add_comment(
    card_id: Id,
    payload: CommentCreate,
    user: sqlite3.Row = Depends(current_user),
    connection: sqlite3.Connection = Depends(get_db),
) -> dict[str, str]:
    with write_transaction(connection):
        access = item_access(connection, user["id"], "Card", card_id, "editor")
        title = connection.execute(
            "SELECT title FROM cards WHERE id = ?", (card_id,)
        ).fetchone()["title"]
        comment_id = connection.execute(
            "INSERT INTO comments (card_id, author_id, body) VALUES (?, ?, ?)",
            (card_id, user["id"], payload.body),
        ).lastrowid
        log_activity(connection, access, f'commented on "{title}"')
    return {"id": str(comment_id)}


@router.delete("/comments/{comment_id}", status_code=204)
def delete_comment(
    comment_id: Id,
    user: sqlite3.Row = Depends(current_user),
    connection: sqlite3.Connection = Depends(get_db),
) -> None:
    with write_transaction(connection):
        access = item_access(connection, user["id"], "Comment", comment_id, "editor")
        author_id = connection.execute(
            "SELECT author_id FROM comments WHERE id = ?", (comment_id,)
        ).fetchone()["author_id"]
        if author_id != user["id"] and access.role != "owner":
            raise HTTPException(
                status_code=403, detail="You can only delete your own comments."
            )
        connection.execute("DELETE FROM comments WHERE id = ?", (comment_id,))


@router.post("/cards/{card_id}/checklist", status_code=201)
def add_checklist_item(
    card_id: Id,
    payload: ChecklistItemCreate,
    user: sqlite3.Row = Depends(current_user),
    connection: sqlite3.Connection = Depends(get_db),
) -> dict[str, str]:
    with write_transaction(connection):
        item_access(connection, user["id"], "Card", card_id, "editor")
        item_id = connection.execute(
            "INSERT INTO checklist_items (card_id, text) VALUES (?, ?)",
            (card_id, payload.text),
        ).lastrowid
    return {"id": str(item_id)}


@router.patch("/checklist/{item_id}", status_code=204)
def update_checklist_item(
    item_id: Id,
    payload: ChecklistItemUpdate,
    user: sqlite3.Row = Depends(current_user),
    connection: sqlite3.Connection = Depends(get_db),
) -> None:
    with write_transaction(connection):
        item_access(connection, user["id"], "Checklist item", item_id, "editor")
        connection.execute(
            """
            UPDATE checklist_items
            SET text = COALESCE(?, text), done = COALESCE(?, done)
            WHERE id = ?
            """,
            (payload.text, payload.done, item_id),
        )


@router.delete("/checklist/{item_id}", status_code=204)
def delete_checklist_item(
    item_id: Id,
    user: sqlite3.Row = Depends(current_user),
    connection: sqlite3.Connection = Depends(get_db),
) -> None:
    with write_transaction(connection):
        item_access(connection, user["id"], "Checklist item", item_id, "editor")
        connection.execute("DELETE FROM checklist_items WHERE id = ?", (item_id,))
