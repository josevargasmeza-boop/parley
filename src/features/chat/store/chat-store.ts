"use client";

import { create } from "zustand";
import type { MessageRow } from "@/types/database";
import { messageFromRow, type ChatMessage, type PeerCursors } from "@/types/domain";
import { mergeMessages } from "../lib/messages";

export type ConversationState = {
  messages: ChatMessage[];
  /** First page of history has been fetched. Until then, realtime rows are ignored (history will include them). */
  loaded: boolean;
  hasMore: boolean;
  loadingOlder: boolean;
  peer: PeerCursors;
};

const emptyConversation = (): ConversationState => ({
  messages: [],
  loaded: false,
  hasMore: true,
  loadingOlder: false,
  peer: { lastReadSeq: 0, lastDeliveredSeq: 0 },
});

type ChatState = {
  conversations: Record<string, ConversationState>;
  activeConversationId: string | null;

  setActive: (conversationId: string | null) => void;
  /** First page of history (newest messages). Keeps any optimistic messages already present. */
  loadInitial: (conversationId: string, rows: MessageRow[], hasMore: boolean, pending?: ChatMessage[]) => void;
  /** Older page when scrolling up. */
  prependOlder: (conversationId: string, rows: MessageRow[], hasMore: boolean) => void;
  setLoadingOlder: (conversationId: string, loading: boolean) => void;
  /** Rows from realtime or a catch-up fetch. Idempotent. */
  receive: (rows: MessageRow[]) => void;
  addOptimistic: (message: ChatMessage) => void;
  /** Replace the optimistic message (matched by clientId) with the server row. */
  confirm: (clientId: string, row: MessageRow) => void;
  markFailed: (conversationId: string, clientId: string, error: string) => void;
  markPending: (conversationId: string, clientId: string) => void;
  removeMessage: (conversationId: string, clientId: string) => void;
  /** Cursors only move forward. */
  setPeerCursors: (conversationId: string, cursors: Partial<PeerCursors>) => void;
  reset: () => void;
};

function updateConversation(
  state: ChatState,
  conversationId: string,
  fn: (c: ConversationState) => ConversationState,
): Pick<ChatState, "conversations"> {
  const current = state.conversations[conversationId] ?? emptyConversation();
  return { conversations: { ...state.conversations, [conversationId]: fn(current) } };
}

export const useChatStore = create<ChatState>((set) => ({
  conversations: {},
  activeConversationId: null,

  setActive: (conversationId) => set({ activeConversationId: conversationId }),

  loadInitial: (conversationId, rows, hasMore, pending = []) =>
    set((s) =>
      updateConversation(s, conversationId, (c) => ({
        ...c,
        loaded: true,
        hasMore,
        messages: mergeMessages(mergeMessages(c.messages, rows.map(messageFromRow)), pending),
      })),
    ),

  prependOlder: (conversationId, rows, hasMore) =>
    set((s) =>
      updateConversation(s, conversationId, (c) => ({
        ...c,
        hasMore,
        loadingOlder: false,
        messages: mergeMessages(c.messages, rows.map(messageFromRow)),
      })),
    ),

  setLoadingOlder: (conversationId, loading) =>
    set((s) => updateConversation(s, conversationId, (c) => ({ ...c, loadingOlder: loading }))),

  receive: (rows) =>
    set((s) => {
      const byConversation = new Map<string, ChatMessage[]>();
      for (const row of rows) {
        const existing = s.conversations[row.conversation_id];
        if (!existing?.loaded) continue;
        const list = byConversation.get(row.conversation_id) ?? [];
        list.push(messageFromRow(row));
        byConversation.set(row.conversation_id, list);
      }
      if (byConversation.size === 0) return s;

      const conversations = { ...s.conversations };
      for (const [id, incoming] of byConversation) {
        const c = conversations[id];
        conversations[id] = { ...c, messages: mergeMessages(c.messages, incoming) };
      }
      return { conversations };
    }),

  addOptimistic: (message) =>
    set((s) =>
      updateConversation(s, message.conversationId, (c) => ({ ...c, messages: mergeMessages(c.messages, [message]) })),
    ),

  confirm: (_clientId, row) =>
    set((s) =>
      updateConversation(s, row.conversation_id, (c) => ({
        ...c,
        messages: mergeMessages(c.messages, [messageFromRow(row)]),
      })),
    ),

  markFailed: (conversationId, clientId, error) =>
    set((s) =>
      updateConversation(s, conversationId, (c) => ({
        ...c,
        messages: c.messages.map((m) => (m.clientId === clientId && m.seq === null ? { ...m, pending: false, failed: true, error } : m)),
      })),
    ),

  markPending: (conversationId, clientId) =>
    set((s) =>
      updateConversation(s, conversationId, (c) => ({
        ...c,
        messages: c.messages.map((m) => (m.clientId === clientId && m.seq === null ? { ...m, pending: true, failed: false, error: null } : m)),
      })),
    ),

  removeMessage: (conversationId, clientId) =>
    set((s) =>
      updateConversation(s, conversationId, (c) => ({
        ...c,
        messages: c.messages.filter((m) => !(m.clientId === clientId && m.seq === null)),
      })),
    ),

  setPeerCursors: (conversationId, cursors) =>
    set((s) =>
      updateConversation(s, conversationId, (c) => ({
        ...c,
        peer: {
          lastReadSeq: Math.max(c.peer.lastReadSeq, cursors.lastReadSeq ?? 0),
          lastDeliveredSeq: Math.max(c.peer.lastDeliveredSeq, cursors.lastDeliveredSeq ?? 0, cursors.lastReadSeq ?? 0),
        },
      })),
    ),

  reset: () => set({ conversations: {}, activeConversationId: null }),
}));
