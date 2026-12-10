import type { TypedSupabaseClient } from "@/lib/supabase/client";
import type { MessageRow, ReportRow } from "@/types/database";
import type { ReportStatus } from "@/types/domain";

export type DailyPoint = { day: string; count: number };

export type AdminMetrics = {
  total_users: number;
  new_users_7d: number;
  total_messages: number;
  messages_24h: number;
  active_conversations_7d: number;
  open_reports: number;
  premium_users: number;
  messages_per_day: DailyPoint[];
  signups_per_day: DailyPoint[];
};

type MiniProfile = { id: string; display_name: string; avatar_url: string | null };
export type AdminReport = ReportRow & { reporter: MiniProfile | null; reported: MiniProfile | null };

const REPORT_SELECT =
  "*, reporter:profiles!reports_reporter_id_fkey(id, display_name, avatar_url), reported:profiles!reports_reported_user_id_fkey(id, display_name, avatar_url)";

export async function fetchAdminMetrics(supabase: TypedSupabaseClient, days = 14): Promise<AdminMetrics> {
  const { data, error } = await supabase.rpc("admin_metrics", { p_days: days });
  if (error) throw error;
  return data as unknown as AdminMetrics;
}

export async function fetchAdminUsers(supabase: TypedSupabaseClient, search: string, page: number, pageSize = 20) {
  const { data, error } = await supabase.rpc("admin_list_users", {
    p_search: search || null,
    p_limit: pageSize,
    p_offset: page * pageSize,
  });
  if (error) throw error;
  return { users: data ?? [], total: data?.[0]?.total_count ?? 0 };
}

export async function fetchReports(supabase: TypedSupabaseClient, status: ReportStatus | "all"): Promise<AdminReport[]> {
  let query = supabase.from("reports").select(REPORT_SELECT).order("created_at", { ascending: false }).limit(100);
  if (status !== "all") query = query.eq("status", status);
  const { data, error } = await query;
  if (error) throw error;
  return data as unknown as AdminReport[];
}

/**
 * A report plus the reported conversation. RLS only lets admins read a
 * conversation's messages while a report references it.
 */
export async function fetchReportDetail(supabase: TypedSupabaseClient, reportId: string) {
  const { data, error } = await supabase.from("reports").select(REPORT_SELECT).eq("id", reportId).single();
  if (error) throw error;
  const report = data as unknown as AdminReport;

  let messages: MessageRow[] = [];
  if (report.conversation_id) {
    const res = await supabase
      .from("messages")
      .select("*")
      .eq("conversation_id", report.conversation_id)
      .order("seq", { ascending: false })
      .limit(200);
    if (res.error) throw res.error;
    messages = res.data.reverse();
  }
  return { report, messages };
}

export async function updateReport(
  supabase: TypedSupabaseClient,
  reportId: string,
  adminId: string,
  patch: { status: ReportStatus; admin_note?: string | null },
) {
  const { error } = await supabase
    .from("reports")
    .update({ ...patch, reviewed_at: new Date().toISOString(), reviewed_by: adminId })
    .eq("id", reportId);
  if (error) throw error;
}
