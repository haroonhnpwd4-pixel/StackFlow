alter table public.dm_messages
    add column if not exists attachment_name text,
    add column if not exists attachment_type text,
    add column if not exists attachment_size integer,
    add column if not exists attachment_path text,
    add column if not exists voice_duration_seconds integer;

alter table public.dm_messages
    add constraint dm_messages_attachment_size_non_negative
    check (attachment_size is null or attachment_size >= 0);

alter table public.dm_messages
    add constraint dm_messages_voice_duration_non_negative
    check (voice_duration_seconds is null or voice_duration_seconds >= 0);
