"use client";

import { useEffect, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import type { ChatMessage, ConversationSummary } from "@/types/domain";
import { conversationKeys } from "@/features/conversations/hooks";
import { markConversationReadInList } from "@/features/conversations/lib/cache";
import { markConversationRead } from "../api";

/**
 * While the conversation is open and the tab is visible, advance my read
 * cursor to the newest message from the other person. The other side sees ✓✓
 * turn blue via the conversation_members realtime update.
 */
export function useMarkRead(conversationId: string, messages: ChatMessage[], myId: string, enabled: boolean) {
  const queryClient = useQueryClient();
  const lastMarked = useRef(0);

  let newestIncoming = 0;
  for (const m of messages) if (m.senderId !== myId && m.seq !== null && m.seq > newestIncoming) newestIncoming = m.seq;

  useEffect(() => {
    lastMarked.current = 0;
  }, [conversationId]);

  useEffect(() => {
    if (!enabled) return;

    const mark = () => {
      if (document.visibilityState !== "visible") return;
      queryClient.setQueryData<ConversationSummary[]>(conversationKeys.all, (list) =>
        list ? markConversationReadInList(list, conversationId) : list,
      );
      if (newestIncoming <= lastMarked.current) return;
      const target = newestIncoming;
      lastMarked.current = target;
      markConversationRead(getSupabaseBrowserClient(), conversationId, target).catch(() => {
        lastMarked.current = 0; // try again on the next change
      });
    };

    const timer = setTimeout(mark, 300);
    document.addEventListener("visibilitychange", mark);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", mark);
    };
  }, [conversationId, newestIncoming, enabled, queryClient]);
}
