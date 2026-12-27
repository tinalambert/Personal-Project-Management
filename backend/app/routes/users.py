import sqlite3

from fastapi import APIRouter, Depends

from backend.app.auth import current_admin, end_sessions
from backend.app.database import get_db, write_transaction
from backend.app.models import Id, UserCreate, UserUpdate
from backend.app.security import hash_password
from backend.app.users import (
    create_user,
    delete_user,
    get_user,
    require_other_admin,
    set_password,
    user_payload,
)

router = APIRouter(prefix="/api/users", dependencies=[Depends(current_admin)])


@router.get("")
def list_users(connection: sqlite3.Connection = Depends(get_db)) -> list[dict]:
    rows = connection.execute("SELECT * FROM users ORDER BY username").fetchall()
    return [user_payload(row) for row in rows]


@router.post("", status_code=201)
def add_user(
    payload: UserCreate, connection: sqlite3.Connection = Depends(get_db)
) -> dict:
    password_hash = hash_password(payload.password)
    with write_transaction(connection):
        user_id = create_user(
            connection,
            payload.username,
            password_hash,
            payload.display_name,
            payload.is_admin,
        )
    return user_payload(get_user(connection, user_id))


@router.patch("/{user_id}")
def update_user(
    user_id: Id, payload: UserUpdate, connection: sqlite3.Connection = Depends(get_db)
) -> dict:
    password_hash = hash_password(payload.password) if payload.password else None
    with write_transaction(connection):
        get_user(connection, user_id)
        if payload.is_admin is not None:
            if not payload.is_admin:
                require_other_admin(connection, user_id)
            connection.execute(
                "UPDATE users SET is_admin = ? WHERE id = ?",
                (payload.is_admin, user_id),
            )
        if password_hash is not None:
            set_password(connection, user_id, password_hash)
            end_sessions(connection, user_id)
    return user_payload(get_user(connection, user_id))


@router.delete("/{user_id}", status_code=204)
def remove_user(
    user_id: Id, connection: sqlite3.Connection = Depends(get_db)
) -> None:
    with write_transaction(connection):
        get_user(connection, user_id)
        delete_user(connection, user_id)
