-- =============================================================================
-- RLS + RPC behaviour tests. Run with:  npm run test:db
-- Everything runs inside a transaction that is rolled back at the end.
-- Each assertion raises an exception (and aborts) if it fails.
-- =============================================================================
\set ON_ERROR_STOP on
begin;

-- Fixture users ---------------------------------------------------------------
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-00000000000a', 'ana@example.com',   '{"display_name":"Ana"}'),
  ('00000000-0000-0000-0000-00000000000b', 'ben@example.com',   '{"display_name":"Ben"}'),
  ('00000000-0000-0000-0000-00000000000c', 'cleo@example.com',  '{"display_name":"Cleo"}'),
  ('00000000-0000-0000-0000-0000000000ad', 'admin@example.com', '{"display_name":"Admin"}');
update public.profiles set role = 'admin' where id = '00000000-0000-0000-0000-0000000000ad';

create function pg_temp.login(p_user uuid) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claim.sub', p_user::text, true);
end $$;

create function pg_temp.logout() returns void language plpgsql as $$
begin
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claim.sub', '', true);
end $$;

create function pg_temp.check(p_ok boolean, p_label text) returns void language plpgsql as $$
begin
  if p_ok is distinct from true then
    raise exception 'FAILED: %', p_label;
  end if;
  raise notice 'ok - %', p_label;
end $$;

-- 1. Profiles are created by trigger -----------------------------------------
select pg_temp.check((select count(*) from public.profiles) = 4, 'sign-up trigger creates a profile per user');
select pg_temp.check((select display_name from public.profiles where id = '00000000-0000-0000-0000-00000000000a') = 'Ana', 'display name comes from metadata');

-- 2. Ana starts a conversation with Ben and sends a message -------------------
select pg_temp.login('00000000-0000-0000-0000-00000000000a');
create temp table t_conv as select public.start_conversation('00000000-0000-0000-0000-00000000000b') as id;
select pg_temp.check((select public.start_conversation('00000000-0000-0000-0000-00000000000b')) = (select id from t_conv),
  'start_conversation is idempotent (one DM per pair)');

select public.send_message((select id from t_conv), '11111111-1111-1111-1111-111111111111', 'Hi Ben!', null);
-- Retry with the SAME client id (e.g. the network dropped the response): no duplicate.
select public.send_message((select id from t_conv), '11111111-1111-1111-1111-111111111111', 'Hi Ben!', null);
select pg_temp.check((select count(*) from public.messages) = 1, 'retrying send_message with the same client_id does not duplicate');

select pg_temp.check((select last_message_seq from public.conversations where id = (select id from t_conv)) > 0,
  'trigger updates conversation.last_message_seq');
select pg_temp.check((select unread_count from public.get_my_conversations()) = 0, 'sender has no unread messages');

-- Users cannot spoof the sender
do $$
begin
  insert into public.messages (conversation_id, sender_id, client_id, body)
  values ((select id from t_conv), '00000000-0000-0000-0000-00000000000b', gen_random_uuid(), 'spoofed');
  raise exception 'FAILED: spoofed sender was accepted';
exception when insufficient_privilege then
  raise notice 'ok - cannot insert a message as someone else';
end $$;

-- Users cannot promote themselves or grant themselves premium
do $$
begin
  update public.profiles set role = 'admin' where id = '00000000-0000-0000-0000-00000000000a';
  raise exception 'FAILED: user changed their own role';
exception when insufficient_privilege then
  raise notice 'ok - role column is not writable by users';
end $$;
do $$
begin
  update public.profiles set is_premium = true where id = '00000000-0000-0000-0000-00000000000a';
  raise exception 'FAILED: user granted themselves premium';
exception when insufficient_privilege then
  raise notice 'ok - is_premium column is not writable by users';
end $$;

update public.profiles set bio = 'Coffee first.' where id = '00000000-0000-0000-0000-00000000000b';
select pg_temp.check((select bio from public.profiles where id = '00000000-0000-0000-0000-00000000000b') is null,
  'users cannot edit someone else''s profile');
update public.profiles set bio = 'Coffee first.' where id = '00000000-0000-0000-0000-00000000000a';
select pg_temp.check((select bio from public.profiles where id = '00000000-0000-0000-0000-00000000000a') = 'Coffee first.',
  'users can edit their own bio');

-- 3. Ben sees it as unread and as delivered once his client acks --------------
select pg_temp.login('00000000-0000-0000-0000-00000000000b');
select pg_temp.check((select unread_count from public.get_my_conversations()) = 1, 'recipient sees 1 unread message');
select public.mark_all_delivered();
select public.mark_conversation_read((select id from t_conv), 999999);
select pg_temp.check((select unread_count from public.get_my_conversations()) = 0, 'mark_conversation_read clears unread count');
select pg_temp.check(
  (select last_read_seq from public.conversation_members
   where conversation_id = (select id from t_conv) and user_id = '00000000-0000-0000-0000-00000000000b')
  = (select last_message_seq from public.conversations where id = (select id from t_conv)),
  'read cursor is clamped to the last real message');

-- 4. Cleo (outsider) sees nothing --------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-00000000000c');
select pg_temp.check((select count(*) from public.messages) = 0, 'outsider cannot read messages');
select pg_temp.check((select count(*) from public.conversations) = 0, 'outsider cannot read conversations');
select pg_temp.check((select count(*) from public.conversation_members) = 0, 'outsider cannot read memberships');
select pg_temp.check((select count(*) from public.get_my_conversations()) = 0, 'outsider inbox is empty');
do $$
begin
  perform public.send_message((select id from t_conv), gen_random_uuid(), 'let me in', null);
  raise exception 'FAILED: outsider could post into a conversation';
