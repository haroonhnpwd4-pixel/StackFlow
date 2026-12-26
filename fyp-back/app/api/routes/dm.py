from uuid import UUID

from urllib.parse import quote

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile, status
from fastapi.responses import StreamingResponse
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.dependencies import get_current_user_id
from app.core.database import get_db_session, get_dm_db_session
from app.repositories.dm import (
    create_dm_message,
    delete_dm_message,
    edit_dm_message,
    create_or_get_dm_thread,
    delete_dm_thread,
    get_dm_thread_for_user,
    get_dm_message_for_user,
    list_available_users,
    list_dm_messages,
    list_dm_threads,
)
from app.services.dm_service import (
    download_dm_attachment,
    upload_dm_attachment,
)
from app.repositories.users import get_user_by_id
from app.schemas.dm import (
    CreateDmThreadRequest,
    CreateDmThreadResponse,
    DmMessageResponse,
    DmThreadListItem,
    DmUserResponse,
    EditDmMessageRequest,
    SendDmMessageRequest,
)

router = APIRouter(prefix="/dm", tags=["Direct Messages"])

DM_PAGE_SIZE = 50
MAX_USERS_PER_SEARCH = 25


def _dm_message_response(row) -> DmMessageResponse:
    return DmMessageResponse(
        id=row["id"],
        thread_id=row["thread_id"],
        sender_id=row["sender_id"],
        sender_name=row["sender_name"],
        content=row["content"],
        attachment_name=row["attachment_name"],
        attachment_type=row["attachment_type"],
        attachment_size=row["attachment_size"],
        voice_duration_seconds=row["voice_duration_seconds"],
        edited_at=row["edited_at"],
        deleted_for_everyone_at=row["deleted_for_everyone_at"],
        reply_to_id=row["reply_to_id"],
        reply_to_content=row["reply_to_content"],
        reply_to_sender_name=row["reply_to_sender_name"],
        forwarded_from_id=row["forwarded_from_id"],
        created_at=row["created_at"],
    )


def _dm_thread_list_item(row) -> DmThreadListItem:
    return DmThreadListItem(
        id=row["id"],
        other_user_id=row["other_user_id"],
        other_user_name=row["other_user_name"],
        other_user_email=row["other_user_email"],
        other_user_profile_picture=row["other_user_profile_picture"],
        last_message=row["last_message"],
        last_message_at=row["last_message_at"],
        last_message_sender_id=row["last_message_sender_id"],
        unread_count=0,
    )


@router.get("/users", response_model=list[DmUserResponse])
async def search_users(
    q: str | None = Query(default=None, description="Name or email to search for."),
    include_self: bool = Query(default=False),
    limit: int = Query(default=MAX_USERS_PER_SEARCH, ge=1, le=1000),
    user_id: UUID = Depends(get_current_user_id),
    session: AsyncSession = Depends(get_db_session),
):
    rows = await list_available_users(
        session,
        query=q,
        exclude_user_id=None if include_self else user_id,
        limit=limit,
    )

    return [
        DmUserResponse(
            id=user["id"],
            name=user["name"],
            email=user["email"],
            profile_picture=user["profile_picture"],
        )
        for user in rows
    ]


@router.post("/threads", response_model=CreateDmThreadResponse, status_code=status.HTTP_201_CREATED)
async def create_dm_thread(
    payload: CreateDmThreadRequest,
    user_id: UUID = Depends(get_current_user_id),
    session: AsyncSession = Depends(get_db_session),
):
    if payload.user_id == user_id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="You cannot create a direct message thread with yourself.",
        )

    other_user = await get_user_by_id(session, payload.user_id)
    if other_user is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="User was not found.",
        )

    thread = await create_or_get_dm_thread(
        session,
        user_id=user_id,
        other_user_id=payload.user_id,
    )
    return CreateDmThreadResponse(
        id=thread["id"],
        user_id=payload.user_id,
        created_at=thread["created_at"],
    )


@router.get("/threads", response_model=list[DmThreadListItem])
async def get_dm_threads(
    user_id: UUID = Depends(get_current_user_id),
    session: AsyncSession = Depends(get_db_session),
):
    rows = await list_dm_threads(session, user_id=user_id)
    return [_dm_thread_list_item(row) for row in rows]


@router.delete("/threads/{thread_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_dm_thread_route(
    thread_id: UUID,
    user_id: UUID = Depends(get_current_user_id),
    session: AsyncSession = Depends(get_db_session),
):
    deleted = await delete_dm_thread(session, thread_id=thread_id, user_id=user_id)
    if not deleted:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Dm thread was not found.",
        )


@router.get("/threads/{thread_id}/messages", response_model=list[DmMessageResponse])
async def get_dm_messages(
    thread_id: UUID,
    before_id: UUID | None = Query(default=None),
    user_id: UUID = Depends(get_current_user_id),
    session: AsyncSession = Depends(get_db_session),
    dm_session: AsyncSession = Depends(get_dm_db_session),
):
    thread = await get_dm_thread_for_user(session, thread_id=thread_id, user_id=user_id)
    if thread is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Dm thread was not found.",
        )

    rows = await list_dm_messages(
        dm_session,
        thread_id=thread_id,
        before_id=before_id,
        user_id=user_id,
        limit=DM_PAGE_SIZE,
    )
    return [_dm_message_response(row) for row in rows]


