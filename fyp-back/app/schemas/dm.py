from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, EmailStr, Field


class DmUserResponse(BaseModel):
    id: UUID
    name: str
    email: EmailStr
    profile_picture: str | None = None


class CreateDmThreadRequest(BaseModel):
    user_id: UUID


class CreateDmThreadResponse(BaseModel):
    id: UUID
    user_id: UUID
    created_at: datetime


class DmThreadListItem(BaseModel):
    id: UUID
    other_user_id: UUID
    other_user_name: str
    other_user_email: EmailStr
    other_user_profile_picture: str | None = None
    last_message: str | None
    last_message_at: datetime | None
    last_message_sender_id: UUID | None = None


class DmMessageResponse(BaseModel):
    id: UUID
    thread_id: UUID
    sender_id: UUID
    sender_name: str
    content: str
    attachment_name: str | None = None
    attachment_type: str | None = None
    attachment_size: int | None = None
    voice_duration_seconds: int | None = None
    edited_at: datetime | None = None
    deleted_for_everyone_at: datetime | None = None
    reply_to_id: UUID | None = None
    reply_to_content: str | None = None
    reply_to_sender_name: str | None = None
    forwarded_from_id: UUID | None = None
    created_at: datetime


class SendDmMessageRequest(BaseModel):
    content: str = Field(min_length=1, max_length=4000)
    reply_to_id: UUID | None = None
    forwarded_from_id: UUID | None = None


class EditDmMessageRequest(BaseModel):
    content: str = Field(min_length=1, max_length=4000)