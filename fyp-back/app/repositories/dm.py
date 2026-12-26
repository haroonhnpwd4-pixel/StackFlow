from uuid import UUID

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession


async def list_available_users(
    session: AsyncSession,
    *,
    query: str | None,
    exclude_user_id: UUID | None,
    limit: int,
):
    pattern = f"%{query.strip()}%"

    result = await session.execute(
        text(
            """
            select users.id, users.name, users.email,
                   null as profile_picture
            from public.users
            where (
                    cast(:exclude_user_id as uuid) is null
                    or users.id <> cast(:exclude_user_id as uuid)
                  )
              and (
                    :query = ''
                    or users.name ilike :pattern
                    or lower(users.email) like lower(:pattern)
                  )
            order by
                case when users.name ilike :query then 0 else 1 end,
                users.name
            limit :limit
            """
        ),
        {
            "query": (query or "").strip(),
            "pattern": pattern,
            "exclude_user_id": exclude_user_id,
            "limit": limit,
        },
    )
    return result.mappings().all()


async def create_or_get_dm_thread(
    session: AsyncSession,
    *,
    user_id: UUID,
    other_user_id: UUID,
):
    result = await session.execute(
        text(
            """
            insert into public.dm_threads (user_a, user_b)
            values (:user_a, :user_b)
            on conflict (least(user_a, user_b), greatest(user_a, user_b))
            do nothing
            returning id, user_a, user_b, created_at
            """,
        ),
        {
            "user_a": min(user_id, other_user_id),
            "user_b": max(user_id, other_user_id),
        },
    )
    thread = result.mappings().first()

    if thread is None:
        result = await session.execute(
            text(
                """
                select id, user_a, user_b, created_at
                from public.dm_threads
                where (user_a = :user_a and user_b = :user_b)
                   or (user_a = :user_b and user_b = :user_a)
                limit 1
                """
            ),
            {
                "user_a": min(user_id, other_user_id),
                "user_b": max(user_id, other_user_id),
            },
        )
        thread = result.mappings().first()

    await session.execute(
        text(
            """
            insert into public.dm_thread_visibility (thread_id, user_id, hidden_at)
            values (:thread_id, :user_id, null)
            on conflict (thread_id, user_id)
            do update set hidden_at = null
            """
        ),
        {"thread_id": thread["id"], "user_id": user_id},
    )
    await session.execute(
        text(
            """
            insert into public.dm_thread_visibility (thread_id, user_id, hidden_at)
            values (:thread_id, :other_user_id, null)
            on conflict (thread_id, user_id)
            do nothing
            """
        ),
        {"thread_id": thread["id"], "other_user_id": other_user_id},
    )
    await session.commit()
    return thread


async def list_dm_threads(session: AsyncSession, user_id: UUID):
    result = await session.execute(
        text(
            """
            with my_threads as (
                select t.id,
                       t.user_a,
                       t.user_b,
                       t.created_at as thread_created_at
                from public.dm_threads t
                where t.user_a = :user_id or t.user_b = :user_id
            )
            select my_threads.id,
                   case when my_threads.user_a = :user_id
                        then my_threads.user_b
                        else my_threads.user_a
                   end as other_user_id,
                   other_user.name as other_user_name,
                   other_user.email as other_user_email,
                   case when profile_pictures.picture_data is null then null
                        else 'data:' || profile_pictures.content_type || ';base64,' ||
                             profile_pictures.picture_data
                   end as other_user_profile_picture,
                   (select dm_messages.content
                    from public.dm_messages
                    where dm_messages.thread_id = my_threads.id
                    order by dm_messages.created_at desc, dm_messages.id desc
                    limit 1) as last_message,
                   (select dm_messages.created_at
                    from public.dm_messages
                    where dm_messages.thread_id = my_threads.id
                    order by dm_messages.created_at desc, dm_messages.id desc
                    limit 1) as last_message_at,
                   (select dm_messages.sender_id
                    from public.dm_messages
                    where dm_messages.thread_id = my_threads.id
                    order by dm_messages.created_at desc, dm_messages.id desc
                    limit 1) as last_message_sender_id
            from my_threads
            left join public.dm_thread_visibility thread_visibility
              on thread_visibility.thread_id = my_threads.id
             and thread_visibility.user_id = :user_id
            join public.users other_user on other_user.id = case when my_threads.user_a = :user_id
                                                                  then my_threads.user_b
                                                                  else my_threads.user_a
                                                             end
            left join public.user_profile_pictures profile_pictures
              on profile_pictures.user_id = other_user.id
            where thread_visibility.hidden_at is null
            order by case
                       when exists (select 1 from public.dm_messages
                                    where dm_messages.thread_id = my_threads.id
                                      and dm_messages.sender_id <> :user_id)
                        then coalesce((select dm_messages.created_at
                                      from public.dm_messages
                                      where dm_messages.thread_id = my_threads.id
                                      order by dm_messages.created_at desc, dm_messages.id desc
                                      limit 1), my_threads.thread_created_at)
                       else my_threads.thread_created_at
                     end desc
            """
        ),
        {"user_id": user_id},
    )
    return result.mappings().all()


