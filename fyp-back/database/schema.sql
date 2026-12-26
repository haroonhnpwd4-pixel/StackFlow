create extension if not exists "pgcrypto";

create table if not exists public.users (
    id uuid primary key default gen_random_uuid(),
    name text not null,
    email text not null unique,
    password_hash text,
    is_verified boolean not null default false,
    verification_token text,
    verification_expires_at timestamptz,
    reset_token text,
    reset_expires_at timestamptz,
    created_at timestamptz not null default now()
);

create table if not exists public.user_profile_pictures (
    user_id uuid primary key references public.users(id) on delete cascade,
    picture_data text not null,
    content_type text not null,
    updated_at timestamptz not null default now()
);

create unique index if not exists uq_users_name_ci
    on public.users (lower(btrim(name)));

create table if not exists public.conversations (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references public.users(id) on delete cascade,
    title text not null,
    model text not null,
    created_at timestamptz not null default now()
);

create table if not exists public.messages (
    id uuid primary key default gen_random_uuid(),
    conversation_id uuid not null references public.conversations(id) on delete cascade,
    role text not null check (role in ('user', 'assistant', 'system')),
    content text not null,
    created_at timestamptz not null default now()
);

create table if not exists public.files (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references public.users(id) on delete cascade,
    file_name text not null,
    file_type text not null,
    storage_url text not null,
    uploaded_at timestamptz not null default now()
);

create table if not exists public.usage_logs (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references public.users(id) on delete cascade,
    model text not null,
    tokens_used integer not null default 0,
    cost numeric(12, 6) not null default 0,
    created_at timestamptz not null default now()
);

create table if not exists public.meeting_summaries (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references public.users(id) on delete cascade,
    meeting_id text not null,
    summary text not null,
    transcript text,
    created_at timestamptz not null default now()
);

create table if not exists public.meeting_sessions (
    meeting_id text primary key,
    host_user_id uuid not null references public.users(id) on delete cascade,
    host_name text not null,
    started_at timestamptz not null default now(),
    ended_at timestamptz,
    status text not null default 'active'
);

create table if not exists public.meeting_participants (
    meeting_id text not null references public.meeting_sessions(meeting_id) on delete cascade,
    user_id uuid not null references public.users(id) on delete cascade,
    display_name text not null,
    is_dismissed boolean not null default false,
    joined_at timestamptz not null default now(),
    primary key (meeting_id, user_id)
);
alter table public.meeting_participants
    add column if not exists is_dismissed boolean not null default false;

create table if not exists public.meeting_recordings (
    id uuid primary key default gen_random_uuid(),
    owner_user_id uuid not null references public.users(id) on delete cascade,
    meeting_id text not null,
    status text not null default 'recording',
    upload_complete boolean not null default false,
    dialogue jsonb not null default '[]'::jsonb,
    processing_error text,
    created_at timestamptz not null default now(),
    completed_at timestamptz
);
alter table public.meeting_recordings
    add column if not exists processing_error text;

create table if not exists public.meeting_recording_tracks (
    id uuid primary key default gen_random_uuid(),
    recording_id uuid not null references public.meeting_recordings(id) on delete cascade,
    participant_peer_id text not null,
    participant_name text not null,
    segment_number integer not null,
    started_at_seconds double precision not null default 0,
    mime_type text not null default 'audio/webm',
    storage_path text,
    transcript jsonb not null default '[]'::jsonb,
    status text not null default 'uploading',
    error text,
    created_at timestamptz not null default now(),
    unique (recording_id, participant_peer_id, segment_number)
);
alter table public.meeting_recording_tracks
    add column if not exists size_bytes bigint not null default 0;

create table if not exists public.meeting_recording_chunks (
    id uuid primary key default gen_random_uuid(),
    track_id uuid not null references public.meeting_recording_tracks(id) on delete cascade,
    chunk_index integer not null,
    storage_path text not null,
    size_bytes bigint not null default 0,
    created_at timestamptz not null default now(),
    unique (track_id, chunk_index)
);
alter table public.meeting_recording_chunks
    add column if not exists size_bytes bigint not null default 0;

create index if not exists idx_meeting_recordings_owner_created
    on public.meeting_recordings(owner_user_id, created_at desc);
