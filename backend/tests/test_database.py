import sqlite3

import pytest
from fastapi.testclient import TestClient

from backend.app import database
from backend.app.main import app
from backend.app.migrations import MIGRATIONS


@pytest.fixture
def path(tmp_path, monkeypatch):
    path = tmp_path / "kanban.sqlite3"
    monkeypatch.setenv("PM_DATABASE_PATH", str(path))
    return path


@pytest.fixture
def mvp_database(path):
    connection = sqlite3.connect(path)
    MIGRATIONS[0](connection)
    connection.executescript(
        """
        PRAGMA user_version = 1;
        INSERT INTO users VALUES (1, 'user'), (2, 'other');
        INSERT INTO boards VALUES (1, 1, 'Real work'), (2, 2, 'Other work');
        INSERT INTO "columns" VALUES (1, 1, 'Ready', 0), (2, 1, 'Done', 1), (3, 2, 'A', 0);
        INSERT INTO cards VALUES
            (7, 1, 'Second', 'b', 1), (8, 1, 'First', 'a', 0), (9, 2, 'Old', '', 0);
        """
    )
    connection.close()
    return path


def test_mvp_database_is_upgraded_without_losing_data(mvp_database):
    # Twice, because starting again must not migrate or seed again.
    for _ in range(2):
        with TestClient(app) as client:
            login = client.post(
                "/api/auth/login", json={"username": "user", "password": "password"}
            )
            assert login.json()["isAdmin"] is True
            boards = client.get("/api/boards").json()
            assert [board["title"] for board in boards] == ["Real work"]
            board = client.get("/api/boards/1").json()

        assert [column["title"] for column in board["columns"]] == ["Ready", "Done"]
        assert [column["isDone"] for column in board["columns"]] == [False, True]
        assert board["columns"][0]["cardIds"] == ["8", "7"]
        assert board["cards"]["8"]["details"] == "a"
        assert board["cards"]["8"]["priority"] == "none"

    # The rebuilt tables still cascade, and other users cannot sign in without a password.
    connection = database.connect_db()
    with connection:
        connection.execute("DELETE FROM users WHERE id = 1")
    assert connection.execute("SELECT COUNT(*) FROM cards").fetchone()[0] == 0
    assert connection.execute("SELECT COUNT(*) FROM boards").fetchone()[0] == 1
    connection.close()
    with TestClient(app) as client:
        login = client.post("/api/auth/login", json={"username": "other", "password": ""})
        assert login.status_code == 400


def test_upgrade_keeps_a_backup(mvp_database):
    database.init_db()

    backup = sqlite3.connect(mvp_database.with_name("kanban.sqlite3.v1.bak"))
    assert backup.execute("PRAGMA user_version").fetchone()[0] == 1
    assert backup.execute("SELECT COUNT(*) FROM cards").fetchone()[0] == 3
    backup.close()


def test_failed_upgrade_changes_nothing(mvp_database, monkeypatch):
    def fail(connection):
        raise RuntimeError("broken step")

    monkeypatch.setattr(database, "MIGRATIONS", [*MIGRATIONS, fail])
    with pytest.raises(RuntimeError, match="broken step"):
        database.init_db()

    connection = database.connect_db()
    assert connection.execute("PRAGMA user_version").fetchone()[0] == 1
    assert connection.execute("SELECT user_id FROM boards").fetchall()
    connection.close()


def test_new_database_has_no_backup(path):
    database.init_db()
    assert [item.name for item in path.parent.iterdir()] == ["kanban.sqlite3"]


def test_newer_database_is_refused(path):
    connection = sqlite3.connect(path)
    connection.execute("PRAGMA user_version = 999")
    connection.close()
    with pytest.raises(RuntimeError, match="newer than supported"):
        database.init_db()


def test_demo_account_is_not_recreated(path):
    with TestClient(app) as client:
        client.post("/api/auth/login", json={"username": "user", "password": "password"})
        created = client.post(
            "/api/users",
            json={"username": "boss", "password": "long enough", "is_admin": True},
        )
        assert created.status_code == 201
        assert client.delete("/api/users/1").status_code == 204

    with TestClient(app) as client:
        login = client.post(
            "/api/auth/login", json={"username": "user", "password": "password"}
        )
        assert login.status_code == 400
