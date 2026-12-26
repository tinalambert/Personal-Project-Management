from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator

CardTitle = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=500)
]
ColumnTitle = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)
]
ChatMessage = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=5000)
]


class ChatHistoryMessage(BaseModel):
    model_config = ConfigDict(extra="forbid")

    role: Literal["user", "assistant"]
    content: str = Field(min_length=1, max_length=5000)


class ChatRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    message: ChatMessage
    history: list[ChatHistoryMessage] = Field(default_factory=list)
    apply_updates: bool = True


class ChatResponse(BaseModel):
    response: str
    actions: list[dict] = Field(default_factory=list)
    board: dict | None = None
    model: str


class CreateCardAction(BaseModel):
    model_config = ConfigDict(extra="forbid")

    type: Literal["create_card"]
    column_id: int = Field(gt=0)
    title: CardTitle
    details: str = Field(default="", max_length=5000)
    position: int | None = Field(default=None, ge=0)


class UpdateCardAction(BaseModel):
    model_config = ConfigDict(extra="forbid")

    type: Literal["update_card"]
    card_id: int = Field(gt=0)
    title: CardTitle | None = None
    details: str | None = Field(default=None, max_length=5000)

    @model_validator(mode="after")
    def require_changes(self):
        if self.title is None and self.details is None:
            raise ValueError("At least one card field must be provided.")
        return self


class MoveCardAction(BaseModel):
    model_config = ConfigDict(extra="forbid")

    type: Literal["move_card"]
    card_id: int = Field(gt=0)
    column_id: int = Field(gt=0)
    position: int | None = Field(default=None, ge=0)


class DeleteCardAction(BaseModel):
    model_config = ConfigDict(extra="forbid")

    type: Literal["delete_card"]
    card_id: int = Field(gt=0)


ChatAction = Annotated[
    CreateCardAction | UpdateCardAction | MoveCardAction | DeleteCardAction,
    Field(discriminator="type"),
]


class StructuredChatOutput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    reply: str = Field(min_length=1, max_length=5000)
    actions: list[ChatAction] = Field(default_factory=list, max_length=20)


class ColumnUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: ColumnTitle


class CardCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    column_id: int = Field(gt=0)
    title: CardTitle
    details: str = Field(default="", max_length=5000)
    position: int | None = Field(default=None, ge=0)


class CardUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: CardTitle | None = None
    details: str | None = Field(default=None, max_length=5000)
    column_id: int | None = Field(default=None, gt=0)
    position: int | None = Field(default=None, ge=0)

    @model_validator(mode="after")
    def require_changes(self):
        if all(
            value is None
            for value in (self.title, self.details, self.column_id, self.position)
        ):
            raise ValueError("At least one card field must be provided.")
        return self
