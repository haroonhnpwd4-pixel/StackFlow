create table if not exists public.dm_threads (
    id uuid primary key default gen_random_uuid(),
    user_a uuid not null references public.users(id) on delete cascade,
    user_b uuid not null references public.users(id) on delete cascade,
    created_at timestamptz not null default now(),
    constraint dm_threads_distinct_users check (user_a <> user_b)
);

create unique index if not exists uq_dm_threads_user_pair
    on public.dm_threads (least(user_a, user_b), greatest(user_a, user_b));

create table if not exists public.dm_messages (
    id uuid primary key default gen_random_uuid(),
    thread_id uuid not null references public.dm_threads(id) on delete cascade,
    sender_id uuid not null references public.users(id) on delete cascade,
    content text not null check (char_length(content) between 1 and 4000),
    created_at timestamptz not null default now()
);

create index if not exists idx_dm_threads_user_a on public.dm_threads(user_a);
create index if not exists idx_dm_threads_user_b on public.dm_threads(user_b);
create index if not exists idx_dm_messages_thread_created
    on public.dm_messages(thread_id, created_at, id);
