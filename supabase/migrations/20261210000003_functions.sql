-- =============================================================================
-- Parley — RPC functions used by the app
-- =============================================================================

-- -----------------------------------------------------------------------------
-- start_conversation: idempotently open (or reuse) the DM with another user.
-- -----------------------------------------------------------------------------
create or replace function public.start_conversation(p_other_user_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_key text;
  v_id uuid;
begin
  if v_me is null then
    raise exception 'Not authenticated' using errcode = '28000';
  end if;
  if p_other_user_id is null or p_other_user_id = v_me then
    raise exception 'You cannot start a conversation with yourself' using errcode = '22023';
  end if;
  if not exists (select 1 from public.profiles where id = p_other_user_id) then
    raise exception 'User not found' using errcode = 'P0002';
  end if;
  if public.is_blocked_between(v_me, p_other_user_id) then
    raise exception 'This conversation is not available' using errcode = '42501';
  end if;

  v_key := least(v_me::text, p_other_user_id::text) || ':' || greatest(v_me::text, p_other_user_id::text);

  insert into public.conversations (dm_key) values (v_key)
  on conflict (dm_key) do update set dm_key = excluded.dm_key
  returning id into v_id;

  insert into public.conversation_members (conversation_id, user_id)
  values (v_id, v_me), (v_id, p_other_user_id)
  on conflict do nothing;

  return v_id;
end;
$$;

-- -----------------------------------------------------------------------------
-- send_message: idempotent insert keyed by (sender_id, client_id).
-- SECURITY INVOKER: the RLS insert policy still decides whether the caller may
-- post (membership + block checks). Retrying with the same client_id returns the
-- row that was already stored instead of creating a duplicate.
-- -----------------------------------------------------------------------------
create or replace function public.send_message(
  p_conversation_id uuid,
  p_client_id uuid,
  p_body text default null,
  p_image_path text default null
)
returns public.messages
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_row public.messages;
begin
  insert into public.messages (conversation_id, sender_id, client_id, body, image_path)
  values (p_conversation_id, auth.uid(), p_client_id, nullif(btrim(p_body), ''), p_image_path)
  on conflict (sender_id, client_id) do nothing
  returning * into v_row;

  if v_row.id is null then
    select * into v_row
    from public.messages
    where sender_id = auth.uid() and client_id = p_client_id;
  end if;

  return v_row;
end;
$$;

-- -----------------------------------------------------------------------------
-- get_my_conversations: inbox rows with the other participant, the last
-- message, unread count and the other side's cursors (for ✓✓ in the list).
-- -----------------------------------------------------------------------------
create or replace function public.get_my_conversations()
returns table (
  conversation_id          uuid,
  other_user_id            uuid,
  other_display_name       text,
  other_avatar_url         text,
  other_is_premium         boolean,
  last_message_id          uuid,
  last_message_seq         bigint,
  last_message_body        text,
  last_message_has_image   boolean,
  last_message_sender_id   uuid,
  last_message_at          timestamptz,
  unread_count             integer,
  my_last_read_seq         bigint,
  other_last_read_seq      bigint,
  other_last_delivered_seq bigint,
  is_blocked               boolean,
  created_at               timestamptz
)
language sql
stable
security invoker
set search_path = ''
as $$
  select
    c.id,
    p.id,
    p.display_name,
    p.avatar_url,
    p.is_premium,
    lm.id,
    c.last_message_seq,
    lm.body,
    lm.image_path is not null,
    lm.sender_id,
    c.last_message_at,
    (
      select count(*)::int from public.messages m
      where m.conversation_id = c.id
        and m.seq > me.last_read_seq
        and m.sender_id <> me.user_id
    ),
    me.last_read_seq,
    other.last_read_seq,
    other.last_delivered_seq,
    public.is_blocked_between(me.user_id, other.user_id),
    c.created_at
  from public.conversation_members me
  join public.conversations c on c.id = me.conversation_id
  join public.conversation_members other
    on other.conversation_id = c.id and other.user_id <> me.user_id
  join public.profiles p on p.id = other.user_id
  left join public.messages lm on lm.id = c.last_message_id
  where me.user_id = (select auth.uid())
  order by coalesce(c.last_message_at, c.created_at) desc;
$$;

-- -----------------------------------------------------------------------------
-- Read / delivery cursors. Cursors only move forward (greatest()) and never
-- past the last real message, so a buggy or malicious client can't fake them.
-- -----------------------------------------------------------------------------
create or replace function public.mark_conversation_read(p_conversation_id uuid, p_up_to_seq bigint)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_target bigint;
begin
  select least(p_up_to_seq, c.last_message_seq) into v_target
  from public.conversations c
  where c.id = p_conversation_id;

  if v_target is null then
    return;
  end if;

  update public.conversation_members
     set last_read_seq      = greatest(last_read_seq, v_target),
         last_delivered_seq = greatest(last_delivered_seq, v_target)
   where conversation_id = p_conversation_id
     and user_id = auth.uid()
     and last_read_seq < v_target;
end;
$$;

-- Marks every conversation as "delivered" up to its latest message. Called by
-- the client whenever messages reach the device (debounced) and on reconnect.
create or replace function public.mark_all_delivered()
returns void
language sql
security definer
set search_path = ''
as $$
  update public.conversation_members m
     set last_delivered_seq = c.last_message_seq
    from public.conversations c
   where c.id = m.conversation_id
     and m.user_id = auth.uid()
     and m.last_delivered_seq < c.last_message_seq;
$$;

-- -----------------------------------------------------------------------------
-- explore_profiles: people you can say hello to (hides yourself and anyone
-- involved in a block with you, in either direction).
-- -----------------------------------------------------------------------------
create or replace function public.explore_profiles(p_search text default null, p_limit int default 50)
returns table (
  id              uuid,
  display_name    text,
  avatar_url      text,
  bio             text,
  is_premium      boolean,
  conversation_id uuid
)
language sql
stable
security invoker
set search_path = ''
as $$
  select
    p.id,
    p.display_name,
    p.avatar_url,
    p.bio,
    p.is_premium,
    (
      select c.id from public.conversations c
      where c.dm_key = least(p.id::text, (select auth.uid())::text) || ':' || greatest(p.id::text, (select auth.uid())::text)
    )
  from public.profiles p
  where p.id <> (select auth.uid())
    and not public.is_blocked_between(p.id, (select auth.uid()))
    and (
      p_search is null
      or btrim(p_search) = ''
      or p.display_name ilike '%' || btrim(p_search) || '%'
      or p.bio ilike '%' || btrim(p_search) || '%'
    )
  order by p.created_at
  limit least(greatest(coalesce(p_limit, 50), 1), 100);
$$;

-- =============================================================================
-- Admin
-- =============================================================================
create or replace function public.assert_admin()
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Admin access required' using errcode = '42501';
  end if;
end;
$$;

create or replace function public.admin_metrics(p_days int default 14)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_days int := least(greatest(coalesce(p_days, 14), 1), 90);
  v_result jsonb;
begin
  perform public.assert_admin();

  select jsonb_build_object(
    'total_users',          (select count(*) from public.profiles),
    'new_users_7d',         (select count(*) from public.profiles where created_at >= now() - interval '7 days'),
    'total_messages',       (select count(*) from public.messages),
    'messages_24h',         (select count(*) from public.messages where created_at >= now() - interval '24 hours'),
    'active_conversations_7d', (
      select count(distinct conversation_id) from public.messages
      where created_at >= now() - interval '7 days'
    ),
    'open_reports',         (select count(*) from public.reports where status in ('open', 'reviewing')),
    'premium_users',        (select count(*) from public.profiles where is_premium),
    'messages_per_day', (
      select coalesce(jsonb_agg(jsonb_build_object('day', d.day, 'count', d.cnt) order by d.day), '[]'::jsonb)
      from (
        select gs::date as day,
               (select count(*) from public.messages m
                 where m.created_at >= gs and m.created_at < gs + interval '1 day') as cnt
        from generate_series(
          date_trunc('day', now()) - make_interval(days => v_days - 1),
          date_trunc('day', now()),
          interval '1 day'
        ) gs
      ) d
    ),
    'signups_per_day', (
      select coalesce(jsonb_agg(jsonb_build_object('day', d.day, 'count', d.cnt) order by d.day), '[]'::jsonb)
      from (
        select gs::date as day,
               (select count(*) from public.profiles p
                 where p.created_at >= gs and p.created_at < gs + interval '1 day') as cnt
        from generate_series(
          date_trunc('day', now()) - make_interval(days => v_days - 1),
          date_trunc('day', now()),
          interval '1 day'
        ) gs
      ) d
    )
  ) into v_result;

  return v_result;
end;
$$;

create or replace function public.admin_list_users(p_search text default null, p_limit int default 50, p_offset int default 0)
returns table (
  id               uuid,
  email            text,
  display_name     text,
  avatar_url       text,
  role             public.user_role,
  is_premium       boolean,
  created_at       timestamptz,
  message_count    bigint,
  reports_received bigint,
  total_count      bigint
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.assert_admin();

  return query
  with filtered as (
    select p.*, u.email::text as email
    from public.profiles p
    join auth.users u on u.id = p.id
    where p_search is null
       or btrim(p_search) = ''
       or p.display_name ilike '%' || btrim(p_search) || '%'
       or u.email ilike '%' || btrim(p_search) || '%'
  )
  select
    f.id, f.email, f.display_name, f.avatar_url, f.role, f.is_premium, f.created_at,
    (select count(*) from public.messages m where m.sender_id = f.id),
    (select count(*) from public.reports r where r.reported_user_id = f.id),
    count(*) over ()
  from filtered f
  order by f.created_at desc
  limit least(greatest(coalesce(p_limit, 50), 1), 100)
  offset greatest(coalesce(p_offset, 0), 0);
end;
$$;

-- -----------------------------------------------------------------------------
-- Function privileges: nothing is callable by anonymous visitors.
-- -----------------------------------------------------------------------------
revoke execute on all functions in schema public from public, anon;
grant execute on function
  public.start_conversation(uuid),
  public.send_message(uuid, uuid, text, text),
  public.get_my_conversations(),
  public.mark_conversation_read(uuid, bigint),
  public.mark_all_delivered(),
  public.explore_profiles(text, int),
  public.admin_metrics(int),
  public.admin_list_users(text, int, int),
  public.is_admin(),
  public.is_conversation_member(uuid),
  public.conversation_has_report(uuid),
  public.can_review_conversation(uuid),
  public.is_blocked_between(uuid, uuid),
  public.is_blocked_in_conversation(uuid),
  public.assert_admin()
to authenticated;
