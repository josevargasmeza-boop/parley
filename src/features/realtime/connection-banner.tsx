"use client";

import { useEffect, useRef, useState } from "react";
import { CloudOff, RefreshCw, Wifi } from "lucide-react";
import { cn } from "@/lib/utils";
import { getChatServices } from "@/features/chat/services";
import { useOutboxStore } from "@/features/chat/store/outbox-store";
import { useConnectionStore } from "./connection-store";

function useSecondsUntil(target: number | null) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!target) return;
    const id = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(id);
  }, [target]);
  return target ? Math.max(0, Math.ceil((target - now) / 1000)) : null;
}

/**
 * Thin status bar shown above the app whenever the realtime connection is not
 * healthy, plus a short "Back online" confirmation after recovering.
 */
export function ConnectionBanner() {
  const status = useConnectionStore((s) => s.status);
  const nextRetryAt = useConnectionStore((s) => s.nextRetryAt);
  const attempt = useConnectionStore((s) => s.attempt);
  const queued = useOutboxStore((s) => s.items.filter((i) => i.state !== "failed").length);
  const seconds = useSecondsUntil(status === "reconnecting" ? nextRetryAt : null);

  // Show "Back online" for 2.5s after recovering from a problem.
  const [showRecovered, setShowRecovered] = useState(false);
  const hadProblem = useRef(false);
  useEffect(() => {
    if (status === "offline" || status === "reconnecting") hadProblem.current = true;
    if (status === "online" && hadProblem.current) {
      hadProblem.current = false;
      setShowRecovered(true);
      const id = setTimeout(() => setShowRecovered(false), 2500);
      return () => clearTimeout(id);
    }
  }, [status]);

  // Avoid flashing a banner during the very first connect.
  const [initialGrace, setInitialGrace] = useState(true);
  useEffect(() => {
    const id = setTimeout(() => setInitialGrace(false), 4000);
    return () => clearTimeout(id);
  }, []);

  const queuedText = queued > 0 ? ` ${queued} message${queued === 1 ? "" : "s"} will be sent automatically.` : "";

  let content: React.ReactNode = null;
  let tone = "";

  if (status === "offline") {
    tone = "bg-zinc-800 text-white dark:bg-zinc-200 dark:text-zinc-900";
    content = (
      <>
        <CloudOff className="size-4 shrink-0" aria-hidden="true" />
        <span>
          You&apos;re offline.{queuedText || " Messages you send will be queued."}
        </span>
      </>
    );
  } else if (status === "reconnecting" || (status === "connecting" && !initialGrace)) {
    tone = "bg-warning text-white dark:text-zinc-900";
    content = (
      <>
        <RefreshCw className="size-4 shrink-0 animate-spin" aria-hidden="true" />
        <span>
          Reconnecting…
          {seconds !== null && seconds > 0 ? ` retrying in ${seconds}s (attempt ${attempt}).` : ""}
          {queuedText}
        </span>
        <button
          type="button"
          onClick={() => getChatServices()?.manager.retryNow()}
          className="ml-auto shrink-0 rounded-md bg-white/20 px-2 py-0.5 text-xs font-semibold hover:bg-white/30"
        >
          Retry now
        </button>
      </>
    );
  } else if (showRecovered) {
    tone = "bg-success text-white dark:text-zinc-900";
    content = (
      <>
        <Wifi className="size-4 shrink-0" aria-hidden="true" />
        <span>Back online — synced.</span>
      </>
    );
  }

  if (!content) return null;

  return (
    <div role="status" aria-live="polite" className={cn("flex animate-slide-down items-center gap-2 px-4 py-2 text-sm font-medium", tone)}>
      {content}
    </div>
  );
}
