"use client";

import { create } from "zustand";
import type { ConnectionState } from "./connection-manager";

type ConnectionStore = ConnectionState & {
  simulatedOffline: boolean;
  set: (state: Partial<ConnectionStore>) => void;
};

export const useConnectionStore = create<ConnectionStore>((set) => ({
  status: "connecting",
  attempt: 0,
  nextRetryAt: null,
  syncing: false,
  epoch: 0,
  simulatedOffline: false,
  set: (state) => set(state),
}));
