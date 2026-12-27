import time

import pytest
from fastapi.testclient import TestClient

from backend.app.database import connect_db
from backend.app.main import app
from backend.app.security import hash_password, verify_password


def login(client, username, password):
    return client.post(
        "/api/auth/login", json={"username": username, "password": password}
    )


def test_password_hashes_are_salted_and_verified():
    first, second = hash_password("secret"), hash_password("secret")

    assert first != second
    assert "secret" not in first
    assert verify_password("secret", first)
    assert not verify_password("Secret", first)
    assert not verify_password("", "")


@pytest.mark.parametrize(
    ("method", "path"),
    [
        ("GET", "/api/auth/me"),
        ("GET", "/api/users"),
        ("GET", "/api/boards"),
        ("GET", "/api/boards/1"),
        ("DELETE", "/api/boards/1"),
        ("DELETE", "/api/columns/1"),
        ("GET", "/api/cards/1"),
        ("DELETE", "/api/cards/1"),
        ("GET", "/api/tasks"),
    ],
)
def test_endpoints_require_a_session(anonymous, method, path):
    # The header that identified users in the MVP no longer does anything.
    response = anonymous.request(method, path, headers={"X-User": "user"})
    assert response.status_code == 401


def test_every_api_route_requires_a_session(anonymous):
    public = {"/api/auth/login", "/api/auth/register", "/api/auth/logout"}
    checked = 0
    for path, operations in app.openapi()["paths"].items():
        if not path.startswith("/api/") or path in public:
            continue
        for method in operations:
            url = path
            for name in ("board_id", "member_id", "user_id", "column_id", "card_id",
                         "label_id", "comment_id", "item_id"):
                url = url.replace(f"{{{name}}}", "1")
            assert anonymous.request(method, url, json={}).status_code == 401, url
            checked += 1
    assert checked > 25


def test_login_and_logout(anonymous):
    assert login(anonymous, "user", "wrong").status_code == 400
    assert login(anonymous, "nobody", "password").status_code == 400

    response = login(anonymous, " User ", "password")
    assert response.status_code == 200
    assert response.json()["username"] == "user"
    assert response.json()["isAdmin"] is True
    assert "password" not in response.text
    cookie = response.headers["set-cookie"].lower()
    assert "httponly" in cookie
    assert "samesite=strict" in cookie

    token = anonymous.cookies["pm_session"]
    assert anonymous.post("/api/auth/logout").status_code == 204
    # The session itself is gone, not only the cookie.
    response = anonymous.get("/api/auth/me", headers={"Cookie": f"pm_session={token}"})
    assert response.status_code == 401


def test_session_token_is_not_stored(client):
    connection = connect_db()
    stored = connection.execute("SELECT token_hash FROM sessions").fetchone()[0]
    connection.close()
    assert stored != client.cookies["pm_session"]


def test_expired_session_is_rejected_and_removed_at_next_login(client):
    connection = connect_db()
    with connection:
        connection.execute("UPDATE sessions SET expires_at = ?", (int(time.time()),))
    assert client.get("/api/auth/me").status_code == 401

    login(client, "user", "password")
    assert connection.execute("SELECT COUNT(*) FROM sessions").fetchone()[0] == 1
    connection.close()


def test_registration_signs_in_with_a_starter_board(sign_up):
    alice = sign_up("Alice")

    me = alice.get("/api/auth/me").json()
    assert me["username"] == "alice"
    assert me["isAdmin"] is False
    boards = alice.get("/api/boards").json()
    assert [board["title"] for board in boards] == ["My Board"]
    assert boards[0]["cardCount"] == 0


@pytest.mark.parametrize(
    ("username", "password", "status"),
    [
        ("USER", "long enough", 409),
        ("ab", "long enough", 422),
        ("has space", "long enough", 422),
        ("valid", "short", 422),
    ],
)
def test_registration_rejects_bad_details(anonymous, username, password, status):
    response = anonymous.post(
        "/api/auth/register", json={"username": username, "password": password}
    )
    assert response.status_code == status


