import type { ChatMessage } from "@/types/domain";

export const tempIdFor = (clientId: string) => `temp-${clientId}`;

export function newClientId(): string {
  return crypto.randomUUID();
}

/**
 * Sort order: confirmed messages by server `seq`; optimistic messages (no seq
 * yet) always go after confirmed ones, in the order they were created.
 */
export function compareMessages(a: ChatMessage, b: ChatMessage): number {
  if (a.seq !== null && b.seq !== null) return a.seq - b.seq;
  if (a.seq !== null) return -1;
  if (b.seq !== null) return 1;
  return a.createdAt.localeCompare(b.createdAt);
}

/**
 * Merge incoming messages into a list, de-duplicating by BOTH server `id` and
 * `clientId`. This single function is what makes the chat idempotent:
 *  - the realtime echo of my own message replaces the optimistic copy
 *  - a message that arrives twice (realtime + catch-up fetch) is stored once
 *  - a retried send that the server already stored doesn't show twice
 *
 * A confirmed (server) version always wins over a pending one. Local-only
 * fields such as the image preview URL are preserved so the bubble doesn't flash.
 */
export function mergeMessages(existing: ChatMessage[], incoming: ChatMessage[]): ChatMessage[] {
  if (incoming.length === 0) return existing;

  const result = existing.slice();
  const byId = new Map<string, number>();
  const byClientId = new Map<string, number>();
  result.forEach((m, i) => {
    byId.set(m.id, i);
    byClientId.set(m.clientId, i);
  });

  for (const msg of incoming) {
    const index = byId.get(msg.id) ?? byClientId.get(msg.clientId);
    if (index === undefined) {
      byId.set(msg.id, result.length);
      byClientId.set(msg.clientId, result.length);
      result.push(msg);
      continue;
    }

    const current = result[index];
    // Never downgrade a confirmed message back to pending.
    if (current.seq !== null && msg.seq === null) continue;

    const merged: ChatMessage = { ...current, ...msg, localImageUrl: msg.localImageUrl ?? current.localImageUrl };
    result[index] = merged;
    byId.set(merged.id, index);
  }

  return result.sort(compareMessages);
}

/** Highest confirmed seq in a list (0 if none). */
export function newestSeq(messages: ChatMessage[]): number {
  let max = 0;
  for (const m of messages) if (m.seq !== null && m.seq > max) max = m.seq;
  return max;
}

/** Lowest confirmed seq in a list (null if none) — the cursor for older history. */
export function oldestSeq(messages: ChatMessage[]): number | null {
  let min: number | null = null;
  for (const m of messages) if (m.seq !== null && (min === null || m.seq < min)) min = m.seq;
  return min;
}
