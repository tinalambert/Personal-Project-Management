from datetime import date
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator

# The largest integer SQLite can store.
MAX_INTEGER = 2**63 - 1
MAX_ACTIONS = 50

CardTitle = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=500)
]
ColumnTitle = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)
]
ChatMessage = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=5000)
]


Name = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=60)
]
BoardTitle = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)
]
Username = Annotated[
    str,
    StringConstraints(
        strip_whitespace=True, to_lower=True, pattern=r"^[a-zA-Z0-9_.-]{3,30}$"
    ),
]
Password = Annotated[str, StringConstraints(min_length=8, max_length=200)]
Details = Annotated[str, StringConstraints(max_length=5000)]
Comment = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=5000)
]
Id = Annotated[int, Field(gt=0, le=MAX_INTEGER)]
Position = Annotated[int, Field(ge=0, le=MAX_INTEGER)]
Priority = Literal["none", "low", "medium", "high"]
LabelColor = Literal["yellow", "blue", "purple", "navy", "green", "red"]
MemberRole = Literal["editor", "viewer"]


class Payload(BaseModel):
    model_config = ConfigDict(extra="forbid")


class Update(Payload):
    """A partial update. Omitted fields are left alone; use model_fields_set or
    exclude_unset to find the others. A default of None only stands for an omitted
    field: sending null is rejected unless the type allows it."""

    @model_validator(mode="after")
    def require_changes(self):
        if not self.model_fields_set:
            raise ValueError("At least one field must be provided.")
        return self


class Login(Payload):
    username: str
    password: str


class Registration(Payload):
    username: Username
    password: Password
    display_name: Name | None = None


class ProfileUpdate(Payload):
    display_name: Name


class PasswordChange(Payload):
    current_password: str
    new_password: Password


class AccountDeletion(Payload):
    password: str


class UserCreate(Registration):
    is_admin: bool = False


class UserUpdate(Update):
    is_admin: bool = None
    password: Password = None


class BoardCreate(Payload):
    title: BoardTitle
    description: Details = ""


class BoardUpdate(Update):
    title: BoardTitle = None
    description: Details = None


class MemberAdd(Payload):
    username: str
    role: MemberRole


class MemberUpdate(Payload):
    role: MemberRole


class LabelCreate(Payload):
    name: Name
    color: LabelColor


class ColumnCreate(Payload):
    title: ColumnTitle


class ColumnUpdate(Update):
    title: ColumnTitle = None
    is_done: bool = None
    position: Position = None


class CardCreate(Payload):
    column_id: Id
    title: CardTitle
    details: Details = ""
    priority: Priority = "none"
    due_date: date | None = None
    assignee_id: Id | None = None
    label_ids: list[Id] = Field(default_factory=list)
    position: Position | None = None


class CardUpdate(Update):
    title: CardTitle = None
    details: Details = None
    priority: Priority = None
    due_date: date | None = None
    assignee_id: Id | None = None
    label_ids: list[Id] = None
    column_id: Id = None
    position: Position = None


class CommentCreate(Payload):
    body: Comment


class ChecklistItemCreate(Payload):
    text: CardTitle


class ChecklistItemUpdate(Update):
    text: CardTitle = None
    done: bool = None


class ChatHistoryMessage(Payload):
    role: Literal["user", "assistant"]
    content: str = Field(min_length=1, max_length=5000)


class ChatRequest(Payload):
    message: ChatMessage
    history: list[ChatHistoryMessage] = Field(default_factory=list)


class CreateCardAction(CardCreate):
    type: Literal["create_card"]
    # The model may send null for any field it has no value for.
    priority: Priority | None = None
    label_ids: list[Id] | None = None


class UpdateCardAction(Payload):
    type: Literal["update_card"]
    card_id: Id
    title: CardTitle | None = None
    details: Details | None = None
    priority: Priority | None = None
    due_date: date | None = None
    assignee_id: Id | None = None
    label_ids: list[Id] | None = None


class MoveCardAction(Payload):
    type: Literal["move_card"]
    card_id: Id
    column_id: Id
    position: Position | None = None


class DeleteCardAction(Payload):
    type: Literal["delete_card"]
    card_id: Id


ChatAction = Annotated[
    CreateCardAction | UpdateCardAction | MoveCardAction | DeleteCardAction,
    Field(discriminator="type"),
]


class StructuredChatOutput(Payload):
    reply: str = Field(min_length=1, max_length=5000)
    actions: list[ChatAction] = Field(default_factory=list, max_length=MAX_ACTIONS)