async def get_dm_thread_for_user(session: AsyncSession, *, thread_id: UUID, user_id: UUID):
    result = await session.execute(
        text(
            """
            select id, user_a, user_b, created_at
            from public.dm_threads
            where id = :thread_id
              and (user_a = :user_id or user_b = :user_id)
              and not exists (
                  select 1
                  from public.dm_thread_visibility
                  where thread_id = :thread_id
                    and user_id = :user_id
                    and hidden_at is not null
              )
            limit 1
            """
        ),
        {"thread_id": thread_id, "user_id": user_id},
    )
    return result.mappings().first()


async def delete_dm_thread(
    session: AsyncSession,
    *,
    thread_id: UUID,
    user_id: UUID,
) -> bool:
    result = await session.execute(
        text(
            """
            insert into public.dm_thread_visibility (thread_id, user_id, hidden_at)
            select id, :user_id, now()
            from public.dm_threads
            where id = :thread_id
              and (user_a = :user_id or user_b = :user_id)
            on conflict (thread_id, user_id)
            do update set hidden_at = now()
            returning thread_id
            """
        ),
        {"thread_id": thread_id, "user_id": user_id},
    )
    await session.commit()
    return result.mappings().first() is not None


async def get_dm_attachment_paths(
    session: AsyncSession,
    *,
    thread_id: UUID,
    user_id: UUID,
) -> list[str]:
    result = await session.execute(
        text(
            """
            select dm_messages.attachment_path
            from public.dm_messages
            where dm_messages.thread_id = :thread_id
              and dm_messages.attachment_path is not null
            """
        ),
        {"thread_id": thread_id},
    )
    return [row["attachment_path"] for row in result.mappings().all()]


async def list_dm_messages(
    session: AsyncSession,
    *,
    thread_id: UUID,
    before_id: UUID | None,
    user_id: UUID,
    limit: int,
):
    if before_id is None:
        result = await session.execute(
            text(
                """
                select dm_messages.id,
                       dm_messages.thread_id,
                       dm_messages.sender_id,
                       dm_messages.content,
                       dm_messages.attachment_name,
                       dm_messages.attachment_type,
                       dm_messages.attachment_size,
                       dm_messages.attachment_path,
                       dm_messages.voice_duration_seconds,
                       dm_messages.edited_at,
                       dm_messages.deleted_for_everyone_at,
                       dm_messages.reply_to_id,
                       dm_messages.forwarded_from_id,
                       dm_messages.created_at,
                       dm_messages.sender_name,
                       dm_messages.reply_to_content,
                       dm_messages.reply_to_sender_name
                from public.dm_messages
                where dm_messages.thread_id = :thread_id
                  and not exists (
                      select 1
                      from public.dm_message_visibility
                      where message_id = dm_messages.id
                        and user_id = :user_id
                  )
                order by dm_messages.created_at desc, dm_messages.id desc
                limit :limit
                """
            ),
            {"thread_id": thread_id, "user_id": user_id, "limit": limit},
        )
        rows = list(reversed(result.mappings().all()))
    else:
        result = await session.execute(
            text(
                """
                select dm_messages.id,
                       dm_messages.thread_id,
                       dm_messages.sender_id,
                       dm_messages.content,
                       dm_messages.attachment_name,
                       dm_messages.attachment_type,
                       dm_messages.attachment_size,
                       dm_messages.attachment_path,
                       dm_messages.voice_duration_seconds,
                       dm_messages.edited_at,
                       dm_messages.deleted_for_everyone_at,
                       dm_messages.reply_to_id,
                       dm_messages.forwarded_from_id,
                       dm_messages.created_at,
                       dm_messages.sender_name,
                       dm_messages.reply_to_content,
                       dm_messages.reply_to_sender_name
                from public.dm_messages
                where dm_messages.thread_id = :thread_id
                  and not exists (
                      select 1
                      from public.dm_message_visibility
                      where message_id = dm_messages.id
                        and user_id = :user_id
                  )
                  and (dm_messages.created_at, dm_messages.id) < (
                      select dm_messages.created_at, dm_messages.id
                      from public.dm_messages
                      where dm_messages.id = :before_id
                        and dm_messages.thread_id = :thread_id
                      limit 1
                  )
                order by dm_messages.created_at desc, dm_messages.id desc
                limit :limit
                """
            ),
            {
                "thread_id": thread_id,
                "before_id": before_id,
                "user_id": user_id,
                "limit": limit,
            },
        )
        rows = list(reversed(result.mappings().all()))

    return rows


