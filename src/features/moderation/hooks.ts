"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { useSession } from "@/features/auth/session-context";
import type { ReportReason } from "@/types/domain";
import { blockUser, listBlockedUsers, reportUser, unblockUser } from "./api";

const blockedKey = ["blocked-users"] as const;

function useInvalidateAfterBlockChange() {
  const queryClient = useQueryClient();
  return () => {
    void queryClient.invalidateQueries({ queryKey: blockedKey });
    void queryClient.invalidateQueries({ queryKey: ["conversations"] });
    void queryClient.invalidateQueries({ queryKey: ["explore"] });
  };
}

export function useBlockedUsers() {
  return useQuery({ queryKey: blockedKey, queryFn: () => listBlockedUsers(getSupabaseBrowserClient()) });
}

export function useBlockUser() {
  const { userId } = useSession();
  const invalidate = useInvalidateAfterBlockChange();
  return useMutation({
    mutationFn: (otherUserId: string) => blockUser(getSupabaseBrowserClient(), userId, otherUserId),
    onSuccess: invalidate,
  });
}

export function useUnblockUser() {
  const { userId } = useSession();
  const invalidate = useInvalidateAfterBlockChange();
  return useMutation({
    mutationFn: (otherUserId: string) => unblockUser(getSupabaseBrowserClient(), userId, otherUserId),
    onSuccess: invalidate,
  });
}

export function useReportUser() {
  const { userId } = useSession();
  return useMutation({
    mutationFn: (input: { reportedUserId: string; conversationId?: string | null; reason: ReportReason; details?: string }) =>
      reportUser(getSupabaseBrowserClient(), { reporterId: userId, ...input }),
  });
}
