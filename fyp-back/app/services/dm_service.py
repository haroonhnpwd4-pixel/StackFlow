import logging
from pathlib import Path
from uuid import UUID, uuid4

from fastapi import HTTPException, UploadFile, status
from httpx import HTTPError
from sqlalchemy.ext.asyncio import AsyncSession
from storage3.exceptions import StorageApiError

from app.core.config import get_settings
from app.core.supabase import get_supabase_client
from app.repositories.dm import create_dm_message

logger = logging.getLogger(__name__)

ALLOWED_ATTACHMENT_EXTENSIONS = {
    ".csv",
    ".doc",
    ".docx",
    ".gif",
    ".jpeg",
    ".jpg",
    ".m4a",
    ".mp3",
    ".mp4",
    ".ogg",
    ".pdf",
    ".png",
    ".ppt",
    ".pptx",
    ".txt",
    ".wav",
    ".webm",
    ".webp",
    ".xls",
    ".xlsx",
    ".zip",
}
VOICE_EXTENSIONS = {".m4a", ".mp3", ".ogg", ".wav", ".webm"}
MAX_VOICE_SECONDS = 3600


def _safe_file_name(file_name: str) -> str:
    clean_name = Path(file_name).name
    extension = Path(clean_name).suffix.lower()
    if extension not in ALLOWED_ATTACHMENT_EXTENSIONS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Unsupported attachment type.",
        )
    return clean_name


async def upload_dm_attachment(
    session: AsyncSession,
    *,
    thread_id: UUID,
    sender_id: UUID,
    sender_name: str,
    upload_file: UploadFile,
    kind: str,
    voice_duration_seconds: int | None,
):
    settings = get_settings()
    file_name = _safe_file_name(upload_file.filename or "attachment")
    extension = Path(file_name).suffix.lower()

    if kind == "voice" and extension not in VOICE_EXTENSIONS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Voice messages must use a supported audio format.",
        )
    if kind not in {"attachment", "voice"}:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Unsupported DM media type.",
        )
    if voice_duration_seconds is not None and (
        voice_duration_seconds < 0 or voice_duration_seconds > MAX_VOICE_SECONDS
    ):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Voice duration is invalid.",
        )

    file_bytes = await upload_file.read()
    max_size = settings.max_upload_size_mb * 1024 * 1024
    if len(file_bytes) > max_size:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail=f"File size must be {settings.max_upload_size_mb} MB or less.",
        )

    storage_path = f"dm/{sender_id}/{uuid4()}-{file_name}"
    content_type = upload_file.content_type or "application/octet-stream"

    try:
        supabase = get_supabase_client(use_service_role=True)
        supabase.storage.from_(settings.supabase_storage_bucket).upload(
            storage_path,
            file_bytes,
            {"content-type": content_type, "upsert": "false"},
        )
    except (StorageApiError, HTTPError) as exc:
        logger.exception("DM attachment upload failed for thread %s", thread_id)
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Supabase Storage upload failed. Check the bucket and storage permissions.",
        ) from exc

    content = "Voice message" if kind == "voice" else f"Attachment: {file_name}"
    return await create_dm_message(
        session,
        thread_id=thread_id,
        sender_id=sender_id,
        sender_name=sender_name,
        content=content,
        attachment_name=file_name,
        attachment_type=content_type,
        attachment_size=len(file_bytes),
        attachment_path=storage_path,
        voice_duration_seconds=voice_duration_seconds if kind == "voice" else None,
    )


async def download_dm_attachment(
    *,
    attachment_path: str,
):
    settings = get_settings()
    try:
        supabase = get_supabase_client(use_service_role=True)
        file_bytes = supabase.storage.from_(settings.supabase_storage_bucket).download(
            attachment_path
        )
    except (StorageApiError, HTTPError) as exc:
        logger.exception("DM attachment download failed for object %s", attachment_path)
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Supabase Storage download failed. Check the bucket and storage permissions.",
        ) from exc

    return file_bytes


async def remove_dm_attachment_objects(attachment_paths: list[str]) -> None:
    if not attachment_paths:
        return

    settings = get_settings()
    try:
        supabase = get_supabase_client(use_service_role=True)
        supabase.storage.from_(settings.supabase_storage_bucket).remove(attachment_paths)
    except (StorageApiError, HTTPError) as exc:
        logger.exception("DM attachment cleanup failed")
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Could not remove DM attachments from storage.",
        ) from exc
