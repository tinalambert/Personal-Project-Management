import sqlite3

from fastapi import HTTPException

from backend.app.boards import create_board


def user_payload(user: sqlite3.Row) -> dict:
    return {
        "id": str(user["id"]),
        "username": user["username"],
        "displayName": user["display_name"],
        "isAdmin": bool(user["is_admin"]),
        "createdAt": user["created_at"],
    }


def get_user(connection: sqlite3.Connection, user_id: int) -> sqlite3.Row:
    user = connection.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
    if user is None:
        raise HTTPException(status_code=404, detail="User not found.")
    return user


# The functions below change users. Call them inside write_transaction, but hash
# passwords before it: hashing is slow, and would block every other change.


def create_user(
    connection: sqlite3.Connection,
    username: str,
    password_hash: str,
    display_name: str | None,
    is_admin: bool = False,
) -> int:
    """Creates a user with an empty starter board."""
    if connection.execute(
        "SELECT 1 FROM users WHERE username = ?", (username,)
    ).fetchone():
        raise HTTPException(status_code=409, detail="That username is taken.")
    user_id = connection.execute(
        """
        INSERT INTO users (username, display_name, password_hash, is_admin)
        VALUES (?, ?, ?, ?)
        """,
        (username, display_name or username, password_hash, is_admin),
    ).lastrowid
    create_board(connection, user_id, "My Board")
    return user_id


def set_password(
    connection: sqlite3.Connection, user_id: int, password_hash: str
) -> None:
    connection.execute(
        "UPDATE users SET password_hash = ? WHERE id = ?",
        (password_hash, user_id),
    )


def require_other_admin(connection: sqlite3.Connection, user_id: int) -> None:
    if not connection.execute(
        "SELECT 1 FROM users WHERE is_admin AND id != ?", (user_id,)
    ).fetchone():
        raise HTTPException(
            status_code=409, detail="There must be at least one administrator."
        )


def delete_user(connection: sqlite3.Connection, user_id: int) -> None:
    """Deletes a user and every board they own."""
    require_other_admin(connection, user_id)
    connection.execute("DELETE FROM users WHERE id = ?", (user_id,))
