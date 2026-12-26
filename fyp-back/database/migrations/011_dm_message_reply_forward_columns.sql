-- Add columns that migration 009 intended for public.dm_messages but could not
-- add because it uses "create table if not exists" (the table already existed
-- from migration 003, so the CREATE TABLE column list was skipped and only the
-- ALTER TABLE statements ran). reply_to_id and forwarded_from_id were never
-- added via ALTER TABLE, so any INSERT that references them fails with
-- "column ... does not exist", which is why DM messages do not send.
alter table public.dm_messages
    add column if not exists reply_to_id uuid,
    add column if not exists forwarded_from_id uuid;

create index if not exists idx_dm_messages_reply_to_id
    on public.dm_messages(reply_to_id);
create index if not exists idx_dm_messages_forwarded_from_id
    on public.dm_messages(forwarded_from_id);
