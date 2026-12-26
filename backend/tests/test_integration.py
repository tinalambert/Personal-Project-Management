import os

import httpx
import pytest


BASE_URL = os.getenv("PM_BASE_URL")


pytestmark = pytest.mark.skipif(
    not BASE_URL,
    reason="PM_BASE_URL is required for live container integration tests",
)


def test_container_endpoints():
    assert BASE_URL is not None

    with httpx.Client(base_url=BASE_URL, timeout=10) as client:
        health = client.get("/health")
        example = client.get("/api/example")
        root = client.get("/")
        board = client.get("/api/board", headers={"X-User": "user"})

    assert health.status_code == 200
    assert health.json() == {"status": "ok"}
    assert example.status_code == 200
    assert example.json() == {"message": "Project Management API"}
    assert root.status_code == 200
    assert "text/html" in root.headers["content-type"]
    assert "Welcome back" in root.text
    assert board.status_code == 200
    assert len(board.json()["columns"]) == 5
