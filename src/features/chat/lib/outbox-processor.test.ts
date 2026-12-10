import { beforeEach, describe, expect, it, vi } from "vitest";
import type { MessageRow } from "@/types/database";
import type { OutboxItem } from "../store/outbox-store";
import { ME, outboxItem, row } from "../../../../tests/factories";
import { createOutboxProcessor, type OutboxDeps } from "./outbox-processor";

const networkError = () => new TypeError("Failed to fetch");

/**
 * Fake backend with the same idempotency guarantee as the real send_message
 * RPC: (sender, client_id) is unique, so re-sending returns the stored row.
 */
function fakeServer() {
  const stored = new Map<string, MessageRow>();
  let seq = 0;
  return {
    stored,
    send: vi.fn(async (item: OutboxItem) => {
      const existing = stored.get(item.clientId);
      if (existing) return existing;
      const r = row({ seq: ++seq, client_id: item.clientId, sender_id: item.senderId, body: item.body, image_path: item.imagePath });
      stored.set(item.clientId, r);
      return r;
    }),
  };
}

function setup(overrides: Partial<OutboxDeps> = {}) {
  let items: OutboxItem[] = [];
  const server = fakeServer();
  let online = true;
  const deps: OutboxDeps = {
    getItems: () => items,
    updateItem: (id, patch) => (items = items.map((i) => (i.clientId === id ? { ...i, ...patch } : i))),
    removeItem: (id) => (items = items.filter((i) => i.clientId !== id)),
    getFile: () => undefined,
    uploadImage: vi.fn(async (item) => `${item.conversationId}/${item.senderId}/${item.clientId}.jpg`),
    sendMessage: server.send,
    onConfirmed: vi.fn(),
    onFailed: vi.fn(),
    canSend: () => online,
    currentUserId: () => ME,
    random: () => 0,
    ...overrides,
  };
  return {
    deps,
    server,
    processor: createOutboxProcessor(deps),
    enqueue: (...list: OutboxItem[]) => (items = [...items, ...list]),
    items: () => items,
    setOnline: (v: boolean) => (online = v),
  };
}

describe("outbox processor", () => {
  beforeEach(() => vi.useRealTimers());

  it("sends queued messages in creation order and empties the queue", async () => {
    const t = setup();
    t.enqueue(
      outboxItem({ clientId: "b", body: "second", createdAt: "2026-01-01T00:00:02Z" }),
      outboxItem({ clientId: "a", body: "first", createdAt: "2026-01-01T00:00:01Z" }),
    );

    const result = await t.processor.flush();

    expect(result).toEqual({ sent: 2, failed: 0, remaining: 0 });
    expect(t.server.send.mock.calls.map(([i]) => i.body)).toEqual(["first", "second"]);
    expect(t.deps.onConfirmed).toHaveBeenCalledTimes(2);
    expect(t.items()).toHaveLength(0);
  });

  it("keeps messages queued while offline and sends them when the network returns", async () => {
    const t = setup();
    t.setOnline(false);
    t.enqueue(outboxItem({ clientId: "x" }));

    await t.processor.flush();
    expect(t.server.send).not.toHaveBeenCalled();
    expect(t.items()[0].state).toBe("queued");

    t.setOnline(true);
    await t.processor.flush();
    expect(t.server.stored.size).toBe(1);
    expect(t.items()).toHaveLength(0);
  });

  it("on a network error: stops (preserving order), requeues, and retries with backoff", async () => {
    vi.useFakeTimers();
    const t = setup();
    t.server.send.mockRejectedValueOnce(networkError());
    t.enqueue(outboxItem({ clientId: "1", createdAt: "2026-01-01T00:00:01Z" }), outboxItem({ clientId: "2", createdAt: "2026-01-01T00:00:02Z" }));

    await t.processor.flush();
    expect(t.server.send).toHaveBeenCalledTimes(1); // message 2 waited behind 1
    expect(t.items().map((i) => [i.clientId, i.state, i.attempts])).toEqual([
      ["1", "queued", 1],
      ["2", "queued", 0],
    ]);

    await vi.advanceTimersByTimeAsync(1000); // retry after backoff (random()=0 → 500ms floor)
    expect(t.items()).toHaveLength(0);
    expect([...t.server.stored.keys()]).toEqual(["1", "2"]);
  });

  it("does NOT duplicate when the server stored the message but the response was lost", async () => {
    const t = setup();
    // First attempt reaches the server, then the connection drops before the reply.
    t.server.send.mockImplementationOnce(async (item: OutboxItem) => {
      await fakeServerStore(t.server, item);
      throw networkError();
    });
    t.enqueue(outboxItem({ clientId: "lost-ack" }));

    await t.processor.flush(); // fails (response lost)
    t.processor.cancelRetry();
    await t.processor.flush(); // retry with the SAME client id

    expect(t.server.stored.size).toBe(1);
    expect(t.deps.onConfirmed).toHaveBeenCalledTimes(1);
    expect(t.items()).toHaveLength(0);
  });

  it("marks permanent errors as failed and continues with the next message", async () => {
    const t = setup();
    t.server.send.mockRejectedValueOnce({ code: "42501", message: "new row violates row-level security policy" });
    t.enqueue(outboxItem({ clientId: "blocked", createdAt: "2026-01-01T00:00:01Z" }), outboxItem({ clientId: "ok", createdAt: "2026-01-01T00:00:02Z" }));

    const result = await t.processor.flush();

    expect(result).toEqual({ sent: 1, failed: 1, remaining: 0 });
    expect(t.items()).toEqual([expect.objectContaining({ clientId: "blocked", state: "failed", error: "You can't message this person." })]);
    expect(t.deps.onFailed).toHaveBeenCalledWith(expect.objectContaining({ clientId: "blocked" }), "You can't message this person.");
  });

  it("uploads an image once, even if sending the message itself needs a retry", async () => {
    const file = new File(["x"], "p.jpg", { type: "image/jpeg" });
    const t = setup({ getFile: () => file });
    t.server.send.mockRejectedValueOnce(networkError());
    t.enqueue(outboxItem({ clientId: "img", hasImage: true, body: null }));

    await t.processor.flush();
    t.processor.cancelRetry();
    await t.processor.flush();

    expect(t.deps.uploadImage).toHaveBeenCalledTimes(1);
    expect(t.server.stored.get("img")?.image_path).toBe(`${"33333333-3333-4333-8333-333333333333"}/${ME}/img.jpg`);
  });

  it("fails an image message whose file was lost on reload", async () => {
    const t = setup();
    t.enqueue(outboxItem({ clientId: "gone", hasImage: true }));
    await t.processor.flush();
    expect(t.items()[0].state).toBe("failed");
    expect(t.server.send).not.toHaveBeenCalled();
  });

  it("is single-flight: concurrent flushes never send the same message twice", async () => {
    const t = setup();
    t.enqueue(outboxItem({ clientId: "once" }));
    await Promise.all([t.processor.flush(), t.processor.flush(), t.processor.flush()]);
    expect(t.server.send).toHaveBeenCalledTimes(1);
  });

  it("only sends the signed-in user's items", async () => {
    const t = setup();
    t.enqueue(outboxItem({ clientId: "someone-else", senderId: "other-user" }));
    await t.processor.flush();
    expect(t.server.send).not.toHaveBeenCalled();
  });
});

async function fakeServerStore(server: ReturnType<typeof fakeServer>, item: OutboxItem) {
  server.stored.set(item.clientId, row({ seq: 99, client_id: item.clientId, sender_id: item.senderId }));
}
