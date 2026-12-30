import sqlite3

from backend.app.access import BoardAccess
from backend.app.cards import create_card, delete_card, move_card, update_card
from backend.app.models import (
    ChatAction,
    CreateCardAction,
    DeleteCardAction,
    MoveCardAction,
    UpdateCardAction,
)


# Call inside write_transaction, so that a failed action undoes the others.
def apply_chat_actions(
    connection: sqlite3.Connection, access: BoardAccess, actions: list[ChatAction]
) -> None:
    for action in actions:
        # The model must send every field, and uses null for the ones it leaves alone.
        fields = action.model_dump(
            mode="json",
            exclude_none=True,
            exclude={"type", "card_id", "column_id", "position"},
        )
        match action:
            case CreateCardAction():
                create_card(
                    connection, access, action.column_id, action.position, fields
                )
            case UpdateCardAction():
                update_card(connection, access, action.card_id, fields)
            case MoveCardAction():
                move_card(
                    connection,
                    access,
                    action.card_id,
                    action.column_id,
                    action.position,
                )
            case DeleteCardAction():
                delete_card(connection, access, action.card_id)
