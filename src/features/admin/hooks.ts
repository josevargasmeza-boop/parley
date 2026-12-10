"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { useSession } from "@/features/auth/session-context";
import type { ReportStatus } from "@/types/domain";
import { fetchAdminMetrics, fetchAdminUsers, fetchReportDetail, fetchReports, updateReport } from "./api";

export function useAdminMetrics(days = 14) {
  return useQuery({ queryKey: ["admin", "metrics", days], queryFn: () => fetchAdminMetrics(getSupabaseBrowserClient(), days) });
}

export function useAdminUsers(search: string, page: number) {
  return useQuery({
    queryKey: ["admin", "users", search, page],
    queryFn: () => fetchAdminUsers(getSupabaseBrowserClient(), search, page),
    placeholderData: keepPreviousData,
  });
}

export function useReports(status: ReportStatus | "all") {
  return useQuery({ queryKey: ["admin", "reports", status], queryFn: () => fetchReports(getSupabaseBrowserClient(), status) });
}

export function useReportDetail(reportId: string) {
  return useQuery({ queryKey: ["admin", "report", reportId], queryFn: () => fetchReportDetail(getSupabaseBrowserClient(), reportId) });
}

export function useUpdateReport(reportId: string) {
  const { userId } = useSession();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (patch: { status: ReportStatus; admin_note?: string | null }) =>
      updateReport(getSupabaseBrowserClient(), reportId, userId, patch),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ["admin"] }),
  });
}
