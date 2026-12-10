import type { TypedSupabaseClient } from "@/lib/supabase/client";
import type { ReportReason } from "@/types/domain";

export const REPORT_REASONS: { value: ReportReason; label: string }[] = [
  { value: "spam", label: "Spam or scam" },
  { value: "harassment", label: "Harassment or bullying" },
  { value: "inappropriate", label: "Inappropriate content" },
  { value: "impersonation", label: "Pretending to be someone else" },
  { value: "other", label: "Something else" },
];

export async function blockUser(supabase: TypedSupabaseClient, me: string, otherUserId: string) {
  const { error } = await supabase.from("blocks").upsert(
    { blocker_id: me, blocked_id: otherUserId },
    { onConflict: "blocker_id,blocked_id", ignoreDuplicates: true },
  );
  if (error) throw error;
}

export async function unblockUser(supabase: TypedSupabaseClient, me: string, otherUserId: string) {
  const { error } = await supabase.from("blocks").delete().eq("blocker_id", me).eq("blocked_id", otherUserId);
  if (error) throw error;
}

export async function listBlockedUsers(supabase: TypedSupabaseClient) {
  const { data: blocks, error } = await supabase.from("blocks").select("blocked_id, created_at").order("created_at", { ascending: false });
  if (error) throw error;
  if (!blocks.length) return [];

  const { data: profiles, error: profilesError } = await supabase
    .from("profiles")
    .select("id, display_name, avatar_url")
    .in(
      "id",
      blocks.map((b) => b.blocked_id),
    );
  if (profilesError) throw profilesError;
  const byId = new Map(profiles.map((p) => [p.id, p]));

  return blocks.map((b) => ({
    id: b.blocked_id,
    blockedAt: b.created_at,
    displayName: byId.get(b.blocked_id)?.display_name ?? "Unknown user",
    avatarUrl: byId.get(b.blocked_id)?.avatar_url ?? null,
  }));
}

export async function reportUser(
  supabase: TypedSupabaseClient,
  input: { reporterId: string; reportedUserId: string; conversationId?: string | null; reason: ReportReason; details?: string },
) {
  const { error } = await supabase.from("reports").insert({
    reporter_id: input.reporterId,
    reported_user_id: input.reportedUserId,
    conversation_id: input.conversationId ?? null,
    reason: input.reason,
    details: input.details?.trim() || null,
  });
  if (error) throw error;
}
