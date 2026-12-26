from uuid import UUID

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession


async def list_channels(session: AsyncSession):
    result = await session.execute(
        text(
            """
            select channels.id,
                   channels.name,
                   channels.description,
                   channels.created_by,
                   channels.created_at,
                   last_msg.content as last_message,
                   last_msg.created_at as last_message_at,
                   last_msg.sender_id as last_message_sender_id
            from public.channels
            left join lateral (
                select content, created_at, sender_id
                from public.channel_messages
                where channel_id = channels.id
                order by created_at desc, id desc
                limit 1
            ) last_msg on true
            order by channels.name
            """
        )
    )
    return result.mappings().all()


async def create_channel(
    session: AsyncSession,
    *,
    name: str,
    description: str | None,
    created_by: UUID,
):
    result = await session.execute(
        text(
            """
            with inserted_channel as (
                insert into public.channels (name, description, created_by)
                values (:name, :description, :created_by)
                returning id, name, description, created_by, created_at
            ),
            inserted_member as (
                insert into public.channel_members (channel_id, user_id)
                select id, created_by
                from inserted_channel
                returning channel_id
            )
            select id, name, description, created_by, created_at
            from inserted_channel
            """
        ),
        {"name": name, "description": description, "created_by": created_by},
    )
    await session.commit()
    return result.mappings().one()


async def list_channel_members(session: AsyncSession, *, channel_id: UUID):
    result = await session.execute(
        text(
            """
            select users.id,
                   users.name,
                   users.email,
                   case when profile_pictures.picture_data is null then null
                        else 'data:' || profile_pictures.content_type || ';base64,' ||
                             profile_pictures.picture_data
                   end as profile_picture,
                   channel_members.joined_at
            from public.channel_members
            join public.users on users.id = channel_members.user_id
            left join public.user_profile_pictures profile_pictures
              on profile_pictures.user_id = users.id
            where channel_members.channel_id = :channel_id
            order by users.name
            """
        ),
        {"channel_id": channel_id},
    )
    return result.mappings().all()


async def add_channel_member(
    session: AsyncSession,
    *,
    channel_id: UUID,
    user_id: UUID,
):
    result = await session.execute(
        text(
            """
            insert into public.channel_members (channel_id, user_id)
            select :channel_id, :user_id
            from public.channels
            where channels.id = :channel_id
            on conflict (channel_id, user_id) do nothing
            returning channel_id, user_id, joined_at
            """
        ),
        {
            "channel_id": channel_id,
            "user_id": user_id,
        },
    )
    inserted = result.mappings().first()
    if inserted is None:
        # Already a member: fetch the existing membership row.
        result = await session.execute(
            text(
                """
                select channel_id, user_id, joined_at
                from public.channel_members
                where channel_id = :channel_id and user_id = :user_id
                """
            ),
            {"channel_id": channel_id, "user_id": user_id},
        )
        inserted = result.mappings().first()

    if inserted is None:
        await session.rollback()
        return None

    await session.commit()

    # Return full member details so the route does not need a second query.
    result = await session.execute(
        text(
            """
            select users.id,
                   users.name,
                   users.email,
                   case when profile_pictures.picture_data is null then null
                        else 'data:' || profile_pictures.content_type || ';base64,' ||
                             profile_pictures.picture_data
                   end as profile_picture,
                   channel_members.joined_at
            from public.channel_members
            join public.users on users.id = channel_members.user_id
            left join public.user_profile_pictures profile_pictures
              on profile_pictures.user_id = users.id
            where channel_members.channel_id = :channel_id
              and channel_members.user_id = :user_id
            """
        ),
        {"channel_id": channel_id, "user_id": user_id},
    )
    return result.mappings().first()


async def get_channel(session: AsyncSession, channel_id: UUID):
    result = await session.execute(
        text(
            """
            select id, name, description, created_by, created_at
            from public.channels
            where id = :channel_id
            limit 1
            """
        ),
        {"channel_id": channel_id},
    )
    return result.mappings().first()


async def delete_channel(
    session: AsyncSession,
    *,
    channel_id: UUID,
    user_id: UUID,
) -> bool:
    result = await session.execute(
        text(
            """
            delete from public.channels
            where id = :channel_id and created_by = :user_id
            """
        ),
        {"channel_id": channel_id, "user_id": user_id},
    )
    await session.commit()
    return result.rowcount == 1


