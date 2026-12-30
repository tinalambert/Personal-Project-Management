import sqlite3
from concurrent.futures import ThreadPoolExecutor

import pytest

from backend.app.database import connect_db, get_database_path, get_db
from backend.app.main import app

HUGE = 10**30


def get_board(client, board_id=1):
    response = client.get(f"/api/boards/{board_id}")
    assert response.status_code == 200
    return response.json()


def titles(client):
    return [column["title"] for column in get_board(client)["columns"]]


def test_seeded_board(client):
    board = get_board(client)

    assert titles(client) == ["Backlog", "Discovery", "In Progress", "Review", "Done"]
    assert len(board["cards"]) == 8
    assert board["columns"][0]["cardIds"] == ["1", "2"]
    assert board["columns"][4]["isDone"] is True
    assert board["board"]["role"] == "owner"
    assert [member["username"] for member in board["members"]] == ["user"]


def test_board_reads_work_concurrently(client):
    with ThreadPoolExecutor(max_workers=8) as executor:
        responses = list(
            executor.map(lambda _: client.get("/api/boards/1"), range(16))
        )

    assert all(response.status_code == 200 for response in responses)


def test_board_read_ignores_changes_made_during_it(client, monkeypatch):
    label = client.post("/api/boards/1/labels", json={"name": "Bug", "color": "blue"})
    assert label.status_code == 201

    def add_labelled_card(statement):
        """Add a card just before its board's card labels are read."""
        if "FROM card_labels" not in statement:
            return
        writer = sqlite3.connect(get_database_path(), timeout=0)
        try:
            with writer:
                card_id = writer.execute(
                    "INSERT INTO cards (column_id, title, details, position)"
                    " VALUES (1, 'Late', '', 99)"
                ).lastrowid
                writer.execute(
                    "INSERT INTO card_labels (card_id, label_id) VALUES (?, ?)",
                    (card_id, label.json()["id"]),
                )
        finally:
            writer.close()

    def traced_db():
        connection = connect_db()
        connection.set_trace_callback(add_labelled_card)
        yield connection
        connection.close()

    monkeypatch.setitem(app.dependency_overrides, get_db, traced_db)
    assert len(get_board(client)["cards"]) == 8


def test_multiple_boards(client):
    created = client.post(
        "/api/boards", json={"title": " Launch ", "description": "Spring"}
    )
    assert created.status_code == 201
    board_id = created.json()["id"]

    boards = client.get("/api/boards").json()
    assert [(board["title"], board["cardCount"], board["doneCount"]) for board in boards] == [
        ("My Board", 8, 2),
        ("Launch", 0, 0),
    ]
    assert len(get_board(client, board_id)["columns"]) == 5

    changed = client.patch(f"/api/boards/{board_id}", json={"title": "Release"})
    assert changed.status_code == 204
    board = get_board(client, board_id)["board"]
    assert (board["title"], board["description"]) == ("Release", "Spring")
    client.patch(f"/api/boards/{board_id}", json={"description": ""})
    assert get_board(client, board_id)["board"]["description"] == ""

    assert client.delete(f"/api/boards/{board_id}").status_code == 204
    assert client.get(f"/api/boards/{board_id}").status_code == 404
    assert len(get_board(client)["cards"]) == 8


def test_columns_can_be_added_renamed_moved_and_deleted(client):
    created = client.post("/api/boards/1/columns", json={"title": "Blocked"})
    assert created.status_code == 201
    url = f"/api/columns/{created.json()['id']}"

    assert client.patch(url, json={"position": 1, "title": "Waiting"}).status_code == 204
    assert titles(client) == [
        "Backlog", "Waiting", "Discovery", "In Progress", "Review", "Done",
    ]
    client.patch(url, json={"position": 99, "is_done": True})
    assert titles(client)[-1] == "Waiting"
    assert get_board(client)["columns"][-1]["isDone"] is True

    assert client.delete("/api/columns/1").status_code == 204
    board = get_board(client)
    assert [column["position"] for column in board["columns"]] == [0, 1, 2, 3, 4]
    assert len(board["cards"]) == 6
    assert client.delete("/api/columns/1").status_code == 404


