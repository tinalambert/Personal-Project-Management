import sqlite3

from backend.app.cards import create_card, delete_card, move_card, update_card
from backend.app.database import write_transaction
from backend.app.models import (
    ChatAction,
    CreateCardAction,
    DeleteCardAction,
    MoveCardAction,
    UpdateCardAction,
)


def apply_chat_actions(
    connection: sqlite3.Connection,
    board_id: int,
    actions: list[ChatAction],
) -> None:
    with write_transaction(connection):
        for action in actions:
            match action:
                case CreateCardAction():
                    create_card(
                        connection,
                        board_id,
                        action.column_id,
                        action.title,
                        action.details,
                        action.position,
                    )
                case UpdateCardAction():
                    update_card(
                        connection,
                        board_id,
                        action.card_id,
                        action.title,
                        action.details,
                    )
                case MoveCardAction():
                    move_card(
                        connection,
                        board_id,
                        action.card_id,
                        action.column_id,
                        action.position,
                    )
                case DeleteCardAction():
                    delete_card(connection, board_id, action.card_id)
