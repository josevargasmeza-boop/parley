"use client";

import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

/**
 * A message waiting to be stored on the server. Every message goes through
 * the outbox — online or not — so there is exactly one send path to reason about.
 *
 * Persisted to localStorage: if the tab is closed while offline, queued text
 * messages are sent the next time the app opens. (Image *files* can't be
 * persisted, so they live in memory; see pendingFiles.)
 */
export type OutboxItem = {
  clientId: string;
  conversationId: string;
  senderId: string;
  body: string | null;
  hasImage: boolean;
  /** Set once the image upload succeeded, so a retry doesn't upload twice. */
  imagePath: string | null;
  createdAt: string;
  attempts: number;
  state: "queued" | "sending" | "failed";
  error?: string | null;
};

type OutboxState = {
  items: OutboxItem[];
  enqueue: (item: OutboxItem) => void;
  update: (clientId: string, patch: Partial<OutboxItem>) => void;
  remove: (clientId: string) => void;
  clear: () => void;
};

export const useOutboxStore = create<OutboxState>()(
  persist(
    (set) => ({
      items: [],
      enqueue: (item) =>
        set((s) => (s.items.some((i) => i.clientId === item.clientId) ? s : { items: [...s.items, item] })),
      update: (clientId, patch) =>
        set((s) => ({ items: s.items.map((i) => (i.clientId === clientId ? { ...i, ...patch } : i)) })),
      remove: (clientId) => set((s) => ({ items: s.items.filter((i) => i.clientId !== clientId) })),
      clear: () => set({ items: [] }),
    }),
    {
      name: "parley-outbox-v1",
      storage: createJSONStorage(() => localStorage),
      partialize: (s) => ({ items: s.items }),
      // A tab that closed mid-send leaves items in "sending": requeue them.
      merge: (persisted, current) => {
        const items = ((persisted as Partial<OutboxState> | undefined)?.items ?? []).map((i) =>
          i.state === "sending" ? { ...i, state: "queued" as const } : i,
        );
        return { ...current, items };
      },
    },
  ),
);

/** Image files for queued messages (not serialisable, so kept in memory). */
export const pendingFiles = new Map<string, File>();
