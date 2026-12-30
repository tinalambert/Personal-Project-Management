import os
import uuid

import httpx
import pytest

BASE_URL = os.getenv("PM_BASE_URL")

pytestmark = pytest.mark.skipif(
    not BASE_URL,
    reason="PM_BASE_URL is required for live container integration tests",
)


def test_container_serves_the_app():
    with httpx.Client(base_url=BASE_URL, timeout=10) as client:
        health = client.get("/health")
        root = client.get("/")

    assert health.json() == {"status": "ok"}
    assert root.status_code == 200
    assert "text/html" in root.headers["content-type"]
    assert "Kanban Studio" in root.text


def test_two_users_share_a_board():
    """Uses temporary accounts, which are deleted at the end."""
    suffix = uuid.uuid4().hex[:8]
    password = "integration password"
    with (
        httpx.Client(base_url=BASE_URL, timeout=10) as owner,
        httpx.Client(base_url=BASE_URL, timeout=10) as guest,
    ):
        for client, name in ((owner, "owner"), (guest, "guest")):
            client.post(
                "/api/auth/register",
                json={"username": f"{name}-{suffix}", "password": password},
            ).raise_for_status()
        try:
            created = owner.post("/api/boards", json={"title": "Shared"})
            board_url = f"/api/boards/{created.json()['id']}"
            assert guest.get(board_url).status_code == 404
            owner.post(
                f"{board_url}/members",
                json={"username": f"guest-{suffix}", "role": "editor"},
            ).raise_for_status()

            board = guest.get(board_url).json()
            guest_id = guest.get("/api/auth/me").json()["id"]
            guest.post(
                "/api/cards",
                json={
                    "column_id": int(board["columns"][0]["id"]),
                    "title": "From the guest",
                    "assignee_id": int(guest_id),
                    "due_date": "2027-01-01",
                },
            ).raise_for_status()

            cards = owner.get(board_url).json()["cards"]
            assert [card["title"] for card in cards.values()] == ["From the guest"]
            assert [task["title"] for task in guest.get("/api/tasks").json()] == [
                "From the guest"
            ]
        finally:
            for client in (guest, owner):
                client.post(
                    "/api/auth/delete-account", json={"password": password}
                ).raise_for_status()
        assert owner.get("/api/auth/me").status_code == 401