create index if not exists idx_meeting_recording_tracks_recording
    on public.meeting_recording_tracks(recording_id, participant_name);
create index if not exists idx_meeting_participants_user
    on public.meeting_participants(user_id, meeting_id);
create index if not exists idx_meeting_summaries_user_meeting
    on public.meeting_summaries(user_id, meeting_id);

create table if not exists public.file_chunks (
    id uuid primary key default gen_random_uuid(),
    file_id uuid not null references public.files(id) on delete cascade,
    chunk_index integer not null,
    content text not null,
    created_at timestamptz not null default now(),
    unique (file_id, chunk_index)
);

create table if not exists public.file_chunk_embeddings (
    id uuid primary key default gen_random_uuid(),
    chunk_id uuid not null references public.file_chunks(id) on delete cascade,
    embedding_model text not null,
    embedding double precision[] not null,
    created_at timestamptz not null default now(),
    unique (chunk_id, embedding_model)
);

create index if not exists idx_conversations_user_id on public.conversations(user_id);
create index if not exists idx_messages_conversation_id on public.messages(conversation_id);
create index if not exists idx_files_user_id on public.files(user_id);
create index if not exists idx_usage_logs_user_id on public.usage_logs(user_id);
create index if not exists idx_meeting_summaries_user_id on public.meeting_summaries(user_id);
create index if not exists idx_file_chunks_file_id on public.file_chunks(file_id);
create index if not exists idx_file_chunk_embeddings_chunk_id on public.file_chunk_embeddings(chunk_id);

create table if not exists public.dm_threads (
    id uuid primary key default gen_random_uuid(),
    user_a uuid not null references public.users(id) on delete cascade,
    user_b uuid not null references public.users(id) on delete cascade,
    created_at timestamptz not null default now(),
    constraint dm_threads_distinct_users check (user_a <> user_b)
);

create table if not exists public.dm_thread_visibility (
    thread_id uuid not null references public.dm_threads(id) on delete cascade,
    user_id uuid not null references public.users(id) on delete cascade,
    hidden_at timestamptz,
    primary key (thread_id, user_id)
);

create unique index if not exists uq_dm_threads_user_pair
    on public.dm_threads (least(user_a, user_b), greatest(user_a, user_b));

create table if not exists public.dm_messages (
    id uuid primary key default gen_random_uuid(),
    thread_id uuid not null references public.dm_threads(id) on delete cascade,
    sender_id uuid not null references public.users(id) on delete cascade,
    content text not null check (char_length(content) between 1 and 4000),
    attachment_name text,
    attachment_type text,
    attachment_size integer check (attachment_size is null or attachment_size >= 0),
    attachment_path text,
    voice_duration_seconds integer check (
        voice_duration_seconds is null or voice_duration_seconds >= 0
    ),
    created_at timestamptz not null default now()
);

alter table public.dm_messages
    add column if not exists edited_at timestamptz,
    add column if not exists deleted_for_everyone_at timestamptz,
    add column if not exists reply_to_id uuid references public.dm_messages(id) on delete set null,
    add column if not exists forwarded_from_id uuid;

create table if not exists public.dm_message_visibility (
    message_id uuid not null references public.dm_messages(id) on delete cascade,
    user_id uuid not null references public.users(id) on delete cascade,
    deleted_at timestamptz not null default now(),
    primary key (message_id, user_id)
);

create index if not exists idx_dm_threads_user_a on public.dm_threads(user_a);
create index if not exists idx_dm_threads_user_b on public.dm_threads(user_b);
create index if not exists idx_dm_messages_thread_created
    on public.dm_messages(thread_id, created_at, id);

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

alter table public.channel_messages
    add column if not exists edited_at timestamptz,
    add column if not exists deleted_for_everyone_at timestamptz,
    add column if not exists reply_to_id uuid references public.channel_messages(id) on delete set null,
    add column if not exists forwarded_from_id uuid;

create table if not exists public.channel_message_visibility (
    message_id uuid not null references public.channel_messages(id) on delete cascade,
    user_id uuid not null references public.users(id) on delete cascade,
    deleted_at timestamptz not null default now(),
    primary key (message_id, user_id)
);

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

create index if not exists idx_channel_messages_channel_created
    on public.channel_messages(channel_id, created_at, id);