def test_registration_cannot_grant_admin(anonymous):
    response = anonymous.post(
        "/api/auth/register",
        json={"username": "mallory", "password": "long enough", "is_admin": True},
    )
    assert response.status_code == 422


def test_update_profile(client):
    response = client.patch("/api/auth/me", json={"display_name": " Sam "})
    assert response.json()["displayName"] == "Sam"
    assert client.get("/api/auth/me").json()["displayName"] == "Sam"


def test_change_password_signs_out_other_sessions(client):
    other = TestClient(app)
    login(other, "user", "password")

    def change(current):
        return client.post(
            "/api/auth/password",
            json={"current_password": current, "new_password": "new password"},
        )

    assert change("wrong").status_code == 400
    assert change("password").status_code == 204
    assert client.get("/api/auth/me").status_code == 200
    assert other.get("/api/auth/me").status_code == 401
    assert login(other, "user", "password").status_code == 400
    assert login(other, "user", "new password").status_code == 200


def test_delete_account(client, sign_up):
    alice = sign_up("alice")
    board_id = alice.get("/api/boards").json()[0]["id"]
    alice.post(
        f"/api/boards/{board_id}/members", json={"username": "user", "role": "editor"}
    )

    wrong = alice.post("/api/auth/delete-account", json={"password": "wrong"})
    assert wrong.status_code == 400
    deleted = alice.post("/api/auth/delete-account", json={"password": "long enough"})
    assert deleted.status_code == 204
    assert alice.get("/api/auth/me").status_code == 401
    assert client.get(f"/api/boards/{board_id}").status_code == 404


def test_last_admin_cannot_delete_their_account(client):
    response = client.post("/api/auth/delete-account", json={"password": "password"})
    assert response.status_code == 409


def test_only_admins_manage_users(sign_up):
    alice = sign_up("alice")
    assert alice.get("/api/users").status_code == 403
    assert alice.delete("/api/users/1").status_code == 403


def test_admin_manages_users(client):
    created = client.post(
        "/api/users",
        json={
            "username": "bob",
            "password": "bobs password",
            "display_name": "Bob",
            "is_admin": False,
        },
    )
    assert created.status_code == 201
    url = f"/api/users/{created.json()['id']}"
    assert [user["username"] for user in client.get("/api/users").json()] == [
        "bob",
        "user",
    ]

    bob = TestClient(app)
    assert login(bob, "bob", "bobs password").status_code == 200
    assert client.patch(url, json={"password": "reset password"}).status_code == 200
    assert bob.get("/api/auth/me").status_code == 401
    assert login(bob, "bob", "reset password").status_code == 200

    assert client.patch(url, json={"is_admin": True}).json()["isAdmin"] is True
    assert bob.get("/api/users").status_code == 200

    assert client.patch(url, json={}).status_code == 422
    assert client.patch(url, json={"password": None}).status_code == 422
    assert client.delete(url).status_code == 204
    assert bob.get("/api/auth/me").status_code == 401
    assert client.delete(url).status_code == 404


def test_last_admin_is_kept(client):
    assert client.patch("/api/users/1", json={"is_admin": False}).status_code == 409
    assert client.delete("/api/users/1").status_code == 409
    assert client.get("/api/users").status_code == 200


def test_password_hashing_does_not_hold_the_write_lock(client, monkeypatch):
    def hash_while_writing(password):
        # Fails with "database is locked" if the request already holds the lock.
        connection = connect_db()
        connection.execute("PRAGMA busy_timeout = 0")
        connection.execute("BEGIN IMMEDIATE")
        connection.close()
        return hash_password(password)

    for routes in ("auth", "users"):
        monkeypatch.setattr(
            f"backend.app.routes.{routes}.hash_password", hash_while_writing
        )
    body = {"username": "alice", "password": "long enough"}
    assert client.post("/api/users", json=body).status_code == 201
    assert client.patch("/api/users/1", json={"password": "new password"}).status_code == 200
    login(client, "user", "new password")
    change = {"current_password": "new password", "new_password": "password"}
    assert client.post("/api/auth/password", json=change).status_code == 204
