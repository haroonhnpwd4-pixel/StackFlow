from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, Field


class CreateChannelRequest(BaseModel):
    name: str = Field(min_length=2, max_length=80)
    description: str | None = Field(default=None, max_length=300)


class ChannelResponse(BaseModel):
    id: UUID
    name: str
    description: str | None
    created_by: UUID
    created_at: datetime
    last_message: str | None = None
    last_message_at: datetime | None = None
    last_message_sender_id: UUID | None = None


class ChannelMemberResponse(BaseModel):
    id: UUID
    name: str
    email: str
    profile_picture: str | None = None
    joined_at: datetime


class AddChannelMemberRequest(BaseModel):
    user_id: UUID


class ChannelMessageResponse(BaseModel):
    id: UUID
    channel_id: UUID
    sender_id: UUID
    sender_name: str
    content: str
    edited_at: datetime | None = None
    deleted_for_everyone_at: datetime | None = None
    reply_to_id: UUID | None = None
    reply_to_content: str | None = None
    reply_to_sender_name: str | None = None
    forwarded_from_id: UUID | None = None
    created_at: datetime


class SendChannelMessageRequest(BaseModel):
    content: str = Field(min_length=1, max_length=4000)
    reply_to_id: UUID | None = None
    forwarded_from_id: UUID | None = None


class EditChannelMessageRequest(BaseModel):
    content: str = Field(min_length=1, max_length=4000)