async def create_dm_message(
    session: AsyncSession,
    *,
    thread_id: UUID,
    sender_id: UUID,
    sender_name: str,
    content: str,
    attachment_name: str | None = None,
    attachment_type: str | None = None,
    attachment_size: int | None = None,
    attachment_path: str | None = None,
    voice_duration_seconds: int | None = None,
    reply_to_id: UUID | None = None,
    forwarded_from_id: UUID | None = None,
):
    result = await session.execute(
        text(
            """
            with reply as (
                select content as reply_to_content,
                       sender_name as reply_to_sender_name
                from public.dm_messages
                where id = :reply_to_id
                limit 1
            ),
            inserted as (
                insert into public.dm_messages (
                    thread_id,
                    sender_id,
                    sender_name,
                    content,
                    attachment_name,
                    attachment_type,
                    attachment_size,
                    attachment_path,
                    voice_duration_seconds
                    , reply_to_id
                    , reply_to_content
                    , reply_to_sender_name
                    , forwarded_from_id
                )
                values (
                    :thread_id,
                    :sender_id,
                    :sender_name,
                    :content,
                    :attachment_name,
                    :attachment_type,
                    :attachment_size,
                    :attachment_path,
                    :voice_duration_seconds
                    , :reply_to_id
                    , (select reply_to_content from reply)
                    , (select reply_to_sender_name from reply)
                    , :forwarded_from_id
                )
                returning id, thread_id, sender_id, sender_name, content, attachment_name,
                          attachment_type, attachment_size, attachment_path,
                          voice_duration_seconds, reply_to_id, reply_to_content,
                          reply_to_sender_name, forwarded_from_id,
                          edited_at, deleted_for_everyone_at, created_at
            )
            select inserted.id,
                   inserted.thread_id,
                   inserted.sender_id,
                   inserted.content,
                   inserted.attachment_name,
                   inserted.attachment_type,
                   inserted.attachment_size,
                   inserted.attachment_path,
                   inserted.voice_duration_seconds,
                   inserted.reply_to_id,
                   inserted.reply_to_content,
                   inserted.reply_to_sender_name,
                   inserted.forwarded_from_id,
                   inserted.edited_at,
                   inserted.deleted_for_everyone_at,
                   inserted.created_at,
                   inserted.sender_name
            from inserted
            """
        ),
        {
            "thread_id": thread_id,
            "sender_id": sender_id,
            "sender_name": sender_name,
            "content": content,
            "attachment_name": attachment_name,
            "attachment_type": attachment_type,
            "attachment_size": attachment_size,
            "attachment_path": attachment_path,
            "voice_duration_seconds": voice_duration_seconds,
            "reply_to_id": reply_to_id,
            "forwarded_from_id": forwarded_from_id,
        },
    )
    await session.commit()
    return result.mappings().one()


async def edit_dm_message(
    session: AsyncSession,
    *,
    thread_id: UUID,
    message_id: UUID,
    user_id: UUID,
    content: str,
):
    result = await session.execute(
        text(
            """
            update public.dm_messages
            set content = :content, edited_at = now()
            where id = :message_id
              and thread_id = :thread_id
              and sender_id = :user_id
              and deleted_for_everyone_at is null
            returning id
            """
        ),
        {
            "thread_id": thread_id,
            "message_id": message_id,
            "user_id": user_id,
            "content": content,
        },
    )
    await session.commit()
    return result.mappings().first() is not None


async def delete_dm_message(
    session: AsyncSession,
    *,
    thread_id: UUID,
    message_id: UUID,
    user_id: UUID,
    for_everyone: bool,
) -> bool:
    if for_everyone:
        result = await session.execute(
            text(
                """
                update public.dm_messages
                set deleted_for_everyone_at = now()
                where id = :message_id
                  and thread_id = :thread_id
                  and sender_id = :user_id
                  and deleted_for_everyone_at is null
                returning id
                """
            ),
            {"thread_id": thread_id, "message_id": message_id, "user_id": user_id},
        )
        deleted = result.mappings().first() is not None
    else:
        result = await session.execute(
            text(
                """
                insert into public.dm_message_visibility (message_id, user_id)
                select id, :user_id
                from public.dm_messages
                where id = :message_id
                  and thread_id = :thread_id
                on conflict (message_id, user_id) do nothing
                returning message_id
                """
            ),
            {"thread_id": thread_id, "message_id": message_id, "user_id": user_id},
        )
        deleted = result.mappings().first() is not None
    await session.commit()
    return deleted


async def get_dm_message_for_user(
    session: AsyncSession,
    *,
    thread_id: UUID,
    message_id: UUID,
):
    result = await session.execute(
        text(
            """
            select dm_messages.id,
                   dm_messages.thread_id,
                   dm_messages.attachment_name,
                   dm_messages.attachment_type,
                   dm_messages.attachment_path
            from public.dm_messages
            where dm_messages.id = :message_id
              and dm_messages.thread_id = :thread_id
              and dm_messages.attachment_path is not null
            limit 1
            """
        ),
        {
            "thread_id": thread_id,
            "message_id": message_id,
        },
    )
    return result.mappings().first()