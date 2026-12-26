create unique index if not exists uq_users_name_ci
    on public.users (lower(btrim(name)));