@pytest.mark.parametrize(
    "payload", [{}, {"title": " "}, {"title": None}, {"position": -1}, {"position": HUGE}]
)
def test_invalid_column_updates_are_rejected(client, payload):
    assert client.patch("/api/columns/1", json=payload).status_code == 422


def test_labels(client):
    created = client.post("/api/boards/1/labels", json={"name": "Bug", "color": "red"})
    assert created.status_code == 201
    label_id = created.json()["id"]
    duplicate = client.post("/api/boards/1/labels", json={"name": "Bug", "color": "blue"})
    assert duplicate.status_code == 409
    unknown = client.post("/api/boards/1/labels", json={"name": "X", "color": "pink"})
    assert unknown.status_code == 422

    client.patch("/api/cards/1", json={"label_ids": [int(label_id)] * 2})
    board = get_board(client)
    assert board["labels"] == [{"id": label_id, "name": "Bug", "color": "red"}]
    assert board["cards"]["1"]["labelIds"] == [label_id]

    assert client.delete(f"/api/labels/{label_id}").status_code == 204
    assert get_board(client)["cards"]["1"]["labelIds"] == []


def test_strangers_cannot_reach_a_board(client, sign_up):
    alice = sign_up("alice")
    for method, path, body in [
        ("GET", "/api/boards/1", None),
        ("GET", "/api/boards/1/activity", None),
        ("GET", "/api/cards/1", None),
        ("PATCH", "/api/boards/1", {"title": "Mine"}),
        ("DELETE", "/api/boards/1", None),
        ("PATCH", "/api/columns/1", {"title": "Mine"}),
        ("DELETE", "/api/columns/1", None),
        ("POST", "/api/cards", {"column_id": 1, "title": "Mine"}),
        ("PATCH", "/api/cards/1", {"title": "Mine"}),
        ("DELETE", "/api/cards/1", None),
        ("POST", "/api/cards/1/comments", {"body": "Mine"}),
        ("POST", "/api/cards/1/checklist", {"text": "Mine"}),
        ("POST", "/api/boards/1/labels", {"name": "Mine", "color": "red"}),
        ("POST", "/api/boards/1/members", {"username": "alice", "role": "editor"}),
        ("POST", "/api/boards/1/chat", {"message": "Mine"}),
    ]:
        assert alice.request(method, path, json=body).status_code == 404, path
    assert len(get_board(client)["cards"]) == 8


def test_viewers_can_only_read(client, share):
    viewer = share("viewer", "viewer")
    assert get_board(viewer)["board"]["role"] == "viewer"
    assert viewer.get("/api/cards/1").status_code == 200
    assert viewer.get("/api/boards/1/activity").status_code == 200
    for method, path, body in [
        ("PATCH", "/api/boards/1", {"title": "X"}),
        ("POST", "/api/boards/1/columns", {"title": "X"}),
        ("POST", "/api/cards", {"column_id": 1, "title": "X"}),
        ("PATCH", "/api/cards/1", {"title": "X"}),
        ("POST", "/api/cards/1/comments", {"body": "X"}),
        ("POST", "/api/boards/1/chat", {"message": "X"}),
    ]:
        assert viewer.request(method, path, json=body).status_code == 403, path


def test_editors_change_cards_but_not_the_board(client, share):
    editor = share("editor", "editor")
    assert editor.patch("/api/cards/1", json={"title": "Edited"}).status_code == 204
    assert editor.patch("/api/boards/1", json={"title": "X"}).status_code == 403
    assert editor.delete("/api/boards/1").status_code == 403
    assert editor.delete("/api/boards/1/members/1").status_code == 403
    add = editor.post("/api/boards/1/members", json={"username": "user", "role": "editor"})
    assert add.status_code == 403


