import type { TypedSupabaseClient } from "@/lib/supabase/client";
import type { ExploreProfileRow } from "@/types/database";

export async function fetchExploreProfiles(supabase: TypedSupabaseClient, search: string): Promise<ExploreProfileRow[]> {
  const { data, error } = await supabase.rpc("explore_profiles", { p_search: search || null, p_limit: 60 });
  if (error) throw error;
  return data ?? [];
}

/** Opens (or reuses) the 1:1 conversation with another user. */
export async function startConversation(supabase: TypedSupabaseClient, otherUserId: string): Promise<string> {
  const { data, error } = await supabase.rpc("start_conversation", { p_other_user_id: otherUserId });
  if (error) throw error;
  return data;
}
