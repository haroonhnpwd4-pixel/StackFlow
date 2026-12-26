from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.dependencies import get_current_user_id
from app.core.database import get_db_session
from app.repositories.channels import (
    create_channel,
    delete_channel_message,
    edit_channel_message,
    add_channel_member,
    create_channel_message,
    delete_channel,
    get_channel,
    list_channel_messages,
    list_channels,
    list_channel_members,
)
from app.repositories.users import get_user_by_id
from app.schemas.channels import (
    ChannelMessageResponse,
    ChannelMemberResponse,
    AddChannelMemberRequest,
    ChannelResponse,
    CreateChannelRequest,
    EditChannelMessageRequest,
    SendChannelMessageRequest,
)

router = APIRouter(prefix="/channels", tags=["Channels"])
CHANNEL_PAGE_SIZE = 50


def _channel_response(row) -> ChannelResponse:
    return ChannelResponse(
        id=row["id"],
        name=row["name"],
        description=row["description"],
        created_by=row["created_by"],
        created_at=row["created_at"],
        last_message=row["last_message"],
        last_message_at=row["last_message_at"],
        last_message_sender_id=row["last_message_sender_id"],
    )


def _channel_member_response(row) -> ChannelMemberResponse:
    return ChannelMemberResponse(
        id=row["id"],
        name=row["name"],
        email=row["email"],
        profile_picture=row["profile_picture"],
        joined_at=row["joined_at"],
    )


@router.get("", response_model=list[ChannelResponse])
async def get_channels(
    _: UUID = Depends(get_current_user_id),
    session: AsyncSession = Depends(get_db_session),
):
    return [_channel_response(row) for row in await list_channels(session)]


@router.post("", response_model=ChannelResponse, status_code=status.HTTP_201_CREATED)
async def create_new_channel(
    payload: CreateChannelRequest,
    user_id: UUID = Depends(get_current_user_id),
    session: AsyncSession = Depends(get_db_session),
):
    clean_name = payload.name.strip()
    if not clean_name:
        raise HTTPException(status_code=400, detail="Channel name is required.")

    try:
        row = await create_channel(
            session,
            name=clean_name,
            description=payload.description,
            created_by=user_id,
        )
    except IntegrityError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A channel with that name already exists.",
        ) from exc

    return _channel_response({**row, "last_message": None, "last_message_at": None,
                              "last_message_sender_id": None})


@router.delete("/{channel_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_existing_channel(
    channel_id: UUID,
    user_id: UUID = Depends(get_current_user_id),
    session: AsyncSession = Depends(get_db_session),
):
    deleted = await delete_channel(session, channel_id=channel_id, user_id=user_id)
    if not deleted:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Channel was not found or you cannot delete it.",
        )


@router.get("/{channel_id}/members", response_model=list[ChannelMemberResponse])
async def get_channel_members(
    channel_id: UUID,
    _: UUID = Depends(get_current_user_id),
    session: AsyncSession = Depends(get_db_session),
):
    if await get_channel(session, channel_id) is None:
        raise HTTPException(status_code=404, detail="Channel was not found.")
    rows = await list_channel_members(session, channel_id=channel_id)
    return [_channel_member_response(row) for row in rows]


@router.post("/{channel_id}/members", response_model=ChannelMemberResponse)
async def add_new_channel_member(
    channel_id: UUID,
    payload: AddChannelMemberRequest,
    user_id: UUID = Depends(get_current_user_id),
    session: AsyncSession = Depends(get_db_session),
):
    channel = await get_channel(session, channel_id)
    if channel is None:
        raise HTTPException(status_code=404, detail="Channel was not found.")
    if await get_user_by_id(session, payload.user_id) is None:
        raise HTTPException(status_code=404, detail="User was not found.")

    member = await add_channel_member(
        session,
        channel_id=channel_id,
        user_id=payload.user_id,
    )
    if member is None:
        raise HTTPException(
            status_code=404,
            detail="User was not found or is already a member.",
        )
    return _channel_member_response(member)


