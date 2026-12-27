import pytest
from fastapi.testclient import TestClient

from backend.app import security
from backend.app.main import app


@pytest.fixture(autouse=True)
def fast_password_hashing(monkeypatch):
    monkeypatch.setattr(security, "SCRYPT_COST", 2)


@pytest.fixture
def anonymous(tmp_path, monkeypatch):
    monkeypatch.setenv("PM_DATABASE_PATH", str(tmp_path / "test.sqlite3"))
    with TestClient(app) as test_client:
        yield test_client


@pytest.fixture
def client(anonymous):
    """Signed in as the demo user, who owns board 1 and is an administrator."""
    response = anonymous.post(
        "/api/auth/login", json={"username": "user", "password": "password"}
    )
    assert response.status_code == 200
    return anonymous


@pytest.fixture
def sign_up(anonymous):
    """Registers a user and returns a client signed in as them."""

    def register(username: str) -> TestClient:
        user_client = TestClient(app)
        response = user_client.post(
            "/api/auth/register",
            json={"username": username, "password": "long enough"},
        )
        assert response.status_code == 201
        user_client.user_id = response.json()["id"]
        return user_client

    return register


@pytest.fixture
def share(client, sign_up):
    """Registers a user and adds them to board 1."""

    def add(username: str, role: str) -> TestClient:
        user_client = sign_up(username)
        response = client.post(
            "/api/boards/1/members", json={"username": username, "role": role}
        )
        assert response.status_code == 204
        return user_client

    return add
