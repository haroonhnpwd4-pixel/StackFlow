create table if not exists public.user_profile_pictures (
    user_id uuid primary key references public.users(id) on delete cascade,
    picture_data text not null,
    content_type text not null,
    updated_at timestamptz not null default now()
);
