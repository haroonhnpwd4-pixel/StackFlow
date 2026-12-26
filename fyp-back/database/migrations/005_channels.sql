create table if not exists public.channels (
    id uuid primary key default gen_random_uuid(),
    name text not null unique check (char_length(name) between 2 and 80),
    description text check (description is null or char_length(description) <= 300),
    created_by uuid not null references public.users(id) on delete cascade,
    created_at timestamptz not null default now()
);

create table if not exists public.channel_messages (
    id uuid primary key default gen_random_uuid(),
    channel_id uuid not null references public.channels(id) on delete cascade,
    sender_id uuid not null references public.users(id) on delete cascade,
    content text not null check (char_length(content) between 1 and 4000),
    created_at timestamptz not null default now()
);

create index if not exists idx_channel_messages_channel_created
    on public.channel_messages(channel_id, created_at, id);
