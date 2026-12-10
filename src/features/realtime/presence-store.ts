"use client";

import { create } from "zustand";

/** Ids of users currently online (global Presence channel). */
type PresenceState = {
  online: Set<string>;
  setOnline: (ids: Iterable<string>) => void;
};

export const usePresenceStore = create<PresenceState>((set) => ({
  online: new Set(),
  setOnline: (ids) => set({ online: new Set(ids) }),
}));

export const useOnlineUsers = () => usePresenceStore((s) => s.online);
export const useIsOnline = (userId: string | null | undefined) => usePresenceStore((s) => (userId ? s.online.has(userId) : false));
