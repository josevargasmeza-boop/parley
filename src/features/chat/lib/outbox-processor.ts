import type { MessageRow } from "@/types/database";
import type { OutboxItem } from "../store/outbox-store";
import { computeBackoff, DEFAULT_BACKOFF, type BackoffOptions } from "@/features/realtime/backoff";
import { describeSendError, isRetryableError } from "./errors";

export type OutboxDeps = {
  getItems: () => OutboxItem[];
  updateItem: (clientId: string, patch: Partial<OutboxItem>) => void;
  removeItem: (clientId: string) => void;
  getFile: (clientId: string) => File | undefined;
  uploadImage: (item: OutboxItem, file: File) => Promise<string>;
  /** Idempotent: the server dedupes on (sender_id, client_id). */
  sendMessage: (item: OutboxItem) => Promise<MessageRow>;
  onConfirmed: (item: OutboxItem, row: MessageRow) => void;
  onFailed: (item: OutboxItem, reason: string) => void;
  /** Whether it's worth trying the network right now. */
  canSend: () => boolean;
  /** Only flush the current user's items (the outbox is shared per browser). */
  currentUserId: () => string | null;
  backoff?: BackoffOptions;
  random?: () => number;
};

export type FlushResult = { sent: number; failed: number; remaining: number };

/**
 * Sends queued messages one at a time, oldest first, so order is preserved.
 *
 * - Success          → removed from the queue, optimistic bubble replaced by the server row.
 * - Retryable error  → stays queued; stop this run and retry later with backoff
 *                      (or immediately when the connection manager reconnects).
 * - Permanent error  → marked failed; the user can retry or discard it.
 *
 * Because every attempt reuses the same client_id, a request that actually
 * reached the server but whose response was lost (classic flaky-network case)
 * is NOT duplicated on retry — the server returns the row it already stored.
 */
export function createOutboxProcessor(deps: OutboxDeps) {
  let running: Promise<FlushResult> | null = null;
  let rerunRequested = false;
  let retryTimer: ReturnType<typeof setTimeout> | null = null;
  let retryAttempt = 0;

  function scheduleRetry() {
    if (retryTimer) return;
    const delay = computeBackoff(retryAttempt++, deps.backoff ?? DEFAULT_BACKOFF, deps.random);
    retryTimer = setTimeout(() => {
      retryTimer = null;
      void flush();
    }, delay);
  }

  function cancelRetry() {
    if (retryTimer) clearTimeout(retryTimer);
    retryTimer = null;
  }

  async function runOnce(): Promise<FlushResult> {
    let sent = 0;
    let failed = 0;
    const me = deps.currentUserId();

    const queue = deps
      .getItems()
      .filter((i) => i.state !== "failed" && i.senderId === me)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));

    for (const original of queue) {
      if (!deps.canSend()) break;
      // Re-read: the item may have been discarded while we were awaiting.
      let item = deps.getItems().find((i) => i.clientId === original.clientId);
      if (!item || item.state === "failed") continue;

      deps.updateItem(item.clientId, { state: "sending" });
      try {
        if (item.hasImage && !item.imagePath) {
          const file = deps.getFile(item.clientId);
          if (!file) {
            const reason = "The photo was lost when the page reloaded. Please send it again.";
            deps.updateItem(item.clientId, { state: "failed", error: reason });
            deps.onFailed(item, reason);
            failed++;
            continue;
          }
          const imagePath = await deps.uploadImage(item, file);
          deps.updateItem(item.clientId, { imagePath });
          item = { ...item, imagePath };
        }

        const row = await deps.sendMessage(item);
        deps.removeItem(item.clientId);
        deps.onConfirmed(item, row);
        sent++;
        retryAttempt = 0;
      } catch (error) {
        if (isRetryableError(error)) {
          deps.updateItem(item.clientId, { state: "queued", attempts: item.attempts + 1, error: null });
          if (deps.canSend()) scheduleRetry();
          break; // keep ordering: don't send later messages before this one
        }
        const reason = describeSendError(error);
        deps.updateItem(item.clientId, { state: "failed", attempts: item.attempts + 1, error: reason });
        deps.onFailed(item, reason);
        failed++;
      }
    }

    const remaining = deps.getItems().filter((i) => i.state !== "failed" && i.senderId === me).length;
    return { sent, failed, remaining };
  }

  /** Single-flight: concurrent calls share one run; a call during a run triggers one more pass. */
  function flush(): Promise<FlushResult> {
    cancelRetry();
    if (running) {
      rerunRequested = true;
      return running;
    }
    running = (async () => {
      let total: FlushResult = { sent: 0, failed: 0, remaining: 0 };
      do {
        rerunRequested = false;
        const r = await runOnce();
        total = { sent: total.sent + r.sent, failed: total.failed + r.failed, remaining: r.remaining };
      } while (rerunRequested && deps.canSend());
      return total;
    })().finally(() => {
      running = null;
    });
    return running;
  }

  return { flush, cancelRetry };
}

export type OutboxProcessor = ReturnType<typeof createOutboxProcessor>;
