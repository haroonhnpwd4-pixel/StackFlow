create table if not exists public.channel_members (
    channel_id uuid not null references public.channels(id) on delete cascade,
    user_id uuid not null references public.users(id) on delete cascade,
    joined_at timestamptz not null default now(),
    primary key (channel_id, user_id)
);

insert into public.channel_members (channel_id, user_id)
select id, created_by
from public.channels
on conflict (channel_id, user_id) do nothing;
