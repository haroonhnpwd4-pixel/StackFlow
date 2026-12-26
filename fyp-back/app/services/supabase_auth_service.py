from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession
from supabase_auth.errors import AuthError

from app.core.config import get_settings
from app.core.supabase import get_supabase_client
from app.repositories.users import (
    create_user,
    get_user_by_email,
    get_user_by_id,
)
from app.schemas.auth import (
    MessageResponse,
    PasswordChangeRequest,
    RegisterResponse,
    TokenResponse,
    UserLoginRequest,
    UserRegisterRequest,
    UserUpdateRequest,
)


def _auth_error(exc: AuthError, default_status: int = 401) -> HTTPException:
    error_status = getattr(exc, "status", None)
    if not isinstance(error_status, int):
        error_status = default_status
    if error_status == status.HTTP_429_TOO_MANY_REQUESTS:
        return HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Email rate limit exceeded. Please wait before trying again.",
        )
    if error_status >= 500:
        return HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Email authentication is temporarily unavailable.",
        )
    return HTTPException(
        status_code=default_status,
        detail=getattr(exc, "message", "Authentication failed."),
    )


async def register_user(
    session: AsyncSession,
    payload: UserRegisterRequest,
) -> RegisterResponse:
    existing_user = await get_user_by_email(session, str(payload.email))
    if existing_user:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A user with this email already exists.",
        )

    settings = get_settings()
    auth = get_supabase_client().auth
    try:
        response = auth.sign_up(
            {
                "email": str(payload.email).lower(),
                "password": payload.password,
                "options": {
                    "email_redirect_to": settings.frontend_url,
                    "data": {"name": payload.name},
                },
            }
        )
    except AuthError as exc:
        raise _auth_error(exc, status.HTTP_400_BAD_REQUEST) from exc

    if not response.user:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Supabase did not return a user.",
        )

    user_id = UUID(str(response.user.id))
    public_user = await create_user(
        session,
        user_id=user_id,
        name=payload.name,
        email=str(payload.email),
        password_hash=None,
        is_verified=bool(response.user.email_confirmed_at),
    )

    if not response.session:
        return RegisterResponse(confirmation_required=True)

    return RegisterResponse(
        confirmation_required=False,
        access_token=response.session.access_token,
        refresh_token=response.session.refresh_token,
        user=public_user,
    )


async def login_user(
    session: AsyncSession,
    payload: UserLoginRequest,
) -> TokenResponse:
    auth = get_supabase_client().auth
    try:
        response = auth.sign_in_with_password(
            {
                "email": str(payload.email).lower(),
                "password": payload.password,
            }
        )
    except AuthError as exc:
        error_code = getattr(exc, "code", None)
        error_status = status.HTTP_403_FORBIDDEN if error_code == "email_not_confirmed" else status.HTTP_401_UNAUTHORIZED
        raise _auth_error(exc, error_status) from exc

    if not response.session or not response.user:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Supabase did not return a complete session.",
        )

    public_user = await get_user_by_email(session, str(payload.email))
    if not public_user:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Authenticated user was not found.",
        )

    return TokenResponse(
        access_token=response.session.access_token,
        refresh_token=response.session.refresh_token,
        user=public_user,
    )


async def get_user_from_tokens(
    session: AsyncSession,
    *,
    access_token: str,
    refresh_token: str,
) -> TokenResponse:
    auth = get_supabase_client().auth
    try:
        verified = auth.get_user(access_token)
        verified_user = verified.user if verified else None
    except AuthError as exc:
        if getattr(exc, "status", 0) >= 500:
            raise _auth_error(exc) from exc
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="The email confirmation link is invalid or has expired.",
        ) from exc

    if not verified_user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="The email confirmation link is invalid or has expired.",
        )

    try:
        refreshed = auth.refresh_session(refresh_token)
    except AuthError as exc:
        raise _auth_error(exc) from exc

    if not refreshed.session or not refreshed.user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="The email confirmation link is invalid or has expired.",
        )

    if str(verified_user.id) != str(refreshed.user.id):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="The email confirmation link is invalid or has expired.",
        )

    public_user = await get_user_by_id(session, UUID(str(refreshed.user.id)))
    if not public_user:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Authenticated user was not found.",
        )

    return TokenResponse(
        access_token=refreshed.session.access_token,
        refresh_token=refreshed.session.refresh_token,
        user=public_user,
    )


async def resend_verification_email(
    session: AsyncSession,
    email: str,
) -> MessageResponse:
    settings = get_settings()
    auth = get_supabase_client().auth
    try:
        auth.resend(
            {
                "type": "signup",
                "email": email.lower(),
                "options": {"email_redirect_to": settings.frontend_url},
            }
        )
    except AuthError as exc:
        if getattr(exc, "status", 0) >= 500:
            raise _auth_error(exc) from exc

    return MessageResponse(
        message="If this email is registered, a verification email was sent."
    )


async def update_current_user_name(
    session: AsyncSession,
    *,
    user_id: UUID,
    payload: UserUpdateRequest,
):
    from app.repositories.users import update_user_name

    user = await update_user_name(session, user_id=user_id, name=payload.name)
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
) -> MessageResponse:
    public_user = await get_user_by_id(session, user_id)
    if not public_user:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Authenticated user was not found.",
        )

    auth = get_supabase_client().auth
    try:
        auth.sign_in_with_password(
            {
                "email": str(public_user["email"]).lower(),
                "password": payload.current_password,
            }
        )
    except AuthError as exc:
        raise _auth_error(exc, status.HTTP_400_BAD_REQUEST) from exc

    try:
        auth.update_user({"password": payload.new_password})
    except AuthError as exc:
        raise _auth_error(exc, status.HTTP_400_BAD_REQUEST) from exc

    return MessageResponse(message="Password updated successfully.")


async def request_password_reset(
    session: AsyncSession,
    email: str,
) -> MessageResponse:
    settings = get_settings()
    auth = get_supabase_client().auth
    try:
        auth.reset_password_for_email(
            email.lower(),
            {"redirect_to": f"{settings.frontend_url}/reset-password"},
        )
    except AuthError as exc:
        if getattr(exc, "status", 0) >= 500:
            raise _auth_error(exc) from exc

    return MessageResponse(
        message="If this email is registered, a password reset link has been sent. Check your inbox."
    )


async def reset_password(
    session: AsyncSession,
    *,
    access_token: str,
    refresh_token: str,
    new_password: str,
) -> MessageResponse:
    auth = get_supabase_client().auth
    try:
        auth.set_session(access_token, refresh_token)
        auth.update_user({"password": new_password})
    except AuthError as exc:
        raise _auth_error(exc, status.HTTP_401_UNAUTHORIZED) from exc

    return MessageResponse(
        message="Password reset successfully. You can now sign in with your new password."
    )