def test_members(client, share):
    editor = share("editor", "editor")
    member = f"/api/boards/1/members/{editor.user_id}"
    assert [board["role"] for board in editor.get("/api/boards").json()] == [
        "editor",
        "owner",
    ]

    for username, status in [("editor", 409), ("user", 409), ("nobody", 404)]:
        response = client.post(
            "/api/boards/1/members", json={"username": username, "role": "viewer"}
        )
        assert response.status_code == status

    assert client.patch(member, json={"role": "viewer"}).status_code == 204
    assert editor.delete("/api/cards/1").status_code == 403
    assert client.patch("/api/boards/1/members/99", json={"role": "viewer"}).status_code == 404

    client.patch("/api/cards/1", json={"assignee_id": int(editor.user_id)})
    assert client.delete(member).status_code == 204
    assert client.delete(member).status_code == 404
    assert editor.get("/api/boards/1").status_code == 404
    assert get_board(client)["cards"]["1"]["assigneeId"] is None


def test_viewer_can_leave_a_board(client, share):
    viewer = share("viewer", "viewer")
    response = viewer.delete(f"/api/boards/1/members/{viewer.user_id}")
    assert response.status_code == 204
    assert viewer.get("/api/boards/1").status_code == 404


def test_activity_records_who_did_what(client, share):
    editor = share("editor", "editor")
    editor.patch("/api/cards/1", json={"column_id": 5})
    editor.patch("/api/cards/1", json={"position": 0})
    client.delete("/api/cards/2")

    activity = client.get("/api/boards/1/activity").json()
    assert [(entry["user"], entry["text"]) for entry in activity] == [
        ("Demo User", 'deleted card "Gather customer signals"'),
        ("editor", 'moved card "Align roadmap themes" to Done'),
        ("Demo User", "added editor as editor"),
    ]
    assert activity[0]["createdAt"].endswith("Z")

    # Deleting a user keeps their history.
    client.delete(f"/api/users/{editor.user_id}")
    assert client.get("/api/boards/1/activity").json()[1]["user"] is None


def test_huge_ids_are_rejected(client):
    assert client.get(f"/api/boards/{HUGE}").status_code == 422
    assert client.delete(f"/api/cards/{HUGE}").status_code == 422
    body = {"column_id": HUGE, "title": "X"}
    assert client.post("/api/cards", json=body).status_code == 422


def test_positions_stay_contiguous_under_concurrent_changes(client):
    def change(index: int) -> int:
        if index % 4 == 0:
            return client.post(
                "/api/cards",
                json={"column_id": 1, "title": f"Card {index}", "position": 0},
            ).status_code
        if index % 4 == 1:
            return client.patch(
                f"/api/columns/{1 + index % 5}", json={"position": index % 3}
            ).status_code
        return client.patch(
            f"/api/cards/{1 + index % 8}",
            json={"column_id": 1 + index % 5, "position": 0},
        ).status_code

    with ThreadPoolExecutor(max_workers=8) as executor:
        assert set(executor.map(change, range(120))) == {201, 204}

    connection = connect_db()
    for table, parent, count in [("cards", "column_id", 38), ("columns", "board_id", 5)]:
        rows = connection.execute(
            f'SELECT {parent}, position FROM "{table}" ORDER BY {parent}, position'
        ).fetchall()
        assert len(rows) == count
        positions: dict[int, list[int]] = {}
        for parent_id, position in rows:
            positions.setdefault(parent_id, []).append(position)
        assert all(found == list(range(len(found))) for found in positions.values())
    connection.close()


def test_activity_names_members_and_records_comments(client, share):
    editor = share("editor", "editor")
    member = f"/api/boards/1/members/{editor.user_id}"
    editor.post("/api/cards/1/comments", json={"body": "Private words"})
    client.patch(member, json={"role": "viewer"})
    client.delete(member)

    texts = [entry["text"] for entry in client.get("/api/boards/1/activity").json()]
    assert texts[:3] == [
        "removed editor",
        "made editor a viewer",
        'commented on "Align roadmap themes"',
    ]
