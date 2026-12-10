-- =============================================================================
-- Parley — Storage buckets and Realtime configuration
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Storage
--   avatars      public bucket, path: <user_id>/<file>          (max 2 MB)
--   chat-images  private bucket, path: <conversation_id>/<user_id>/<file> (max 5 MB)
-- Type/size are enforced by the bucket itself, and validated again client-side.
-- -----------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('avatars', 'avatars', true, 2097152, array['image/jpeg', 'image/png', 'image/webp']),
  ('chat-images', 'chat-images', false, 5242880, array['image/jpeg', 'image/png', 'image/webp', 'image/gif'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Safely extract the conversation id from "<conversation_id>/<user_id>/<file>".
create or replace function public.storage_path_conversation_id(p_name text)
returns uuid
language plpgsql
immutable
set search_path = ''
as $$
begin
  return split_part(p_name, '/', 1)::uuid;
exception when others then
  return null;
end;
$$;

grant execute on function public.storage_path_conversation_id(text) to authenticated;

create policy "avatar images are publicly readable"
  on storage.objects for select
  using (bucket_id = 'avatars');

create policy "users upload their own avatar"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "users update their own avatar"
  on storage.objects for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "users delete their own avatar"
  on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "members read chat images"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'chat-images'
    and (
      public.is_conversation_member(public.storage_path_conversation_id(name))
      or public.can_review_conversation(public.storage_path_conversation_id(name))
    )
  );

create policy "members upload chat images to their own folder"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'chat-images'
    and public.is_conversation_member(public.storage_path_conversation_id(name))
    and (storage.foldername(name))[2] = (select auth.uid())::text
    and not public.is_blocked_in_conversation(public.storage_path_conversation_id(name))
  );

-- -----------------------------------------------------------------------------
-- Realtime: Postgres Changes
-- Realtime evaluates the RLS policies above for every subscriber, so each user
-- only receives changes for conversations they belong to.
-- -----------------------------------------------------------------------------
alter publication supabase_realtime add table public.messages;
alter publication supabase_realtime add table public.conversation_members;

-- -----------------------------------------------------------------------------
-- Realtime: Broadcast + Presence authorization (private channels)
--   conversation:<id>  typing indicator + "in this chat" presence (members only)
--   online             global "who is online" presence (any signed-in user)
-- -----------------------------------------------------------------------------
create or replace function public.realtime_topic_conversation_id(p_topic text)
returns uuid
language plpgsql
immutable
set search_path = ''
as $$
begin
  if p_topic like 'conversation:%' then
    return substr(p_topic, length('conversation:') + 1)::uuid;
  end if;
  return null;
exception when others then
  return null;
end;
$$;

grant execute on function public.realtime_topic_conversation_id(text) to authenticated;

create policy "members can listen to their conversation channels"
  on realtime.messages for select to authenticated
  using (
    realtime.messages.extension in ('broadcast', 'presence')
    and (
      (select realtime.topic()) = 'online'
      or public.is_conversation_member(public.realtime_topic_conversation_id((select realtime.topic())))
    )
  );

create policy "members can publish to their conversation channels"
  on realtime.messages for insert to authenticated
  with check (
    realtime.messages.extension in ('broadcast', 'presence')
    and (
      (select realtime.topic()) = 'online'
      or public.is_conversation_member(public.realtime_topic_conversation_id((select realtime.topic())))
    )
  );
