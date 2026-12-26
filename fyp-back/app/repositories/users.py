from uuid import UUID

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession


async def get_user_by_email(session: AsyncSession, email: str):
    result = await session.execute(
        text(
            """
            select users.id, users.name, users.email, users.password_hash,
                   users.is_verified,
                   case when profile_pictures.picture_data is null then null
                        else 'data:' || profile_pictures.content_type || ';base64,' ||
                             profile_pictures.picture_data
                   end as profile_picture
            from public.users
            left join public.user_profile_pictures profile_pictures
              on profile_pictures.user_id = users.id
            where lower(users.email) = lower(:email)
            limit 1
            """
        ),
        {"email": email},
    )
    return result.mappings().first()


async def get_user_by_name(session: AsyncSession, name: str):
    result = await session.execute(
        text(
            """
            select users.id, users.name, users.email, users.password_hash,
                   users.is_verified,
                   case when profile_pictures.picture_data is null then null
                        else 'data:' || profile_pictures.content_type || ';base64,' ||
                             profile_pictures.picture_data
                   end as profile_picture
            from public.users
            left join public.user_profile_pictures profile_pictures
              on profile_pictures.user_id = users.id
            where lower(btrim(users.name)) = lower(btrim(:name))
            limit 1
            """
        ),
        {"name": name},
    )
    return result.mappings().first()


async def get_user_by_id(session: AsyncSession, user_id: UUID):
    result = await session.execute(
        text(
            """
            select users.id, users.name, users.email, users.is_verified,
                   case when profile_pictures.picture_data is null then null
                        else 'data:' || profile_pictures.content_type || ';base64,' ||
                             profile_pictures.picture_data
                   end as profile_picture
            from public.users
            left join public.user_profile_pictures profile_pictures
              on profile_pictures.user_id = users.id
            where users.id = :user_id
            limit 1
            """
        ),
        {"user_id": user_id},
    )
    return result.mappings().first()


async def get_user_with_password_by_id(session: AsyncSession, user_id: UUID):
    result = await session.execute(
        text(
            """
            select id, name, email, password_hash
            from public.users
            where id = :user_id
            limit 1
            """
        ),
        {"user_id": user_id},
    )
    return result.mappings().first()


async def create_user(
    session: AsyncSession,
    *,
    name: str,
    email: str,
    password_hash: str | None,
    user_id: UUID | None = None,
    is_verified: bool = False,
):
    result = await session.execute(
        text(
            """
            insert into public.users (id, name, email, password_hash, is_verified)
            values (
                coalesce(:user_id, gen_random_uuid()),
                :name,
                lower(:email),
                :password_hash,
                :is_verified
            )
            returning id, name, email, is_verified
            """
        ),
        {
            "name": name,
            "email": email,
            "password_hash": password_hash,
            "user_id": user_id,
            "is_verified": is_verified,
        },
    )
    await session.commit()
    return result.mappings().one()


async def save_user_profile_picture(
    session: AsyncSession,
    *,
    user_id: UUID,
    picture_data: str,
    content_type: str,
):
    await session.execute(
        text(
            """
            insert into public.user_profile_pictures (
                user_id, picture_data, content_type
            )
            values (:user_id, :picture_data, :content_type)
            on conflict (user_id)
            do update set
                picture_data = excluded.picture_data,
                content_type = excluded.content_type,
                updated_at = now()
            """
        ),
        {
            "user_id": user_id,
            "picture_data": picture_data,
            "content_type": content_type,
        },
    )
    await session.commit()


async def delete_user_profile_picture(session: AsyncSession, *, user_id: UUID):
    await session.execute(
        text(
            """
            delete from public.user_profile_pictures
            where user_id = :user_id
            """
        ),
        {"user_id": user_id},
    )
    await session.commit()


async def update_user_name(session: AsyncSession, *, user_id: UUID, name: str):
    result = await session.execute(
        text(
            """
            update public.users
            set name = :name
            where id = :user_id
            returning id, name, email
            """
        ),
        {
            "user_id": user_id,
            "name": name,
        },
    )
    await session.commit()
    return result.mappings().first()


async def update_user_password_hash(
    session: AsyncSession,
    *,
    user_id: UUID,
    password_hash: str,
):
    await session.execute(
        text(
            """
            update public.users
            set password_hash = :password_hash
            where id = :user_id
            """
        ),
        {
            "user_id": user_id,
            "password_hash": password_hash,
        },
    )
    await session.commit()


async def save_email_verification_token(
    session: AsyncSession,
    *,
    user_id: UUID,
    token: str,
    expires_at,
) -> None:
    await session.execute(
        text(
            """
            update public.users
            set verification_token = :token,
                verification_expires_at = :expires_at
            where id = :user_id
            """
        ),
        {
            "user_id": user_id,
            "token": token,
            "expires_at": expires_at,
        },
    )
    await session.commit()


async def clear_email_verification_token(session: AsyncSession, *, user_id: UUID) -> None:
    await session.execute(
        text(
            """
            update public.users
            set verification_token = NULL,
                verification_expires_at = NULL
            where id = :user_id
            """
        ),
        {"user_id": user_id},
    )
    await session.commit()


async def get_user_by_verification_token(session: AsyncSession, token: str):
    result = await session.execute(
        text(
            """
            select id, name, email, is_verified, verification_expires_at
            from public.users
            where verification_token = :token
            limit 1
            """
        ),
        {"token": token},
    )
    return result.mappings().first()


async def save_password_reset_token(
    session: AsyncSession,
    *,
    user_id: UUID,
    token: str,
    expires_at,
) -> None:
    await session.execute(
        text(
            """
            update public.users
            set reset_token = :token,
                reset_expires_at = :expires_at
            where id = :user_id
            """
        ),
        {
            "user_id": user_id,
            "token": token,
            "expires_at": expires_at,
        },
    )
    await session.commit()


async def clear_password_reset_token(session: AsyncSession, *, user_id: UUID) -> None:
    await session.execute(
        text(
            """
            update public.users
            set reset_token = NULL,
                reset_expires_at = NULL
            where id = :user_id
            """
        ),
        {"user_id": user_id},
    )
    await session.commit()


async def get_user_by_reset_token(session: AsyncSession, token: str):
    result = await session.execute(
        text(
            """
            select id, name, email, reset_expires_at
            from public.users
            where reset_token = :token
            limit 1
            """
        ),
        {"token": token},
    )
    return result.mappings().first()
