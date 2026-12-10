-- =============================================================================
-- Parley — explicit table privileges
-- New Supabase projects can be created with "Grant API access to new tables
-- automatically" turned OFF. These grants make the app work either way, and
-- document exactly what each role may do (RLS still decides which ROWS).
-- =============================================================================

grant usage on schema public to authenticated, service_role;

-- Signed-in users -------------------------------------------------------------
grant select on public.profiles, public.conversations, public.conversation_members,
                public.messages, public.blocks, public.reports
  to authenticated;

grant update (display_name, avatar_url, bio) on public.profiles to authenticated;
grant insert on public.messages to authenticated;
grant insert, delete on public.blocks to authenticated;
grant insert on public.reports to authenticated;
grant update (status, admin_note, reviewed_at, reviewed_by) on public.reports to authenticated;

-- Server-side scripts (seed, test accounts, Stripe webhook) ---------------------
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;
