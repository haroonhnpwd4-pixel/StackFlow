create table if not exists public.dm_thread_visibility (
    thread_id uuid not null references public.dm_threads(id) on delete cascade,
    user_id uuid not null references public.users(id) on delete cascade,
    hidden_at timestamptz,
    primary key (thread_id, user_id)
);

create table if not exists public.dm_message_visibility (
    message_id uuid not null references public.dm_messages(id) on delete cascade,
    user_id uuid not null references public.users(id) on delete cascade,
    deleted_at timestamptz not null default now(),
    primary key (message_id, user_id)
);

create table if not exists public.channel_message_visibility (
    message_id uuid not null references public.channel_messages(id) on delete cascade,
    user_id uuid not null references public.users(id) on delete cascade,
    deleted_at timestamptz not null default now(),
    primary key (message_id, user_id)
);

alter table public.dm_messages
    add column if not exists edited_at timestamptz,
    add column if not exists deleted_for_everyone_at timestamptz,
    add column if not exists reply_to_id uuid references public.dm_messages(id) on delete set null,
    add column if not exists forwarded_from_id uuid;

alter table public.channel_messages
    add column if not exists edited_at timestamptz,
    add column if not exists deleted_for_everyone_at timestamptz,
    add column if not exists reply_to_id uuid references public.channel_messages(id) on delete set null,
    add column if not exists forwarded_from_id uuid;