async def list_channel_messages(
    session: AsyncSession,
    *,
    channel_id: UUID,
    user_id: UUID,
    limit: int,
):
    result = await session.execute(
        text(
            """
            select channel_messages.id,
                   channel_messages.channel_id,
                   channel_messages.sender_id,
                   channel_messages.content,
                   channel_messages.edited_at,
                   channel_messages.deleted_for_everyone_at,
                   channel_messages.reply_to_id,
                   channel_messages.forwarded_from_id,
                   channel_messages.created_at,
                   users.name as sender_name,
                   reply_message.content as reply_to_content,
                   reply_user.name as reply_to_sender_name
            from public.channel_messages
            join public.users on users.id = channel_messages.sender_id
            left join public.channel_messages reply_message
              on reply_message.id = channel_messages.reply_to_id
            left join public.users reply_user
              on reply_user.id = reply_message.sender_id
            where channel_messages.channel_id = :channel_id
              and not exists (
                  select 1
                  from public.channel_message_visibility
                  where message_id = channel_messages.id
                    and user_id = :user_id
              )
            order by channel_messages.created_at desc, channel_messages.id desc
            limit :limit
            """
        ),
        {"channel_id": channel_id, "user_id": user_id, "limit": limit},
    )
    return list(reversed(result.mappings().all()))


async def create_channel_message(
    session: AsyncSession,
    *,
    channel_id: UUID,
    sender_id: UUID,
    content: str,
    reply_to_id: UUID | None = None,
    forwarded_from_id: UUID | None = None,
):
    result = await session.execute(
        text(
            """
            with inserted as (
                insert into public.channel_messages (
                    channel_id, sender_id, content, reply_to_id, forwarded_from_id
                )
                values (
                    :channel_id, :sender_id, :content, :reply_to_id, :forwarded_from_id
                )
                returning id, channel_id, sender_id, content, reply_to_id,
                          forwarded_from_id, edited_at, deleted_for_everyone_at, created_at
            )
            select inserted.id,
                   inserted.channel_id,
                   inserted.sender_id,
                   inserted.content,
                   inserted.reply_to_id,
                   inserted.forwarded_from_id,
                   inserted.edited_at,
                   inserted.deleted_for_everyone_at,
                   inserted.created_at,
                   users.name as sender_name,
                   reply_message.content as reply_to_content,
                   reply_user.name as reply_to_sender_name
            from inserted
            join public.users on users.id = inserted.sender_id
            left join public.channel_messages reply_message
              on reply_message.id = inserted.reply_to_id
            left join public.users reply_user
              on reply_user.id = reply_message.sender_id
            """
        ),
        {
            "channel_id": channel_id,
            "sender_id": sender_id,
            "content": content,
            "reply_to_id": reply_to_id,
            "forwarded_from_id": forwarded_from_id,
        },
    )
    await session.commit()
    return result.mappings().one()


async def edit_channel_message(
    session: AsyncSession,
    *,
    channel_id: UUID,
    message_id: UUID,
    user_id: UUID,
    content: str,
):
    result = await session.execute(
        text(
            """
            update public.channel_messages
            set content = :content, edited_at = now()
            where id = :message_id
              and channel_id = :channel_id
              and sender_id = :user_id
              and deleted_for_everyone_at is null
            returning id
            """
        ),
        {
            "channel_id": channel_id,
            "message_id": message_id,
            "user_id": user_id,
            "content": content,
        },
    )
    await session.commit()
    return result.mappings().first() is not None


async def delete_channel_message(
    session: AsyncSession,
    *,
    channel_id: UUID,
    message_id: UUID,
    user_id: UUID,
    for_everyone: bool,
) -> bool:
    if for_everyone:
        result = await session.execute(
            text(
                """
                update public.channel_messages
                set deleted_for_everyone_at = now()
                where id = :message_id
                  and channel_id = :channel_id
                  and sender_id = :user_id
                  and deleted_for_everyone_at is null
                returning id
                """
            ),
            {"channel_id": channel_id, "message_id": message_id, "user_id": user_id},
        )
        deleted = result.mappings().first() is not None
    else:
        result = await session.execute(
            text(
                """
                insert into public.channel_message_visibility (message_id, user_id)
                select id, :user_id
                from public.channel_messages
                where id = :message_id
                  and channel_id = :channel_id
                on conflict (message_id, user_id) do nothing
                returning message_id
                """
            ),
            {"channel_id": channel_id, "message_id": message_id, "user_id": user_id},
        )
        deleted = result.mappings().first() is not None
    await session.commit()
    return deleted