exception when insufficient_privilege then
  raise notice 'ok - outsider cannot post into a conversation';
end $$;
do $$
begin
  perform public.admin_metrics(7);
  raise exception 'FAILED: non-admin read admin metrics';
exception when insufficient_privilege then
  raise notice 'ok - non-admins cannot call admin_metrics';
end $$;

-- Storage: outsider cannot read or upload chat images for that conversation
select pg_temp.logout();
insert into storage.objects (bucket_id, name) values
  ('chat-images', (select id from t_conv)::text || '/00000000-0000-0000-0000-00000000000a/photo.jpg');
select pg_temp.login('00000000-0000-0000-0000-00000000000c');
select pg_temp.check((select count(*) from storage.objects where bucket_id = 'chat-images') = 0, 'outsider cannot read chat images');
do $$
begin
  insert into storage.objects (bucket_id, name)
  values ('chat-images', (select id from t_conv)::text || '/00000000-0000-0000-0000-00000000000c/x.jpg');
  raise exception 'FAILED: outsider uploaded a chat image';
exception when insufficient_privilege then
  raise notice 'ok - outsider cannot upload chat images';
end $$;

-- Realtime: outsider cannot join the private typing channel
select set_config('realtime.topic', 'conversation:' || (select id from t_conv)::text, true);
select pg_temp.check((select count(*) from realtime.messages) = 0 and not exists (
  select 1 where public.is_conversation_member(public.realtime_topic_conversation_id(realtime.topic()))
), 'outsider is not authorized on the conversation channel');

select pg_temp.login('00000000-0000-0000-0000-00000000000b');
select pg_temp.check((select count(*) from storage.objects where bucket_id = 'chat-images') = 1, 'member can read chat images');
select pg_temp.check(public.is_conversation_member(public.realtime_topic_conversation_id(realtime.topic())),
  'member is authorized on the conversation channel');

-- 5. Admin cannot read private conversations without a report ---------------
select pg_temp.login('00000000-0000-0000-0000-0000000000ad');
select pg_temp.check((select count(*) from public.messages) = 0, 'admin cannot read unreported conversations');
select pg_temp.check((select (public.admin_metrics(7) ->> 'total_messages')::int) = 1, 'admin can read aggregate metrics');
select pg_temp.check((select count(*) from public.admin_list_users(null, 50, 0)) = 4, 'admin can list users (with emails)');

-- 6. Ben blocks Ana and reports her ------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-00000000000b');
insert into public.blocks (blocker_id, blocked_id) values ('00000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000a');
insert into public.reports (reporter_id, reported_user_id, conversation_id, reason, details)
values ('00000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000a', (select id from t_conv), 'spam', 'Test report');
do $$
begin
  update public.reports set status = 'resolved';
  if exists (select 1 from public.reports where status = 'resolved') then
    raise exception 'FAILED: non-admin resolved a report';
  end if;
  raise notice 'ok - non-admins cannot triage reports';
end $$;

select pg_temp.login('00000000-0000-0000-0000-00000000000a');
do $$
begin
  perform public.send_message((select id from t_conv), gen_random_uuid(), 'are you there?', null);
  raise exception 'FAILED: blocked user could still send';
exception when insufficient_privilege then
  raise notice 'ok - a blocked user cannot send messages';
end $$;
select pg_temp.check((select count(*) from public.blocks) = 0, 'the blocked user cannot see who blocked them');
select pg_temp.check((select count(*) from public.reports) = 0, 'the reported user cannot see the report');
select pg_temp.check(not exists (select 1 from public.explore_profiles(null, 50) where id = '00000000-0000-0000-0000-00000000000b'),
  'blocked users are hidden from Explore (both directions)');
do $$
begin
  perform public.start_conversation('00000000-0000-0000-0000-00000000000b');
  raise exception 'FAILED: could start conversation with a user who blocked you';
exception when insufficient_privilege then
  raise notice 'ok - cannot start a conversation across a block';
end $$;

-- 7. Admin can now review the reported conversation and triage the report ----
select pg_temp.login('00000000-0000-0000-0000-0000000000ad');
select pg_temp.check((select count(*) from public.messages) = 1, 'admin can read a reported conversation');
select pg_temp.check((select count(*) from storage.objects where bucket_id = 'chat-images') = 1, 'admin can see images of a reported conversation');
update public.reports set status = 'resolved', reviewed_at = now(), reviewed_by = '00000000-0000-0000-0000-0000000000ad';
select pg_temp.check((select status from public.reports) = 'resolved', 'admin can resolve a report');

-- 8. Anonymous visitors get nothing ------------------------------------------
select pg_temp.logout();
set local role anon;
do $$
begin
  perform count(*) from public.profiles;
  raise exception 'FAILED: anon could read profiles';
exception when insufficient_privilege then
  raise notice 'ok - anonymous visitors cannot read profiles';
end $$;
do $$
begin
  perform public.get_my_conversations();
  raise exception 'FAILED: anon could call RPCs';
exception when insufficient_privilege then
  raise notice 'ok - anonymous visitors cannot call RPCs';
end $$;

rollback;
