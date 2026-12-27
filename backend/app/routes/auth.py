import sqlite3

from fastapi import APIRouter, Cookie, Depends, HTTPException, Response

from backend.app.auth import SESSION_COOKIE, current_user, end_sessions, start_session
from backend.app.database import get_db, write_transaction
from backend.app.models import (
    AccountDeletion,
    Login,
    PasswordChange,
    ProfileUpdate,
    Registration,
)
from backend.app.security import hash_password, hash_token, verify_password
from backend.app.users import (
    create_user,
    delete_user,
    get_user,
    set_password,
    user_payload,
)

router = APIRouter(prefix="/api/auth")


@router.post("/register", status_code=201)
def register(
    payload: Registration,
    response: Response,
    connection: sqlite3.Connection = Depends(get_db),
) -> dict:
    password_hash = hash_password(payload.password)
    with write_transaction(connection):
        user_id = create_user(
            connection, payload.username, password_hash, payload.display_name
        )
        start_session(connection, response, user_id)
    return user_payload(get_user(connection, user_id))


@router.post("/login")
def login(
    payload: Login,
    response: Response,
    connection: sqlite3.Connection = Depends(get_db),
) -> dict:
    user = connection.execute(
        "SELECT * FROM users WHERE username = ?", (payload.username.strip().lower(),)
    ).fetchone()
    if user is None or not verify_password(payload.password, user["password_hash"]):
        raise HTTPException(status_code=400, detail="Incorrect username or password.")
    with write_transaction(connection):
        start_session(connection, response, user["id"])
    return user_payload(user)


@router.post("/logout", status_code=204)
def logout(
    response: Response,
    pm_session: str = Cookie(default=""),
    connection: sqlite3.Connection = Depends(get_db),
) -> None:
    with write_transaction(connection):
        connection.execute(
            "DELETE FROM sessions WHERE token_hash = ?", (hash_token(pm_session),)
        )
    response.delete_cookie(SESSION_COOKIE)


@router.get("/me")
def me(user: sqlite3.Row = Depends(current_user)) -> dict:
    return user_payload(user)


@router.patch("/me")
def update_profile(
    payload: ProfileUpdate,
    user: sqlite3.Row = Depends(current_user),
    connection: sqlite3.Connection = Depends(get_db),
) -> dict:
    with write_transaction(connection):
        connection.execute(
            "UPDATE users SET display_name = ? WHERE id = ?",
            (payload.display_name, user["id"]),
        )
    return user_payload(get_user(connection, user["id"]))


def require_password(user: sqlite3.Row, password: str) -> None:
    if not verify_password(password, user["password_hash"]):
        raise HTTPException(status_code=400, detail="Your password is incorrect.")


@router.post("/password", status_code=204)
def change_password(
    payload: PasswordChange,
    response: Response,
    user: sqlite3.Row = Depends(current_user),
    connection: sqlite3.Connection = Depends(get_db),
) -> None:
    require_password(user, payload.current_password)
    password_hash = hash_password(payload.new_password)
    with write_transaction(connection):
        set_password(connection, user["id"], password_hash)
        # Sign out every other device.
        end_sessions(connection, user["id"])
        start_session(connection, response, user["id"])


@router.post("/delete-account", status_code=204)
def delete_account(
    payload: AccountDeletion,
    response: Response,
    user: sqlite3.Row = Depends(current_user),
    connection: sqlite3.Connection = Depends(get_db),
) -> None:
    require_password(user, payload.password)
    with write_transaction(connection):
        delete_user(connection, user["id"])
    response.delete_cookie(SESSION_COOKIE)
