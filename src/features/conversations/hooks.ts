"use client";

import { useQuery } from "@tanstack/react-query";
import { getSupabaseBrowserClient, type TypedSupabaseClient } from "@/lib/supabase/client";
import type { ConversationSummary } from "@/types/domain";
import { totalUnread } from "./lib/cache";

export const conversationKeys = {
  all: ["conversations"] as const,
};

export async function fetchConversations(supabase: TypedSupabaseClient): Promise<ConversationSummary[]> {
  const { data, error } = await supabase.rpc("get_my_conversations");
  if (error) throw error;
  return data ?? [];
}

export function useConversations() {
  return useQuery({
    queryKey: conversationKeys.all,
    queryFn: () => fetchConversations(getSupabaseBrowserClient()),
  });
}

export function useConversation(conversationId: string) {
  const query = useConversations();
  return { ...query, data: query.data?.find((c) => c.conversation_id === conversationId) };
}

export function useTotalUnread() {
  const { data } = useConversations();
  return totalUnread(data);
}
