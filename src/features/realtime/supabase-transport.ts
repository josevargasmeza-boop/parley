"use client";

import type { RealtimeChannel } from "@supabase/supabase-js";
import type { TypedSupabaseClient } from "@/lib/supabase/client";
import type { ConversationMemberRow, MessageRow } from "@/types/database";
import type { ChannelStatus, RealtimeTransport } from "./connection-manager";

type InboxHandlers = {
  onMessage: (row: MessageRow) => void;
  onMemberChange: (row: ConversationMemberRow, event: "INSERT" | "UPDATE") => void;
};

/**
 * The user's "inbox" channel: Postgres Changes for every message and
 * membership row the user is allowed to see. Realtime applies the table's RLS
 * policies per subscriber, so no client-side filter is needed for security.
 */
export function createInboxTransport(supabase: TypedSupabaseClient, userId: string, handlers: InboxHandlers): RealtimeTransport {
  let channel: RealtimeChannel | null = null;

  return {
    async connect(onStatus) {
      // Make sure the socket uses the current (possibly refreshed) access token.
      await supabase.realtime.setAuth();
      channel = supabase
        .channel(`inbox:${userId}:${Date.now()}`)
        .on("postgres_changes", { event: "INSERT", schema: "public", table: "messages" }, (payload) =>
          handlers.onMessage(payload.new as MessageRow),
        )
        .on("postgres_changes", { event: "INSERT", schema: "public", table: "conversation_members" }, (payload) =>
          handlers.onMemberChange(payload.new as ConversationMemberRow, "INSERT"),
        )
        .on("postgres_changes", { event: "UPDATE", schema: "public", table: "conversation_members" }, (payload) =>
          handlers.onMemberChange(payload.new as ConversationMemberRow, "UPDATE"),
        )
        .subscribe((status, error) => onStatus(status as ChannelStatus, error));
    },
    async disconnect() {
      const current = channel;
      channel = null;
      if (current) await supabase.removeChannel(current);
    },
  };
}
