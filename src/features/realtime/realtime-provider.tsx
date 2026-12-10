"use client";

import { useEffect, type ReactNode } from "react";
import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { getSupabaseBrowserClient, type TypedSupabaseClient } from "@/lib/supabase/client";
import { useSession } from "@/features/auth/session-context";
import type { ConversationMemberRow, MessageRow } from "@/types/database";
import type { ConversationSummary } from "@/types/domain";
import { conversationKeys } from "@/features/conversations/hooks";
import { applyMemberToConversations, applyMessageToConversations } from "@/features/conversations/lib/cache";
import { fetchMessagesSince, markAllDelivered, sendMessageRpc, uploadChatImage } from "@/features/chat/api";
import { newestSeq } from "@/features/chat/lib/messages";
import { createOutboxProcessor } from "@/features/chat/lib/outbox-processor";
import { registerChatServices } from "@/features/chat/services";
import { useChatStore } from "@/features/chat/store/chat-store";
import { pendingFiles, useOutboxStore } from "@/features/chat/store/outbox-store";
import { ConnectionManager } from "./connection-manager";
import { useConnectionStore } from "./connection-store";
import { usePresenceStore } from "./presence-store";
import { createInboxTransport } from "./supabase-transport";

function debounce(fn: () => void, ms: number) {
  let t: ReturnType<typeof setTimeout> | null = null;
  const run = () => {
    if (t) clearTimeout(t);
    t = setTimeout(fn, ms);
  };
  run.cancel = () => t && clearTimeout(t);
  return run;
}

/**
 * Wires the realtime layer together for the signed-in user:
 *   ConnectionManager  ← inbox transport (Postgres Changes)
 *   OutboxProcessor    ← persistent queue of unsent messages
 *   resync()           ← catch-up fetch after every reconnect
 * and pushes every event into the Zustand chat store + TanStack Query cache.
 */
export function RealtimeProvider({ children }: { children: ReactNode }) {
  const { userId } = useSession();
  const queryClient = useQueryClient();

  useEffect(() => {
    const supabase = getSupabaseBrowserClient();
    const chat = useChatStore.getState;
    const ackDelivered = debounce(() => void markAllDelivered(supabase).catch(() => {}), 800);

    const handleMessage = (row: MessageRow) => {
      chat().receive([row]);
      updateInboxWithMessage(queryClient, row, userId);
      if (row.sender_id !== userId) ackDelivered();
    };

    const handleMember = (row: ConversationMemberRow, event: "INSERT" | "UPDATE") => {
      if (event === "INSERT") {
        void queryClient.invalidateQueries({ queryKey: conversationKeys.all });
        return;
      }
      if (row.user_id !== userId) {
        chat().setPeerCursors(row.conversation_id, {
          lastReadSeq: row.last_read_seq,
          lastDeliveredSeq: row.last_delivered_seq,
        });
      }
      queryClient.setQueryData<ConversationSummary[]>(conversationKeys.all, (list) =>
        list ? applyMemberToConversations(list, row, userId) : list,
      );
    };

    const processor = createOutboxProcessor({
      getItems: () => useOutboxStore.getState().items,
      updateItem: (id, patch) => useOutboxStore.getState().update(id, patch),
      removeItem: (id) => useOutboxStore.getState().remove(id),
      getFile: (id) => pendingFiles.get(id),
      uploadImage: (item, file) => uploadChatImage(supabase, item, file),
      sendMessage: (item) => sendMessageRpc(supabase, item),
      onConfirmed: (item, row) => {
        pendingFiles.delete(item.clientId);
        chat().confirm(item.clientId, row);
        updateInboxWithMessage(queryClient, row, userId);
      },
      onFailed: (item, reason) => chat().markFailed(item.conversationId, item.clientId, reason),
      canSend: () => manager.canReachNetwork(),
      currentUserId: () => userId,
    });

    const manager = new ConnectionManager({
      transport: createInboxTransport(supabase, userId, { onMessage: handleMessage, onMemberChange: handleMember }),
      resync: () => resync(supabase, queryClient),
      flushOutbox: () => processor.flush(),
      onStateChange: (state) => useConnectionStore.getState().set(state),
      isBrowserOnline: () => (typeof navigator === "undefined" ? true : navigator.onLine),
      onError: (error) => {
        if (process.env.NODE_ENV !== "production") console.warn("[realtime]", error);
      },
    });
    registerChatServices({ processor, manager });

    const onOnline = () => manager.handleBrowserOnline();
    const onOffline = () => manager.handleBrowserOffline();
    const onVisibility = () => document.visibilityState === "visible" && manager.handleVisible();
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    document.addEventListener("visibilitychange", onVisibility);

    manager.start();

    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
      document.removeEventListener("visibilitychange", onVisibility);
      ackDelivered.cancel();
      processor.cancelRetry();
      registerChatServices(null);
      void manager.stop();
      useChatStore.getState().reset();
    };
  }, [userId, queryClient]);

  useOnlinePresence(userId);

  return <>{children}</>;
}

function updateInboxWithMessage(queryClient: QueryClient, row: MessageRow, userId: string) {
  const activeConversationId = useChatStore.getState().activeConversationId;
  let unknown = false;
  queryClient.setQueryData<ConversationSummary[]>(conversationKeys.all, (list) => {
    if (!list) return list;
    const next = applyMessageToConversations(list, row, { myId: userId, activeConversationId });
    if (next === null) {
      unknown = true;
      return list;
    }
    return next;
  });
  if (unknown) void queryClient.invalidateQueries({ queryKey: conversationKeys.all });
}

/**
 * Catch-up after (re)connecting. For every conversation the user has open in
 * memory, fetch all messages newer than the newest one we hold. Rows are merged
 * by id/clientId, so anything we already have is simply ignored.
 */
async function resync(supabase: TypedSupabaseClient, queryClient: QueryClient) {
  const loaded = Object.entries(useChatStore.getState().conversations).filter(([, c]) => c.loaded);
  if (loaded.length > 0) {
    const since = Math.min(...loaded.map(([, c]) => newestSeq(c.messages)));
    const rows = await fetchMessagesSince(
      supabase,
      loaded.map(([id]) => id),
      since,
    );
    useChatStore.getState().receive(rows);
  }
  await queryClient.invalidateQueries({ queryKey: conversationKeys.all });
  await markAllDelivered(supabase).catch(() => {});
}

/** Global "who's online" presence, re-joined after every reconnect. */
function useOnlinePresence(userId: string) {
  const epoch = useConnectionStore((s) => s.epoch);
  const status = useConnectionStore((s) => s.status);
  const online = status === "online";

  useEffect(() => {
    if (!online) return;
    const supabase = getSupabaseBrowserClient();
    const channel = supabase.channel("online", { config: { private: true, presence: { key: userId } } });
    channel
      .on("presence", { event: "sync" }, () => {
        usePresenceStore.getState().setOnline(Object.keys(channel.presenceState()));
      })
      .subscribe((s) => {
        if (s === "SUBSCRIBED") void channel.track({ online_at: new Date().toISOString() });
      });
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [userId, online, epoch]);
}