@router.get("/{channel_id}/messages", response_model=list[ChannelMessageResponse])
async def get_channel_messages(
    channel_id: UUID,
    user_id: UUID = Depends(get_current_user_id),
    session: AsyncSession = Depends(get_db_session),
):
    if await get_channel(session, channel_id) is None:
        raise HTTPException(status_code=404, detail="Channel was not found.")
    rows = await list_channel_messages(
        session,
        channel_id=channel_id,
        user_id=user_id,
        limit=CHANNEL_PAGE_SIZE,
    )
    return [
        ChannelMessageResponse(
            id=row["id"],
            channel_id=row["channel_id"],
            sender_id=row["sender_id"],
            sender_name=row["sender_name"],
            content=row["content"],
            edited_at=row["edited_at"],
            deleted_for_everyone_at=row["deleted_for_everyone_at"],
            reply_to_id=row["reply_to_id"],
            reply_to_content=row["reply_to_content"],
            reply_to_sender_name=row["reply_to_sender_name"],
            forwarded_from_id=row["forwarded_from_id"],
            created_at=row["created_at"],
        )
        for row in rows
    ]


@router.post(
    "/{channel_id}/messages",
    response_model=ChannelMessageResponse,
    status_code=status.HTTP_201_CREATED,
)
async def send_channel_message(
    channel_id: UUID,
    payload: SendChannelMessageRequest,
    user_id: UUID = Depends(get_current_user_id),
    session: AsyncSession = Depends(get_db_session),
):
    if await get_channel(session, channel_id) is None:
        raise HTTPException(status_code=404, detail="Channel was not found.")
    row = await create_channel_message(
        session,
        channel_id=channel_id,
        sender_id=user_id,
        content=payload.content,
        reply_to_id=payload.reply_to_id,
        forwarded_from_id=payload.forwarded_from_id,
    )
    return ChannelMessageResponse(
        id=row["id"],
        channel_id=row["channel_id"],
        sender_id=row["sender_id"],
        sender_name=row["sender_name"],
        content=row["content"],
        edited_at=row["edited_at"],
        deleted_for_everyone_at=row["deleted_for_everyone_at"],
        reply_to_id=row["reply_to_id"],
        reply_to_content=row["reply_to_content"],
        reply_to_sender_name=row["reply_to_sender_name"],
        forwarded_from_id=row["forwarded_from_id"],
        created_at=row["created_at"],
    )


@router.patch("/{channel_id}/messages/{message_id}", response_model=ChannelMessageResponse)
async def edit_channel_message_route(
    channel_id: UUID,
    message_id: UUID,
    payload: EditChannelMessageRequest,
    user_id: UUID = Depends(get_current_user_id),
    session: AsyncSession = Depends(get_db_session),
):
    updated = await edit_channel_message(
        session,
        channel_id=channel_id,
        message_id=message_id,
        user_id=user_id,
        content=payload.content,
    )
    if not updated:
        raise HTTPException(status_code=404, detail="Message was not found or cannot be edited.")
    rows = await list_channel_messages(
        session,
        channel_id=channel_id,
        user_id=user_id,
        limit=CHANNEL_PAGE_SIZE,
    )
    row = next((item for item in rows if item["id"] == message_id), None)
    if row is None:
        raise HTTPException(status_code=404, detail="Message was not found.")
    return ChannelMessageResponse(
        id=row["id"],
        channel_id=row["channel_id"],
        sender_id=row["sender_id"],
        sender_name=row["sender_name"],
        content=row["content"],
        edited_at=row["edited_at"],
        deleted_for_everyone_at=row["deleted_for_everyone_at"],
        reply_to_id=row["reply_to_id"],
        reply_to_content=row["reply_to_content"],
        reply_to_sender_name=row["reply_to_sender_name"],
        forwarded_from_id=row["forwarded_from_id"],
        created_at=row["created_at"],
    )


@router.delete("/{channel_id}/messages/{message_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_channel_message_route(
    channel_id: UUID,
    message_id: UUID,
    for_everyone: bool = Query(default=False),
    user_id: UUID = Depends(get_current_user_id),
    session: AsyncSession = Depends(get_db_session),
):
    deleted = await delete_channel_message(
        session,
        channel_id=channel_id,
        message_id=message_id,
        user_id=user_id,
        for_everyone=for_everyone,
    )
    if not deleted:
        raise HTTPException(status_code=404, detail="Message was not found or cannot be deleted.")
