import json
import os

import pytest

from backend.app.database import connect_db
from backend.app.routes import chat as chat_routes

URL = "/api/boards/1/chat"


@pytest.fixture
def assistant(monkeypatch):
    """Replaces OpenRouter. Set `reply` first; `messages` holds what was sent."""

    class Assistant:
        reply: dict = {"reply": "Hello", "actions": []}
        messages: list[dict] = []
        before_reply = staticmethod(lambda: None)

    async def request(messages, response_format):
        assert response_format["json_schema"]["strict"] is True
        Assistant.messages = messages
        Assistant.before_reply()
        return json.dumps(Assistant.reply)

    monkeypatch.setattr(chat_routes, "request_openrouter", request)
    return Assistant


def get_board(client):
    return client.get("/api/boards/1").json()


def test_chat_requires_openrouter_api_key(client, monkeypatch):
    monkeypatch.delenv("OPENROUTER_API_KEY", raising=False)
    response = client.post(URL, json={"message": "2+2"})
    assert response.status_code == 500
    assert response.json()["detail"] == "OPENROUTER_API_KEY is not configured."


def test_chat_rejects_blank_message(client):
    assert client.post(URL, json={"message": "   "}).status_code == 422


def test_chat_sends_the_board_and_recent_history(client, assistant):
    history = [
        {"role": "user" if index % 2 == 0 else "assistant", "content": f"Turn {index}"}
        for index in range(30)
    ]
    response = client.post(URL, json={"message": "What next?", "history": history})

    assert response.json() == {"response": "Hello", "actionCount": 0}
    system, *recent, request = assistant.messages
    assert system["role"] == "system"
    assert "at most 50 actions" in system["content"]
    assert recent == history[-20:]
    assert "What next?" in request["content"]
    assert "Align roadmap themes" in request["content"]


def test_chat_applies_all_supported_actions(client, assistant):
    label_id = int(
        client.post("/api/boards/1/labels", json={"name": "Bug", "color": "red"}).json()["id"]
    )
    client.patch("/api/cards/1", json={"priority": "low"})
    assistant.reply = {
        "reply": "Updated the board.",
        "actions": [
            {
                "type": "create_card",
                "column_id": 1,
                "title": "AI card",
                "details": "Created by AI",
                "priority": "high",
                "due_date": "2027-03-01",
                "assignee_id": 1,
                "label_ids": [label_id],
                "position": 0,
            },
            {
                "type": "update_card",
                "card_id": 1,
                "title": "AI updated title",
                "details": None,
                "priority": None,
                "due_date": "2027-04-01",
                "assignee_id": None,
                "label_ids": None,
            },
            {"type": "move_card", "card_id": 2, "column_id": 2, "position": 0},
            {"type": "delete_card", "card_id": 8},
        ],
    }
    response = client.post(URL, json={"message": "Update this board"})

    assert response.status_code == 200
    assert response.json() == {"response": "Updated the board.", "actionCount": 4}
    board = get_board(client)
    assert board["columns"][0]["cardIds"] == ["9", "1"]
    assert board["columns"][1]["cardIds"] == ["2", "3"]
    assert "8" not in board["cards"]
    created, updated = board["cards"]["9"], board["cards"]["1"]
    assert created["priority"] == "high"
    assert created["dueDate"] == "2027-03-01"
    assert created["assigneeId"] == "1"
    assert created["labelIds"] == [str(label_id)]
    assert updated["title"] == "AI updated title"
    assert updated["details"].startswith("Draft quarterly")
    assert updated["priority"] == "low"
    assert updated["dueDate"] == "2027-04-01"


def test_created_cards_may_leave_optional_fields_null(client, assistant):
    assistant.reply["actions"] = [
        {
            "type": "create_card",
            "column_id": 1,
            "title": "Plain",
            "details": "",
            "priority": None,
            "due_date": None,
            "assignee_id": None,
            "label_ids": None,
            "position": None,
        }
    ]
    assert client.post(URL, json={"message": "Add"}).status_code == 200
    assert get_board(client)["cards"]["9"]["priority"] == "none"


def test_failed_action_rolls_back_the_others(client, assistant):
    assistant.reply = {
        "reply": "Creating a card.",
        "actions": [
            {"type": "create_card", "column_id": 1, "title": "Must roll back"},
            {"type": "delete_card", "card_id": 999},
        ],
    }
    before = get_board(client)
    response = client.post(URL, json={"message": "Create then delete"})

    assert response.status_code == 502
    assert "not on this board" in response.json()["detail"]
    assert get_board(client) == before


@pytest.mark.parametrize(
    "reply",
    [
        {"reply": "", "actions": []},
        {"reply": "x", "actions": [{"type": "drop_table"}]},
        {"reply": "x", "actions": [{"type": "delete_card", "card_id": 10**30}]},
        {"reply": "x", "actions": [{"type": "delete_card", "card_id": 1}] * 51},
    ],
)
def test_invalid_replies_are_refused(client, assistant, reply):
    assistant.reply = reply
    response = client.post(URL, json={"message": "Update"})
    assert response.status_code == 502
    assert response.json()["detail"] == "Assistant returned an invalid structured response."
    assert len(get_board(client)["cards"]) == 8


def test_access_is_checked_again_after_the_reply(client, share, assistant):
    editor = share("editor", "editor")
    assistant.reply = {
        "reply": "Deleted.",
        "actions": [{"type": "delete_card", "card_id": 1}],
    }

    def revoke():
        connection = connect_db()
        with connection:
            connection.execute("UPDATE board_members SET role = 'viewer'")
        connection.close()

    assistant.before_reply = staticmethod(revoke)
    assert editor.post(URL, json={"message": "Delete"}).status_code == 403
    assert "1" in get_board(client)["cards"]


@pytest.mark.skipif(
    not os.getenv("OPENROUTER_API_KEY"),
    reason="OPENROUTER_API_KEY is required for the live OpenRouter test.",
)
def test_live_openrouter_creates_a_card(client):
    response = client.post(
        URL, json={"message": "Add a high priority card titled Live test to Backlog."}
    )
    assert response.status_code == 200, response.text
    created = [
        card for card in get_board(client)["cards"].values() if card["title"] == "Live test"
    ]
    assert [card["priority"] for card in created] == ["high"]
