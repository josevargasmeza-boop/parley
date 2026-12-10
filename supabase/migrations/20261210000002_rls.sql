-- =============================================================================
-- Parley — Row Level Security
-- Principle: a user can only see conversations they belong to, and only the
-- messages inside those conversations. Admins get read access to a
-- conversation ONLY while it has a report attached (least privilege).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Helper functions. SECURITY DEFINER so they can be used inside policies
-- without recursively triggering the policies of the tables they read.
-- -----------------------------------------------------------------------------
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles
    where id = (select auth.uid()) and role = 'admin'
  );
$$;

create or replace function public.is_conversation_member(p_conversation_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.conversation_members
    where conversation_id = p_conversation_id
      and user_id = (select auth.uid())
  );
$$;

create or replace function public.conversation_has_report(p_conversation_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.reports where conversation_id = p_conversation_id);
$$;

create or replace function public.can_review_conversation(p_conversation_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.is_admin() and public.conversation_has_report(p_conversation_id);
$$;

create or replace function public.is_blocked_between(p_a uuid, p_b uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.blocks
    where (blocker_id = p_a and blocked_id = p_b)
       or (blocker_id = p_b and blocked_id = p_a)
  );
$$;

-- True when the current user and any other member of the conversation have
-- blocked each other (in either direction).
create or replace function public.is_blocked_in_conversation(p_conversation_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.conversation_members m
    join public.blocks b
      on (b.blocker_id = (select auth.uid()) and b.blocked_id = m.user_id)
      or (b.blocked_id = (select auth.uid()) and b.blocker_id = m.user_id)
    where m.conversation_id = p_conversation_id
      and m.user_id <> (select auth.uid())
  );
$$;

-- -----------------------------------------------------------------------------
-- Enable RLS everywhere
-- -----------------------------------------------------------------------------
alter table public.profiles             enable row level security;
alter table public.conversations        enable row level security;
alter table public.conversation_members enable row level security;
alter table public.messages             enable row level security;
alter table public.blocks               enable row level security;
alter table public.reports              enable row level security;

-- Defence in depth: anonymous visitors get nothing at the grant level either.
revoke all on public.profiles, public.conversations, public.conversation_members,
              public.messages, public.blocks, public.reports
  from anon;

-- -----------------------------------------------------------------------------
-- profiles
-- Readable by any signed-in user (needed for Explore). Users may only update
-- their own display_name / avatar_url / bio — role and premium flags are
-- protected with column-level privileges, so they can't be self-assigned.
-- -----------------------------------------------------------------------------
create policy "profiles are readable by signed-in users"
  on public.profiles for select to authenticated
  using (true);

create policy "users can update their own profile"
  on public.profiles for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

revoke insert, update, delete on public.profiles from authenticated;
grant update (display_name, avatar_url, bio) on public.profiles to authenticated;

-- -----------------------------------------------------------------------------
-- conversations / members: read-only for clients. They are created through
-- the start_conversation() RPC, and cursors move through mark_* RPCs.
-- -----------------------------------------------------------------------------
create policy "members can read their conversations"
  on public.conversations for select to authenticated
  using (public.is_conversation_member(id) or public.can_review_conversation(id));

create policy "members can read the membership of their conversations"
  on public.conversation_members for select to authenticated
  using (public.is_conversation_member(conversation_id) or public.can_review_conversation(conversation_id));

revoke insert, update, delete on public.conversations, public.conversation_members from authenticated;

-- -----------------------------------------------------------------------------
-- messages: members read; members send as themselves, unless blocked.
-- Messages are immutable from the client (no update / delete).
-- -----------------------------------------------------------------------------
create policy "members can read messages"
  on public.messages for select to authenticated
  using (public.is_conversation_member(conversation_id) or public.can_review_conversation(conversation_id));

create policy "members can send messages as themselves"
  on public.messages for insert to authenticated
  with check (
    sender_id = (select auth.uid())
    and public.is_conversation_member(conversation_id)
    and not public.is_blocked_in_conversation(conversation_id)
  );

revoke update, delete on public.messages from authenticated;

-- -----------------------------------------------------------------------------
-- blocks: you only ever see (and manage) the blocks you created.
-- -----------------------------------------------------------------------------
create policy "users can see their own blocks"
  on public.blocks for select to authenticated
  using (blocker_id = (select auth.uid()));

create policy "users can block others"
  on public.blocks for insert to authenticated
  with check (blocker_id = (select auth.uid()));

create policy "users can unblock"
  on public.blocks for delete to authenticated
  using (blocker_id = (select auth.uid()));

revoke update on public.blocks from authenticated;

-- -----------------------------------------------------------------------------
-- reports: users file reports and see their own; admins triage all of them.
-- -----------------------------------------------------------------------------
create policy "users can file reports"
  on public.reports for insert to authenticated
  with check (
    reporter_id = (select auth.uid())
    and status = 'open'
    and (conversation_id is null or public.is_conversation_member(conversation_id))
  );

create policy "reporters and admins can read reports"
  on public.reports for select to authenticated
  using (reporter_id = (select auth.uid()) or public.is_admin());

create policy "admins can triage reports"
  on public.reports for update to authenticated
  using (public.is_admin())
  with check (public.is_admin());

revoke update, delete on public.reports from authenticated;
grant update (status, admin_note, reviewed_at, reviewed_by) on public.reports to authenticated;
