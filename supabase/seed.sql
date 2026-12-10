-- =============================================================================
-- Parley — demo data, SQL version (run it in the Supabase SQL Editor)
--
-- Same result as "npm run seed" + "npm run test-accounts", without Node:
--   * 6 fictional people + demo user + admin   (all @example.com)
--   * 3 personal test accounts on YOUR email   (you@…, you+parley2@…, you+admin@…)
--   * conversations over the last 2 weeks, read receipts, one open report
--
-- BEFORE RUNNING, replace the three values in the "settings" block below:
--   CLAVE_DEMO      → the public demo password shown on the login page
--                     (src/lib/demo.ts: parley-demo-2026)
--   CLAVE_PERSONAL  → a password of your choice for your 3 personal accounts
--   TU_CORREO       → your email address
--
-- Safe to re-run: it deletes and recreates exactly these accounts (and with
-- them, their conversations). Users are created already email-confirmed.
-- =============================================================================

create or replace function pg_temp.seed_user(
  p_email text, p_password text, p_name text, p_bio text,
  p_role public.user_role default 'user', p_premium boolean default false, p_days_ago int default 0
) returns uuid
language plpgsql as $$
declare
  v_id uuid := gen_random_uuid();
begin
  -- Re-runs: drop the previous account's DMs first (members/messages cascade, the DM row itself doesn't).
  delete from public.conversations
   where dm_key like '%' || (select id::text from auth.users where lower(email) = lower(p_email)) || '%';
  delete from auth.users where lower(email) = lower(p_email);

  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, recovery_token, email_change_token_new, email_change,
    email_change_token_current, reauthentication_token
  ) values (
    '00000000-0000-0000-0000-000000000000', v_id, 'authenticated', 'authenticated', lower(p_email),
    extensions.crypt(p_password, extensions.gen_salt('bf')), now(),
    '{"provider":"email","providers":["email"]}'::jsonb, jsonb_build_object('display_name', p_name),
    now(), now(), '', '', '', '', '', ''
  );

  insert into auth.identities (user_id, provider_id, provider, identity_data, last_sign_in_at, created_at, updated_at)
  values (v_id, v_id::text, 'email',
          jsonb_build_object('sub', v_id::text, 'email', lower(p_email), 'email_verified', true),
          now(), now(), now());

  -- The sign-up trigger already created the profile; fill in the rest.
  update public.profiles
     set display_name = p_name, bio = p_bio, role = p_role, is_premium = p_premium,
         premium_since = case when p_premium then now() - interval '20 days' end,
         created_at = now() - make_interval(days => p_days_ago)
   where id = v_id;
  return v_id;
end $$;

create or replace function pg_temp.seed_conv(a uuid, b uuid) returns uuid
language plpgsql as $$
declare
  v_key text := least(a::text, b::text) || ':' || greatest(a::text, b::text);
  v_id uuid;
begin
  insert into public.conversations (dm_key) values (v_key)
  on conflict (dm_key) do update set dm_key = excluded.dm_key returning id into v_id;
  insert into public.conversation_members (conversation_id, user_id) values (v_id, a), (v_id, b) on conflict do nothing;
  return v_id;
end $$;

create or replace function pg_temp.seed_msg(p_conv uuid, p_from uuid, p_body text, p_minutes_ago int) returns void
language sql as $$
  insert into public.messages (conversation_id, sender_id, client_id, body, created_at)
  values (p_conv, p_from, gen_random_uuid(), p_body, now() - make_interval(mins => p_minutes_ago));
$$;

-- Everyone in the conversation has read everything, except "p_user", who has
-- read up to their "p_read_count"-th message (the rest stay unread).
create or replace function pg_temp.seed_read(p_conv uuid, p_user uuid default null, p_read_count int default null) returns void
language plpgsql as $$
begin
  update public.conversation_members m
     set last_read_seq = c.last_message_seq, last_delivered_seq = c.last_message_seq
    from public.conversations c
   where c.id = m.conversation_id and m.conversation_id = p_conv;
  if p_user is not null then
    update public.conversation_members
       set last_read_seq = (select seq from public.messages where conversation_id = p_conv order by seq offset p_read_count - 1 limit 1)
     where conversation_id = p_conv and user_id = p_user;
  end if;
end $$;

do $$
declare
  -- ===== settings ============================================================
  v_demo_password     text := 'CLAVE_DEMO';
  v_personal_password text := 'CLAVE_PERSONAL';
  v_personal_email    text := 'TU_CORREO';
  -- ===========================================================================
  d constant int := 1440;  -- minutes per day
  h constant int := 60;
  v_local text; v_domain text;
  alex uuid; maya uuid; liam uuid; sofia uuid; noah uuid; priya uuid; ethan uuid; admin uuid;
  me uuid; me2 uuid; me_admin uuid;
  c uuid; pair uuid[]; small_talk text[] := array[
    'Morning! ☀️', 'Did you see the game last night?', 'Sending the notes now', 'Haha that''s amazing',
    'Let''s sync after lunch', 'Running 5 minutes late, sorry!', 'That works for me',
    'Can you review my PR when you get a sec?', '🎉🎉🎉', 'Grabbing coffee, want anything?', 'Talk soon!', 'Good call'];
  rows_to_insert record;
