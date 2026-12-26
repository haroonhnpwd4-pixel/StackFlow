from base64 import b64encode

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, status
from fastapi.security import HTTPAuthorizationCredentials
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.security import bearer_scheme, decode_access_token
from app.core.database import get_db_session
from app.repositories.users import (
    delete_user_profile_picture,
    get_user_by_id,
    save_user_profile_picture,
)
from app.schemas.auth import (
    ForgotPasswordRequest,
    MessageResponse,
    PasswordChangeRequest,
    ProfilePictureResponse,
    RegisterResponse,
    ResetPasswordRequest,
    SessionRequest,
    TokenResponse,
    UserLoginRequest,
    UserRegisterRequest,
    UserUpdateRequest,
    UserResponse,
    VerifyEmailRequest,
)
from app.services.auth_service import (
    change_current_user_password,
    get_user_from_tokens,
    login_user,
    register_user,
    request_password_reset,
    resend_verification_email,
    update_current_user_name,
)
from app.services.supabase_auth_service import (
    reset_password,
)

router = APIRouter(prefix="/auth", tags=["Authentication"])


@router.post("/register", response_model=RegisterResponse, status_code=status.HTTP_201_CREATED)
async def register(
    payload: UserRegisterRequest,
    session: AsyncSession = Depends(get_db_session),
) -> RegisterResponse:
    return await register_user(session, payload)


@router.post("/login", response_model=TokenResponse)
async def login(
    payload: UserLoginRequest,
    session: AsyncSession = Depends(get_db_session),
) -> TokenResponse:
    return await login_user(session, payload)


@router.post("/session", response_model=TokenResponse)
async def create_session(
    payload: SessionRequest,
    session: AsyncSession = Depends(get_db_session),
):
    return await get_user_from_tokens(
        session,
        access_token=payload.access_token,
        refresh_token=payload.refresh_token,
    )


@router.post("/resend-verification", response_model=MessageResponse)
async def resend_verification(
    payload: ForgotPasswordRequest,
    session: AsyncSession = Depends(get_db_session),
):
    return await resend_verification_email(session, str(payload.email))


@router.get("/me", response_model=UserResponse)
async def get_current_user(
    credentials: HTTPAuthorizationCredentials = Depends(bearer_scheme),
    session: AsyncSession = Depends(get_db_session),
):
    user_id = decode_access_token(credentials.credentials)
    user = await get_user_by_id(session, user_id)

    if not user:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Authenticated user was not found.",
        )

    return user


@router.patch("/me", response_model=UserResponse)
async def update_current_user(
    payload: UserUpdateRequest,
    credentials: HTTPAuthorizationCredentials = Depends(bearer_scheme),
    session: AsyncSession = Depends(get_db_session),
):
    user_id = decode_access_token(credentials.credentials)
    return await update_current_user_name(session, user_id=user_id, payload=payload)


@router.post("/me/profile-picture", response_model=ProfilePictureResponse)
async def update_profile_picture(
    file: UploadFile = File(...),
    credentials: HTTPAuthorizationCredentials = Depends(bearer_scheme),
    session: AsyncSession = Depends(get_db_session),
):
    if not (file.content_type or "").startswith("image/"):
        raise HTTPException(status_code=400, detail="Profile picture must be an image.")

    picture_bytes = await file.read()
    if not picture_bytes:
        raise HTTPException(status_code=400, detail="Profile picture is empty.")
    if len(picture_bytes) > 5 * 1024 * 1024:
        raise HTTPException(status_code=413, detail="Profile picture is too large.")

    user_id = decode_access_token(credentials.credentials)
    await save_user_profile_picture(
        session,
        user_id=user_id,
        picture_data=b64encode(picture_bytes).decode("ascii"),
        content_type=file.content_type or "image/jpeg",
    )
    return ProfilePictureResponse(
        profile_picture=f"data:{file.content_type};base64,{b64encode(picture_bytes).decode('ascii')}"
    )


@router.delete("/me/profile-picture", response_model=ProfilePictureResponse)
async def remove_profile_picture(
    credentials: HTTPAuthorizationCredentials = Depends(bearer_scheme),
    session: AsyncSession = Depends(get_db_session),
):
    user_id = decode_access_token(credentials.credentials)
    await delete_user_profile_picture(session, user_id=user_id)
    return ProfilePictureResponse(profile_picture=None)


@router.post("/change-password", response_model=MessageResponse)
async def change_password(
    payload: PasswordChangeRequest,
    credentials: HTTPAuthorizationCredentials = Depends(bearer_scheme),
    session: AsyncSession = Depends(get_db_session),
):
    user_id = decode_access_token(credentials.credentials)
    return await change_current_user_password(
        session,
        user_id=user_id,
        payload=payload,
    )


@router.post("/forgot-password", response_model=MessageResponse)
async def forgot_password(
    payload: ForgotPasswordRequest,
    session: AsyncSession = Depends(get_db_session),
):
    return await request_password_reset(session, str(payload.email))


@router.post("/reset-password", response_model=MessageResponse)
async def reset_password_endpoint(
    payload: ResetPasswordRequest,
    credentials: HTTPAuthorizationCredentials = Depends(bearer_scheme),
    session: AsyncSession = Depends(get_db_session),
):
    return await reset_password(
        session,
        access_token=credentials.credentials,
        refresh_token=payload.refresh_token,
        new_password=payload.new_password,
    )
