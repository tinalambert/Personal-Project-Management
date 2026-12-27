import pytest


def get_board(client):
    return client.get("/api/boards/1").json()


def test_card_lifecycle(client):
    created = client.post(
        "/api/cards",
        json={"column_id": 1, "title": " New card ", "details": "Initial", "position": 1},
    )
    assert created.status_code == 201
    card_id = created.json()["id"]
    assert get_board(client)["columns"][0]["cardIds"] == ["1", card_id, "2"]

    updated = client.patch(
        f"/api/cards/{card_id}",
        json={
            "title": "Updated card",
            "priority": "high",
            "due_date": "2027-01-31",
            "assignee_id": 1,
            "column_id": 2,
            "position": 0,
        },
    )
    assert updated.status_code == 204
    board = get_board(client)
    assert board["columns"][0]["cardIds"] == ["1", "2"]
    assert board["columns"][1]["cardIds"] == [card_id, "3"]
    assert board["cards"][card_id] == {
        "id": card_id,
        "title": "Updated card",
        "details": "Initial",
        "priority": "high",
        "dueDate": "2027-01-31",
        "assigneeId": "1",
        "labelIds": [],
        "commentCount": 0,
        "checklistTotal": 0,
        "checklistDone": 0,
    }

    client.patch(f"/api/cards/{card_id}", json={"due_date": None, "assignee_id": None})
    card = get_board(client)["cards"][card_id]
    assert (card["dueDate"], card["assigneeId"], card["priority"]) == (None, None, "high")

    assert client.delete(f"/api/cards/{card_id}").status_code == 204
    board = get_board(client)
    assert card_id not in board["cards"]
    assert board["columns"][1]["cardIds"] == ["3"]


@pytest.mark.parametrize(
    ("payload", "status"),
    [
        ({}, 422),
        ({"title": None}, 422),
        ({"title": "  "}, 422),
        ({"priority": "urgent"}, 422),
        ({"due_date": "soon"}, 422),
        ({"title": "Changed", "assignee_id": 99}, 404),
        ({"title": "Changed", "label_ids": [99]}, 404),
        ({"title": "Changed", "column_id": 99}, 404),
    ],
)
def test_rejected_updates_change_nothing(client, payload, status):
    before = get_board(client)
    assert client.patch("/api/cards/1", json=payload).status_code == status
    assert get_board(client) == before


def test_items_from_another_board_are_refused(client, sign_up):
    alice = sign_up("alice")
    other_board = client.post("/api/boards", json={"title": "Other"}).json()["id"]
    column = client.get(f"/api/boards/{other_board}").json()["columns"][0]["id"]
    label = client.post(
        f"/api/boards/{other_board}/labels", json={"name": "Other", "color": "red"}
    ).json()["id"]

    for payload in (
        {"column_id": int(column)},
        {"label_ids": [int(label)]},
        {"assignee_id": int(alice.user_id)},
    ):
        assert client.patch("/api/cards/1", json=payload).status_code == 404


def test_checklist(client):
    created = client.post("/api/cards/1/checklist", json={"text": "Step one"})
    assert created.status_code == 201
    url = f"/api/checklist/{created.json()['id']}"
    client.post("/api/cards/1/checklist", json={"text": "Step two"})

    assert client.patch(url, json={"done": True}).status_code == 204
    assert client.patch(url, json={"text": "First step"}).status_code == 204
    checklist = client.get("/api/cards/1").json()["checklist"]
    assert [(item["text"], item["done"]) for item in checklist] == [
        ("First step", True),
        ("Step two", False),
    ]
    card = get_board(client)["cards"]["1"]
    assert (card["checklistDone"], card["checklistTotal"]) == (1, 2)

    assert client.delete(url).status_code == 204
    assert client.delete(url).status_code == 404


def test_comments(client, share):
    editor = share("editor", "editor")
    own = editor.post("/api/cards/1/comments", json={"body": "Mine"}).json()["id"]
    other = client.post("/api/cards/1/comments", json={"body": "Yours"}).json()["id"]

    comments = client.get("/api/cards/1").json()["comments"]
    assert [(item["author"], item["body"]) for item in comments] == [
        ("editor", "Mine"),
        ("Demo User", "Yours"),
    ]
    assert get_board(client)["cards"]["1"]["commentCount"] == 2

    assert editor.delete(f"/api/comments/{other}").status_code == 403
    assert editor.delete(f"/api/comments/{own}").status_code == 204
    own = editor.post("/api/cards/1/comments", json={"body": "Again"}).json()["id"]
    # The board owner can remove anyone's comment.
    assert client.delete(f"/api/comments/{own}").status_code == 204


def test_tasks_lists_unfinished_assigned_cards_by_due_date(client):
    client.patch("/api/cards/1", json={"assignee_id": 1})
    client.patch("/api/cards/2", json={"assignee_id": 1, "due_date": "2027-02-01"})
    client.patch("/api/cards/3", json={"assignee_id": 1, "due_date": "2027-01-01"})
    client.patch("/api/cards/7", json={"assignee_id": 1})  # In Done.

    tasks = client.get("/api/tasks").json()
    assert [task["id"] for task in tasks] == ["3", "2", "1"]
    assert tasks[0] == {
        "id": "3",
        "title": "Prototype analytics view",
        "priority": "none",
        "dueDate": "2027-01-01",
        "column": "Discovery",
        "boardId": "1",
        "board": "My Board",
    }
