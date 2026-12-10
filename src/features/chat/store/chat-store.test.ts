import { beforeEach, describe, expect, it } from "vitest";
import { CONV, ME, optimistic, row } from "../../../../tests/factories";
import { useChatStore } from "./chat-store";

const store = () => useChatStore.getState();
const messages = () => store().conversations[CONV]?.messages ?? [];

describe("chat store", () => {
  beforeEach(() => store().reset());

  it("optimistic send: appears instantly, then is replaced in place by the server row", () => {
    store().loadInitial(CONV, [row({ seq: 1 })], false);
    store().addOptimistic(optimistic({ clientId: "c-1", body: "On my way" }));

    expect(messages()).toHaveLength(2);
    expect(messages()[1]).toMatchObject({ id: "temp-c-1", pending: true, seq: null });

    store().confirm("c-1", row({ seq: 2, id: "server-id", client_id: "c-1", sender_id: ME, body: "On my way" }));

    expect(messages()).toHaveLength(2);
    expect(messages()[1]).toMatchObject({ id: "server-id", clientId: "c-1", pending: false, seq: 2 });
  });

  it("ignores the realtime echo of my own message after confirm (no duplicate)", () => {
    store().loadInitial(CONV, [], false);
    store().addOptimistic(optimistic({ clientId: "c-2" }));
    const serverRow = row({ seq: 5, client_id: "c-2", sender_id: ME });

    store().receive([serverRow]); // echo can even arrive BEFORE the RPC response…
    store().confirm("c-2", serverRow); // …and then the response

    expect(messages()).toHaveLength(1);
    expect(messages()[0].seq).toBe(5);
  });

  it("ignores realtime rows for conversations whose history isn't loaded yet", () => {
    store().receive([row({ seq: 3 })]);
    expect(store().conversations[CONV]).toBeUndefined();
  });

  it("prepends older pages without duplicates", () => {
    store().loadInitial(CONV, [row({ seq: 30, id: "m30" }), row({ seq: 31, id: "m31" })], true);
    store().prependOlder(CONV, [row({ seq: 28, id: "m28" }), row({ seq: 29, id: "m29" }), row({ seq: 30, id: "m30" })], false);
    expect(messages().map((m) => m.seq)).toEqual([28, 29, 30, 31]);
    expect(store().conversations[CONV].hasMore).toBe(false);
  });

  it("marks failed and back to pending on retry", () => {
    store().loadInitial(CONV, [], false);
    store().addOptimistic(optimistic({ clientId: "c-3" }));
    store().markFailed(CONV, "c-3", "You can't message this person.");
    expect(messages()[0]).toMatchObject({ failed: true, pending: false });
    store().markPending(CONV, "c-3");
    expect(messages()[0]).toMatchObject({ failed: false, pending: true });
  });

  it("peer cursors only move forward", () => {
    store().setPeerCursors(CONV, { lastReadSeq: 10, lastDeliveredSeq: 12 });
    store().setPeerCursors(CONV, { lastReadSeq: 4, lastDeliveredSeq: 5 });
    expect(store().conversations[CONV].peer).toEqual({ lastReadSeq: 10, lastDeliveredSeq: 12 });
  });
});