begin
  if v_demo_password in ('CLAVE_DEMO', '') or v_personal_password in ('CLAVE_PERSONAL', '') or v_personal_email in ('TU_CORREO', '') then
    raise exception 'Replace CLAVE_DEMO, CLAVE_PERSONAL and TU_CORREO at the top of the settings block first.';
  end if;
  if length(v_demo_password) < 8 or length(v_personal_password) < 8 then
    raise exception 'Passwords must be at least 8 characters.';
  end if;
  v_local := split_part(split_part(lower(v_personal_email), '@', 1), '+', 1);
  v_domain := split_part(lower(v_personal_email), '@', 2);

  -- Fictional people ----------------------------------------------------------
  alex  := pg_temp.seed_user('demo@example.com',  v_demo_password, 'Alex Rivera',    'Product designer · coffee first, pixels second', 'user', true, 30);
  maya  := pg_temp.seed_user('maya@example.com',  v_demo_password, 'Maya Chen',      'Illustrator in Lisbon · cats, ramen & sketchbooks', 'user', true, 27);
  liam  := pg_temp.seed_user('liam@example.com',  v_demo_password, 'Liam O''Connor', 'Backend engineer. Weekend climber, weekday debugger.', 'user', false, 24);
  sofia := pg_temp.seed_user('sofia@example.com', v_demo_password, 'Sofía Martínez', 'Photographer chasing golden hour 📷', 'user', false, 19);
  noah  := pg_temp.seed_user('noah@example.com',  v_demo_password, 'Noah Williams',  'Startup founder. Running on espresso and optimism.', 'user', true, 15);
  priya := pg_temp.seed_user('priya@example.com', v_demo_password, 'Priya Patel',    'Data scientist & amateur baker 🍰', 'user', false, 11);
  ethan := pg_temp.seed_user('ethan@example.com', v_demo_password, 'Ethan Brooks',   'Music producer from Austin. Always looking for collabs.', 'user', false, 6);
  admin := pg_temp.seed_user('admin@example.com', v_demo_password, 'Jordan Admin',   'Keeping Parley friendly.', 'admin', false, 40);

  -- Personal test accounts -----------------------------------------------------
  me       := pg_temp.seed_user(v_local || '@' || v_domain,          v_personal_password, 'Tester One',   'My main test account', 'user', false, 1);
  me2      := pg_temp.seed_user(v_local || '+parley2@' || v_domain,  v_personal_password, 'Tester Two',   'Second window for real-time tests', 'user', false, 1);
  me_admin := pg_temp.seed_user(v_local || '+admin@' || v_domain,    v_personal_password, 'Tester Admin', 'Admin test account', 'admin', false, 1);

  -- Scripted conversations (oldest first) -------------------------------------
  c := pg_temp.seed_conv(alex, maya);
  perform pg_temp.seed_msg(c, maya, 'Hey Alex! Are we still on for dinner this week?', 2*d + 40);
  perform pg_temp.seed_msg(c, alex, 'Yes! Thursday works best for me', 2*d + 32);
  perform pg_temp.seed_msg(c, maya, 'Thursday it is. Any cuisine you''re craving?', 2*d + 30);
  perform pg_temp.seed_msg(c, alex, 'Ramen. Definitely ramen.', 2*d + 25);
  perform pg_temp.seed_msg(c, maya, 'Found a new place near the river — the reviews are great', 3*h);
  perform pg_temp.seed_msg(c, maya, 'They open at 6:30, should we do 7?', 3*h - 2);
  perform pg_temp.seed_msg(c, alex, 'Perfect, see you at 7 then! 🍜', 2*h);
  perform pg_temp.seed_msg(c, maya, 'Also — I finished the poster sketches, want a sneak peek tomorrow?', 12);
  perform pg_temp.seed_msg(c, maya, 'No pressure, just excited 😄', 11);
  perform pg_temp.seed_read(c, alex, 7);

  c := pg_temp.seed_conv(alex, liam);
  perform pg_temp.seed_msg(c, liam, 'Quick one: did the staging deploy go through on your side?', 5*d);
  perform pg_temp.seed_msg(c, alex, 'It did — the new onboarding flow is live there', 5*d - 20);
  perform pg_temp.seed_msg(c, liam, 'Nice. I''ll run the load tests tonight', 5*d - 18);
  perform pg_temp.seed_msg(c, alex, 'Sent you the updated Figma link for the settings page', 6*h);
  perform pg_temp.seed_msg(c, liam, 'Got it, looks clean. Shipping the API changes tomorrow 🚀', 5*h);
  perform pg_temp.seed_read(c);

  c := pg_temp.seed_conv(alex, sofia);
  perform pg_temp.seed_msg(c, sofia, 'I edited the photos from Saturday''s shoot', d + 3*h);
  perform pg_temp.seed_msg(c, alex, 'Can''t wait to see them!', d + 2*h);
  perform pg_temp.seed_msg(c, sofia, 'The sunset ones came out amazing — sending the folder tonight', 45);
  perform pg_temp.seed_read(c, alex, 2);

  c := pg_temp.seed_conv(alex, noah);
  perform pg_temp.seed_msg(c, noah, 'Thanks again for the intro to the design studio', 3*d);
  perform pg_temp.seed_msg(c, alex, 'Of course! Let me know how the call goes', 3*d - 30);
  perform pg_temp.seed_msg(c, noah, 'Went great. They''re sending a proposal on Monday', 2*d);
  perform pg_temp.seed_msg(c, alex, 'Love to hear it 🙌', 2*d - 10);
  perform pg_temp.seed_read(c);

  c := pg_temp.seed_conv(alex, priya);
  perform pg_temp.seed_msg(c, priya, 'Is the 3pm still good for the dashboard review?', 4*d);
  perform pg_temp.seed_msg(c, alex, 'Can we move it to 4? Back-to-back until then', 4*d - 15);
  perform pg_temp.seed_msg(c, priya, 'Sure, 4 works 👍', 4*d - 14);
  perform pg_temp.seed_read(c);

  c := pg_temp.seed_conv(maya, sofia);
  perform pg_temp.seed_msg(c, sofia, 'Coffee on Sunday?', 2*d);
  perform pg_temp.seed_msg(c, maya, 'Always. The usual place?', 2*d - 5);
  perform pg_temp.seed_msg(c, sofia, 'Yes! 10am', 2*d - 4);
  perform pg_temp.seed_read(c);

  -- The conversation behind the sample report
  c := pg_temp.seed_conv(priya, ethan);
  perform pg_temp.seed_msg(c, ethan, 'Hey, I saw your profile — want to collab on a track?', 6*d);
  perform pg_temp.seed_msg(c, priya, 'Thanks, but I''m not really a musician 😅', 6*d - 30);
  perform pg_temp.seed_msg(c, ethan, 'Come on, everyone can make music. Send me your number', 6*d - 25);
  perform pg_temp.seed_msg(c, ethan, 'Hello??', 5*d);
  perform pg_temp.seed_msg(c, ethan, 'Why are you ignoring me', 5*d - 1);
  perform pg_temp.seed_msg(c, priya, 'Please stop messaging me.', 5*d - 2);
  perform pg_temp.seed_read(c);
  insert into public.reports (reporter_id, reported_user_id, conversation_id, reason, details)
  values (priya, ethan, c, 'harassment', 'Kept asking for my phone number after I said no.');

  -- Your personal accounts: a chat between them, plus Maya and Liam saying hi
  c := pg_temp.seed_conv(me, me2);
  perform pg_temp.seed_msg(c, me2, 'Hi! This is Tester Two — reply from the other window 👋', 5);
  c := pg_temp.seed_conv(me, maya);
  perform pg_temp.seed_msg(c, maya, 'Welcome to Parley! Say hi anytime.', 30);
  c := pg_temp.seed_conv(me, liam);
  perform pg_temp.seed_msg(c, liam, 'Welcome aboard 👋 Try sending me a photo!', 25);

  -- Background chatter over 14 days so the admin chart has a shape ------------
  foreach pair slice 1 in array array[[maya, liam], [liam, noah], [sofia, priya], [noah, priya], [liam, sofia]] loop
    c := pg_temp.seed_conv(pair[1], pair[2]);
    for rows_to_insert in
      select (case when random() > 0.5 then pair[1] else pair[2] end) as sender,
             small_talk[1 + floor(random() * array_length(small_talk, 1))::int] as body,
             day * d + 2*h + floor(random() * 10 * h)::int as ago
      from generate_series(13, 0, -1) as day,
           lateral generate_series(1, 3 + floor(random() * 7)::int + (day * 0)) as n
      order by 3 desc
    loop
      perform pg_temp.seed_msg(c, rows_to_insert.sender, rows_to_insert.body, rows_to_insert.ago);
    end loop;
    perform pg_temp.seed_read(c);
  end loop;

  raise notice 'Demo data ready: % users, % conversations, % messages',
    (select count(*) from public.profiles), (select count(*) from public.conversations), (select count(*) from public.messages);
end $$;

select p.display_name, u.email, p.role,
       (select count(*) from public.conversation_members m where m.user_id = p.id) as conversations
from public.profiles p join auth.users u on u.id = p.id
order by p.role desc, u.email;
