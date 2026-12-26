alter table public.users
    add column if not exists is_verified boolean not null default false,
    add column if not exists verification_token text,
    add column if not exists verification_expires_at timestamptz,
    add column if not exists reset_token text,
    add column if not exists reset_expires_at timestamptz;
