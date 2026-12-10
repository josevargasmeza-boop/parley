"use client";

import { Wifi, WifiOff } from "lucide-react";
import { cn } from "@/lib/utils";
import { getChatServices } from "@/features/chat/services";
import { useConnectionStore } from "./connection-store";

/**
 * Demo control: makes the app behave exactly as if the device lost its network
 * (socket closed, HTTP sends paused), so the offline queue, "Reconnecting…"
 * banner and catch-up sync can be shown live without touching DevTools.
 */
export function NetworkSimulatorToggle({ className }: { className?: string }) {
  const simulated = useConnectionStore((s) => s.simulatedOffline);

  function toggle() {
    const manager = getChatServices()?.manager;
    if (!manager) return;
    const next = !simulated;
    useConnectionStore.getState().set({ simulatedOffline: next });
    manager.setSimulatedOffline(next);
  }

  return (
    <button
      type="button"
      onClick={toggle}
      aria-pressed={simulated}
      title={simulated ? "Demo: restore network" : "Demo: simulate going offline"}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-xl px-2.5 py-2 text-xs font-medium transition-colors",
        simulated ? "bg-warning/15 text-warning" : "text-muted-fg hover:bg-surface-2 hover:text-fg",
        className,
      )}
    >
      {simulated ? <WifiOff className="size-4" /> : <Wifi className="size-4" />}
      <span className="hidden sm:inline">{simulated ? "Offline (demo)" : "Go offline"}</span>
    </button>
  );
}
