create table if not exists public.dm_messages (
    id uuid primary key,
    thread_id uuid not null,
    sender_id uuid not null,
    sender_name text not null,
    content text not null check (char_length(content) between 1 and 4000),
    attachment_name text,
    attachment_type text,
    attachment_size integer check (attachment_size is null or attachment_size >= 0),
    attachment_path text,
    voice_duration_seconds integer check (
        voice_duration_seconds is null or voice_duration_seconds >= 0
    ),
    edited_at timestamptz,
    deleted_for_everyone_at timestamptz,
    reply_to_id uuid,
    reply_to_content text,
    reply_to_sender_name text,
    forwarded_from_id uuid,
    created_at timestamptz not null default now()
);

alter table public.dm_messages
    add column if not exists sender_name text,
    add column if not exists reply_to_content text,
    add column if not exists reply_to_sender_name text;

update public.dm_messages
set sender_name = coalesce(sender_name, 'StackFlow user')
where sender_name is null;

alter table public.dm_messages
    alter column sender_name set not null;

create table if not exists public.dm_message_visibility (
    message_id uuid not null references public.dm_messages(id) on delete cascade,
    user_id uuid not null,
    deleted_at timestamptz not null default now(),
    primary key (message_id, user_id)
);

create index if not exists idx_dm_database_messages_thread_created
    on public.dm_messages(thread_id, created_at, id);
