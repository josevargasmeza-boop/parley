"use client";

import { useCallback, useEffect, useState } from "react";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import type { ChatMessage } from "@/types/domain";
import { getErrorMessage } from "@/lib/utils";
import { fetchMessagesPage } from "../api";
import { oldestSeq, tempIdFor } from "../lib/messages";
import { useChatStore } from "../store/chat-store";
import { pendingFiles, useOutboxStore } from "../store/outbox-store";

/** Messages still in the outbox for this conversation (e.g. queued before a reload). */
function pendingFromOutbox(conversationId: string): ChatMessage[] {
  return useOutboxStore
    .getState()
    .items.filter((i) => i.conversationId === conversationId)
    .map((i) => {
      const file = pendingFiles.get(i.clientId);
      return {
        id: tempIdFor(i.clientId),
        clientId: i.clientId,
        conversationId: i.conversationId,
        senderId: i.senderId,
        body: i.body,
        imagePath: i.imagePath,
        localImageUrl: file ? URL.createObjectURL(file) : null,
        createdAt: i.createdAt,
        seq: null,
        pending: i.state !== "failed",
        failed: i.state === "failed",
        error: i.error ?? null,
      };
    });
}

/**
 * Loads the newest page on first open and older pages on demand (scrolling up).
 * Results land in the Zustand chat store, which realtime events also write to.
 */
export function useChatHistory(conversationId: string) {
  const conversation = useChatStore((s) => s.conversations[conversationId]);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const loaded = conversation?.loaded ?? false;

  useEffect(() => {
    if (loaded) return;
    let cancelled = false;
    setError(null);
    fetchMessagesPage(getSupabaseBrowserClient(), conversationId, null)
      .then(({ rows, hasMore }) => {
        if (!cancelled) useChatStore.getState().loadInitial(conversationId, rows, hasMore, pendingFromOutbox(conversationId));
      })
      .catch((err: unknown) => !cancelled && setError(getErrorMessage(err, "Couldn't load messages")));
    return () => {
      cancelled = true;
    };
  }, [conversationId, loaded, reloadKey]);

  const loadOlder = useCallback(async () => {
    const store = useChatStore.getState();
    const c = store.conversations[conversationId];
    if (!c?.loaded || !c.hasMore || c.loadingOlder) return;
    store.setLoadingOlder(conversationId, true);
    try {
      const { rows, hasMore } = await fetchMessagesPage(getSupabaseBrowserClient(), conversationId, oldestSeq(c.messages));
      useChatStore.getState().prependOlder(conversationId, rows, hasMore);
    } catch {
      useChatStore.getState().setLoadingOlder(conversationId, false);
    }
  }, [conversationId]);

  const retry = useCallback(() => setReloadKey((k) => k + 1), []);

  return {
    messages: conversation?.messages ?? [],
    loaded,
    hasMore: conversation?.hasMore ?? false,
    loadingOlder: conversation?.loadingOlder ?? false,
    peer: conversation?.peer,
    error,
    retry,
    loadOlder,
  };
}
