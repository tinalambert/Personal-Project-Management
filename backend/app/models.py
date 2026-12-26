from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator


class ColumnUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: str = Field(min_length=1, max_length=200)

    @field_validator("title")
    @classmethod
    def strip_title(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Title cannot be blank.")
        return value


class CardCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    column_id: int = Field(gt=0)
    title: str = Field(min_length=1, max_length=500)
    details: str = Field(default="", max_length=5000)
    position: int | None = Field(default=None, ge=0)

    @field_validator("title")
    @classmethod
    def strip_title(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Title cannot be blank.")
        return value


class CardUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: str | None = Field(default=None, min_length=1, max_length=500)
    details: str | None = Field(default=None, max_length=5000)
    column_id: int | None = Field(default=None, gt=0)
    position: int | None = Field(default=None, ge=0)

    @field_validator("title")
    @classmethod
    def strip_title(cls, value: str | None) -> str | None:
        if value is None:
            return None
        value = value.strip()
        if not value:
            raise ValueError("Title cannot be blank.")
        return value

    @model_validator(mode="after")
    def require_changes(self):
        if all(
            value is None
            for value in (self.title, self.details, self.column_id, self.position)
        ):
            raise ValueError("At least one card field must be provided.")
        return self