@router.post(
    "/threads/{thread_id}/messages",
    response_model=DmMessageResponse,
    status_code=status.HTTP_201_CREATED,
)
async def send_dm_message(
    thread_id: UUID,
    payload: SendDmMessageRequest,
    user_id: UUID = Depends(get_current_user_id),
    session: AsyncSession = Depends(get_db_session),
    dm_session: AsyncSession = Depends(get_dm_db_session),
):
    thread = await get_dm_thread_for_user(session, thread_id=thread_id, user_id=user_id)
    if thread is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Dm thread was not found.",
        )

    sender = await get_user_by_id(session, user_id)
    if sender is None:
        raise HTTPException(status_code=404, detail="Authenticated user was not found.")

    return _dm_message_response(
        await create_dm_message(
            dm_session,
            thread_id=thread_id,
            sender_id=user_id,
            sender_name=sender["name"],
            content=payload.content,
            reply_to_id=payload.reply_to_id,
            forwarded_from_id=payload.forwarded_from_id,
        )
    )


@router.patch("/threads/{thread_id}/messages/{message_id}", response_model=DmMessageResponse)
async def edit_dm_message_route(
    thread_id: UUID,
    message_id: UUID,
    payload: EditDmMessageRequest,
    user_id: UUID = Depends(get_current_user_id),
    session: AsyncSession = Depends(get_db_session),
    dm_session: AsyncSession = Depends(get_dm_db_session),
):
    thread = await get_dm_thread_for_user(session, thread_id=thread_id, user_id=user_id)
    if thread is None:
        raise HTTPException(status_code=404, detail="Dm thread was not found.")

    updated = await edit_dm_message(
        dm_session,
        thread_id=thread_id,
        message_id=message_id,
        user_id=user_id,
        content=payload.content,
    )
    if not updated:
        raise HTTPException(status_code=404, detail="Message was not found or cannot be edited.")
    rows = await list_dm_messages(
        dm_session,
        thread_id=thread_id,
        before_id=None,
        user_id=user_id,
        limit=DM_PAGE_SIZE,
    )
    row = next((item for item in rows if item["id"] == message_id), None)
    if row is None:
        raise HTTPException(status_code=404, detail="Message was not found.")
    return _dm_message_response(row)


@router.delete("/threads/{thread_id}/messages/{message_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_dm_message_route(
    thread_id: UUID,
    message_id: UUID,
    for_everyone: bool = Query(default=False),
    user_id: UUID = Depends(get_current_user_id),
    session: AsyncSession = Depends(get_db_session),
    dm_session: AsyncSession = Depends(get_dm_db_session),
):
    thread = await get_dm_thread_for_user(session, thread_id=thread_id, user_id=user_id)
    if thread is None:
        raise HTTPException(status_code=404, detail="Dm thread was not found.")

    deleted = await delete_dm_message(
        dm_session,
        thread_id=thread_id,
        message_id=message_id,
        user_id=user_id,
        for_everyone=for_everyone,
    )
    if not deleted:
        raise HTTPException(status_code=404, detail="Message was not found or cannot be deleted.")


@router.post(
    "/threads/{thread_id}/attachments",
    response_model=DmMessageResponse,
    status_code=status.HTTP_201_CREATED,
)
async def send_dm_attachment(
    thread_id: UUID,
    file: UploadFile = File(...),
    kind: str = Form(default="attachment"),
    voice_duration_seconds: int | None = Form(default=None, ge=0),
    user_id: UUID = Depends(get_current_user_id),
    session: AsyncSession = Depends(get_db_session),
    dm_session: AsyncSession = Depends(get_dm_db_session),
):
    thread = await get_dm_thread_for_user(session, thread_id=thread_id, user_id=user_id)
    if thread is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Dm thread was not found.",
        )

    sender = await get_user_by_id(session, user_id)
    if sender is None:
        raise HTTPException(status_code=404, detail="Authenticated user was not found.")

    return _dm_message_response(
        await upload_dm_attachment(
            dm_session,
            thread_id=thread_id,
            sender_id=user_id,
            sender_name=sender["name"],
            upload_file=file,
            kind=kind,
            voice_duration_seconds=voice_duration_seconds,
        )
    )


@router.get("/threads/{thread_id}/messages/{message_id}/attachment")
async def download_dm_attachment_file(
    thread_id: UUID,
    message_id: UUID,
    user_id: UUID = Depends(get_current_user_id),
    session: AsyncSession = Depends(get_db_session),
    dm_session: AsyncSession = Depends(get_dm_db_session),
):
    thread = await get_dm_thread_for_user(session, thread_id=thread_id, user_id=user_id)
    if thread is None:
        raise HTTPException(status_code=404, detail="Dm thread was not found.")

    message = await get_dm_message_for_user(
        dm_session,
        thread_id=thread_id,
        message_id=message_id,
    )
    if message is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="DM attachment was not found.",
        )

    file_bytes = await download_dm_attachment(attachment_path=message["attachment_path"])
    encoded_name = quote(message["attachment_name"])
    return StreamingResponse(
        iter([file_bytes]),
        media_type=message["attachment_type"] or "application/octet-stream",
        headers={
            "Content-Disposition": f"attachment; filename*=UTF-8''{encoded_name}",
        },
    )