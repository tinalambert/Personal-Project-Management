from concurrent.futures import ThreadPoolExecutor

from fastapi.testclient import TestClient

from backend.app.database import connect_db
from backend.app.main import app


HEADERS = {"X-User": "user"}


def test_fetch_board_returns_seeded_board(client: TestClient):
    response = client.get("/api/board", headers=HEADERS)

    assert response.status_code == 200
    payload = response.json()
    assert [column["title"] for column in payload["columns"]] == [
        "Backlog",
        "Discovery",
        "In Progress",
        "Review",
        "Done",
    ]
    assert len(payload["cards"]) == 8
    assert payload["columns"][0]["cardIds"] == ["1", "2"]


def test_board_reads_work_concurrently(client: TestClient):
    with ThreadPoolExecutor(max_workers=8) as executor:
        responses = list(
            executor.map(
                lambda _: client.get("/api/board", headers=HEADERS),
                range(16),
            )
        )

    assert all(response.status_code == 200 for response in responses)


def test_concurrent_card_changes_keep_positions_contiguous(client: TestClient):
    def change_card(index: int) -> int:
        if index % 3 == 0:
            return client.post(
                "/api/cards",
                headers=HEADERS,
                json={"column_id": 1, "title": f"Card {index}", "position": 0},
            ).status_code
        return client.patch(
            f"/api/cards/{1 + index % 8}",
            headers=HEADERS,
            json={"column_id": 1 + index % 5, "position": 0},
        ).status_code

    with ThreadPoolExecutor(max_workers=8) as executor:
        statuses = set(executor.map(change_card, range(120)))

    assert statuses == {200, 201}
    connection = connect_db()
    rows = connection.execute(
        "SELECT column_id, position FROM cards ORDER BY column_id, position"
    ).fetchall()
    connection.close()
    positions: dict[int, list[int]] = {}
    for row in rows:
        positions.setdefault(row["column_id"], []).append(row["position"])
    assert len(rows) == 48
    assert all(found == list(range(len(found))) for found in positions.values())


def test_unknown_user_cannot_read_or_modify_board(client: TestClient):
    response = client.get("/api/board", headers={"X-User": "unknown"})
    assert response.status_code == 404

    board = client.get("/api/board", headers=HEADERS).json()
    column_id = board["columns"][0]["id"]
    response = client.patch(
        f"/api/columns/{column_id}",
        headers={"X-User": "unknown"},
        json={"title": "Changed"},
    )
    assert response.status_code == 404

    board = client.get("/api/board", headers=HEADERS).json()
    assert board["columns"][0]["title"] == "Backlog"


def test_card_create_update_move_and_delete(client: TestClient):
    board = client.get("/api/board", headers=HEADERS).json()
    backlog_id = int(board["columns"][0]["id"])
    discovery_id = int(board["columns"][1]["id"])

    response = client.post(
        "/api/cards",
        headers=HEADERS,
        json={
            "column_id": backlog_id,
            "title": "New card",
            "details": "Initial details",
            "position": 1,
        },
    )
    assert response.status_code == 201
    card_id = response.json()["id"]

    response = client.patch(
        f"/api/cards/{card_id}",
        headers=HEADERS,
        json={
            "title": "Updated card",
            "details": "Edited details",
            "column_id": discovery_id,
            "position": 0,
        },
    )
    assert response.status_code == 200

    board = client.get("/api/board", headers=HEADERS).json()
    assert board["columns"][0]["cardIds"] == ["1", "2"]
    assert board["columns"][1]["cardIds"] == [card_id, "3"]
    assert board["cards"][card_id] == {
        "id": card_id,
        "title": "Updated card",
        "details": "Edited details",
    }

    response = client.delete(f"/api/cards/{card_id}", headers=HEADERS)
    assert response.status_code == 204

    board = client.get("/api/board", headers=HEADERS).json()
    assert card_id not in board["cards"]
    assert board["columns"][1]["cardIds"] == ["3"]


def test_column_rename_and_card_positions_persist_across_app_restart(
    tmp_path, monkeypatch
):
    monkeypatch.setenv("PM_DATABASE_PATH", str(tmp_path / "persistent.sqlite3"))

    with TestClient(app) as first_client:
        board = first_client.get("/api/board", headers=HEADERS).json()
        column_id = board["columns"][0]["id"]
        response = first_client.patch(
            f"/api/columns/{column_id}",
            headers=HEADERS,
            json={"title": "Ready"},
        )
        assert response.status_code == 200

        response = first_client.patch(
            "/api/cards/1",
            headers=HEADERS,
            json={"position": 1},
        )
        assert response.status_code == 200

    with TestClient(app) as second_client:
        board = second_client.get("/api/board", headers=HEADERS).json()

    assert board["columns"][0]["title"] == "Ready"
    assert board["columns"][0]["cardIds"] == ["2", "1"]


def test_rejects_invalid_card_payload_and_unknown_column(client: TestClient):
    board = client.get("/api/board", headers=HEADERS).json()

    response = client.post(
        "/api/cards",
        headers=HEADERS,
        json={"column_id": 999, "title": "Card"},
    )
    assert response.status_code == 404

    response = client.post(
        "/api/cards",
        headers=HEADERS,
        json={"column_id": int(board["columns"][0]["id"]), "title": "   "},
    )
    assert response.status_code == 422


def test_card_and_column_ids_are_scoped_to_the_user(client: TestClient):
    board = client.get("/api/board", headers=HEADERS).json()
    column_id = board["columns"][0]["id"]
    card_id = board["columns"][0]["cardIds"][0]

    connection = connect_db()
    with connection:
        other_user_id = connection.execute(
            "INSERT INTO users (username) VALUES (?)",
            ("other",),
        ).lastrowid
        connection.execute(
            "INSERT INTO boards (user_id, title) VALUES (?, ?)",
            (other_user_id, "Other board"),
        )
    connection.close()

    column_response = client.patch(
        f"/api/columns/{column_id}",
        headers={"X-User": "other"},
        json={"title": "Unauthorized"},
    )
    assert column_response.status_code == 404

    card_response = client.patch(
        f"/api/cards/{card_id}",
        headers={"X-User": "other"},
        json={"title": "Unauthorized"},
    )
    assert card_response.status_code == 404

    board = client.get("/api/board", headers=HEADERS).json()
    assert board["columns"][0]["title"] == "Backlog"
