-- =============================================================================
-- Parley — core schema
-- Tables, enums, indexes and the triggers that keep denormalised data in sync.
-- =============================================================================

create type public.user_role as enum ('user', 'admin');
create type public.report_status as enum ('open', 'reviewing', 'resolved', 'dismissed');
create type public.report_reason as enum ('spam', 'harassment', 'inappropriate', 'impersonation', 'other');

-- -----------------------------------------------------------------------------
-- profiles: one row per auth user, created by trigger on sign-up.
-- -----------------------------------------------------------------------------
create table public.profiles (
  id                 uuid primary key references auth.users (id) on delete cascade,
  display_name       text not null check (char_length(btrim(display_name)) between 1 and 50),
  avatar_url         text check (avatar_url is null or char_length(avatar_url) <= 500),
  bio                text check (bio is null or char_length(bio) <= 140),
  role               public.user_role not null default 'user',
  is_premium         boolean not null default false,
  premium_since      timestamptz,
  stripe_customer_id text unique,
  created_at         timestamptz not null default now()
);

create index profiles_display_name_idx on public.profiles (lower(display_name));

-- -----------------------------------------------------------------------------
-- conversations: 1:1 direct messages. dm_key = "<smaller uuid>:<larger uuid>"
-- guarantees there is at most one conversation per pair of users.
-- -----------------------------------------------------------------------------
create table public.conversations (
  id               uuid primary key default gen_random_uuid(),
  dm_key           text not null unique,
  created_at       timestamptz not null default now(),
  last_message_id  uuid,
  last_message_seq bigint not null default 0,
  last_message_at  timestamptz
);

create index conversations_last_message_at_idx on public.conversations (last_message_at desc nulls last);

-- -----------------------------------------------------------------------------
-- conversation_members: membership + per-member read/delivery cursors.
-- Message status is derived from these cursors instead of per-message rows:
--   delivered  <=> other.last_delivered_seq >= message.seq
--   read       <=> other.last_read_seq      >= message.seq
-- -----------------------------------------------------------------------------
create table public.conversation_members (
  conversation_id    uuid not null references public.conversations (id) on delete cascade,
  user_id            uuid not null references public.profiles (id) on delete cascade,
  joined_at          timestamptz not null default now(),
  last_delivered_seq bigint not null default 0,
  last_read_seq      bigint not null default 0,
  primary key (conversation_id, user_id)
);

create index conversation_members_user_idx on public.conversation_members (user_id);

-- -----------------------------------------------------------------------------
-- messages
--   id        server id (uuid), replaces the optimistic temp id on the client
--   seq       global monotonic cursor used for ordering, pagination and
--             "give me everything I missed since seq N" after a reconnect
--   client_id idempotency key generated on the device. (sender_id, client_id)
--             is unique, so a retried send can never create a duplicate row.
-- -----------------------------------------------------------------------------
create table public.messages (
  id              uuid primary key default gen_random_uuid(),
  seq             bigint generated always as identity unique,
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  sender_id       uuid not null references public.profiles (id) on delete cascade,
  client_id       uuid not null,
  body            text check (body is null or char_length(body) <= 4000),
  image_path      text check (image_path is null or char_length(image_path) <= 300),
  created_at      timestamptz not null default now(),
  constraint messages_has_content check (nullif(btrim(coalesce(body, '')), '') is not null or image_path is not null),
  constraint messages_sender_client_unique unique (sender_id, client_id)
);

create index messages_conversation_seq_idx on public.messages (conversation_id, seq desc);
create index messages_created_at_idx on public.messages (created_at);

alter table public.conversations
  add constraint conversations_last_message_fk
  foreign key (last_message_id) references public.messages (id) on delete set null;

-- -----------------------------------------------------------------------------
-- blocks & reports
-- -----------------------------------------------------------------------------
create table public.blocks (
  blocker_id uuid not null references public.profiles (id) on delete cascade,
  blocked_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  constraint blocks_not_self check (blocker_id <> blocked_id)
);

create index blocks_blocked_idx on public.blocks (blocked_id);

create table public.reports (
  id               uuid primary key default gen_random_uuid(),
  reporter_id      uuid not null references public.profiles (id) on delete cascade,
  reported_user_id uuid not null references public.profiles (id) on delete cascade,
  conversation_id  uuid references public.conversations (id) on delete set null,
  reason           public.report_reason not null,
  details          text check (details is null or char_length(details) <= 1000),
  status           public.report_status not null default 'open',
  admin_note       text check (admin_note is null or char_length(admin_note) <= 1000),
  created_at       timestamptz not null default now(),
  reviewed_at      timestamptz,
  reviewed_by      uuid references public.profiles (id) on delete set null,
  constraint reports_not_self check (reporter_id <> reported_user_id)
);

create index reports_status_created_idx on public.reports (status, created_at desc);
create index reports_conversation_idx on public.reports (conversation_id);

-- -----------------------------------------------------------------------------
-- Trigger: create a profile whenever a user signs up.
-- -----------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name)
  values (
    new.id,
    left(
      coalesce(
        nullif(btrim(new.raw_user_meta_data ->> 'display_name'), ''),
        split_part(coalesce(new.email, 'New user'), '@', 1)
      ),
      50
    )
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- -----------------------------------------------------------------------------
-- Trigger: after a message is stored, bump the conversation's "last message"
-- and advance the sender's own cursors (you have obviously read what you sent).
-- -----------------------------------------------------------------------------
create or replace function public.handle_new_message()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.conversations
     set last_message_id  = new.id,
         last_message_seq = new.seq,
         last_message_at  = new.created_at
   where id = new.conversation_id
     and last_message_seq < new.seq;

  update public.conversation_members
     set last_read_seq      = greatest(last_read_seq, new.seq),
         last_delivered_seq = greatest(last_delivered_seq, new.seq)
   where conversation_id = new.conversation_id
     and user_id = new.sender_id;

  return new;
end;
$$;

create trigger on_message_created
  after insert on public.messages
  for each row execute function public.handle_new_message();
