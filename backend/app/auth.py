import secrets
import sqlite3
import time
from typing import Annotated

from fastapi import Cookie, Depends, HTTPException, Response

from backend.app.database import Database
from backend.app.security import hash_token

SESSION_COOKIE = "pm_session"
SESSION_SECONDS = 30 * 24 * 60 * 60


def start_session(
    connection: sqlite3.Connection, response: Response, user_id: int
) -> None:
    token = secrets.token_urlsafe(32)
    now = int(time.time())
    connection.execute("DELETE FROM sessions WHERE expires_at <= ?", (now,))
    # Only a hash is stored, so a copy of the database cannot be used to sign in.
    connection.execute(
        "INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)",
        (hash_token(token), user_id, now + SESSION_SECONDS),
    )
    # Add secure=True before serving this over anything but local HTTP.
    response.set_cookie(
        SESSION_COOKIE,
        token,
        max_age=SESSION_SECONDS,
        httponly=True,
        samesite="strict",
    )


def end_sessions(connection: sqlite3.Connection, user_id: int) -> None:
    connection.execute("DELETE FROM sessions WHERE user_id = ?", (user_id,))


def current_user(
    connection: Database,
    pm_session: Annotated[str, Cookie()] = "",
) -> sqlite3.Row:
    user = connection.execute(
        """
        SELECT users.* FROM sessions
        JOIN users ON users.id = sessions.user_id
        WHERE sessions.token_hash = ? AND sessions.expires_at > ?
        """,
        (hash_token(pm_session), int(time.time())),
    ).fetchone()
    if user is None:
        raise HTTPException(status_code=401, detail="Please sign in.")
    return user


CurrentUser = Annotated[sqlite3.Row, Depends(current_user)]


def current_admin(user: CurrentUser) -> sqlite3.Row:
    if not user["is_admin"]:
        raise HTTPException(status_code=403, detail="Administrators only.")
    return user
