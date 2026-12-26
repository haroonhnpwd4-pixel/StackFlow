from datetime import UTC, datetime
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.security import (
    create_access_token,
    create_refresh_token,
    decode_access_token,
    decode_refresh_token,
    hash_password,
    verify_password,
)
from app.repositories.users import (
    clear_password_reset_token,
    create_user,
    get_user_by_email,
    get_user_by_id,
    get_user_by_name,
    get_user_by_reset_token,
    get_user_with_password_by_id,
    update_user_name,
    update_user_password_hash,
)
from app.schemas.auth import (
    PasswordChangeRequest,
    RegisterResponse,
    TokenResponse,
    UserLoginRequest,
    UserRegisterRequest,
    UserUpdateRequest,
)


async def register_user(
    session: AsyncSession,
    payload: UserRegisterRequest,
) -> RegisterResponse:
    clean_name = payload.name.strip()
    if len(clean_name) < 2:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Name must contain at least 2 characters.",
        )

    existing_user = await get_user_by_email(session, payload.email)
    if existing_user:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A user with this email already exists.",
        )

    existing_name = await get_user_by_name(session, clean_name)
    if existing_name:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A user with that username already exists.",
        )

    try:
        user = await create_user(
            session,
            name=clean_name,
            email=str(payload.email),
            password_hash=hash_password(payload.password),
            is_verified=True,
        )
    except IntegrityError as exc:
        await session.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A user with that username or email already exists.",
        ) from exc

    access_token = create_access_token(user["id"])
    refresh_token = create_refresh_token(user["id"])

    return RegisterResponse(
        confirmation_required=False,
        access_token=access_token,
        refresh_token=refresh_token,
        user=user,
    )


async def login_user(
    session: AsyncSession,
    payload: UserLoginRequest,
) -> TokenResponse:
    identifier = payload.email.strip()
    user = (
        await get_user_by_email(session, identifier)
        if "@" in identifier
        else await get_user_by_name(session, identifier)
    )
    if not user or not verify_password(payload.password, user["password_hash"]):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid username/email or password.",
        )

    access_token = create_access_token(user["id"])
    refresh_token = create_refresh_token(user["id"])

    return TokenResponse(
        access_token=access_token,
        refresh_token=refresh_token,
        user=user,
    )


async def get_user_from_tokens(
    session: AsyncSession,
    *,
    access_token: str,
    refresh_token: str,
) -> TokenResponse:
    try:
        user_id = decode_access_token(access_token)
        user = await get_user_by_id(session, user_id)
        if not user:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Authenticated user was not found.",
            )
        return TokenResponse(
            access_token=access_token,
            refresh_token=refresh_token,
            user=user,
        )
    except HTTPException as exc:
        if exc.status_code != status.HTTP_401_UNAUTHORIZED:
            raise

    user_id = decode_refresh_token(refresh_token)
    user = await get_user_by_id(session, user_id)
    if not user:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Authenticated user was not found.",
        )

    return TokenResponse(
        access_token=create_access_token(user_id),
        refresh_token=refresh_token,
        user=user,
    )


async def resend_verification_email(session: AsyncSession, email: str):
    return {"message": "Email verification is not required."}


async def update_current_user_name(
    session: AsyncSession,
    *,
    user_id: UUID,
    payload: UserUpdateRequest,
):
    clean_name = payload.name.strip()
    if len(clean_name) < 2:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Name must contain at least 2 characters.",
        )

    existing_name = await get_user_by_name(session, clean_name)
    if existing_name and existing_name["id"] != user_id:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A user with that username already exists.",
        )

    try:
        user = await update_user_name(session, user_id=user_id, name=clean_name)
    except IntegrityError as exc:
        await session.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A user with that username already exists.",
        ) from exc
    if not user:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Authenticated user was not found.",
        )

    return user


async def change_current_user_password(
    session: AsyncSession,
    *,
    user_id: UUID,
    payload: PasswordChangeRequest,
):
    user = await get_user_with_password_by_id(session, user_id)
    if not user:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Authenticated user was not found.",
        )

    if not verify_password(payload.current_password, user["password_hash"]):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Current password is incorrect.",
        )

    await update_user_password_hash(
        session,
        user_id=user_id,
        password_hash=hash_password(payload.new_password),
    )

    return {"message": "Password updated successfully."}


async def request_password_reset(session: AsyncSession, email: str):
    return {
        "message": (
            "Password reset by email is unavailable. "
            "Contact an administrator for assistance."
        )
    }


async def reset_password(session: AsyncSession, token: str, new_password: str):
    user = await get_user_by_reset_token(session, token)
    if not user:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid or expired reset token.",
        )

    expires_at = user.get("reset_expires_at")
    if expires_at and expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=UTC)

    if expires_at and datetime.now(UTC) > expires_at:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Reset token has expired. Request a new password reset.",
        )

    await update_user_password_hash(
        session,
        user_id=user["id"],
        password_hash=hash_password(new_password),
    )
    await clear_password_reset_token(session, user_id=user["id"])

    return {"message": "Password reset successfully. You can now sign in with your new password."}
