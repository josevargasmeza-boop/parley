import { describe, expect, it } from "vitest";
import { messageFromRow } from "@/types/domain";
import { ME, optimistic, row } from "../../../../tests/factories";
import { mergeMessages, newestSeq, oldestSeq } from "./messages";

describe("mergeMessages (dedupe)", () => {
  it("replaces the optimistic message with the server row matched by clientId", () => {
    const pending = optimistic({ clientId: "c-1", body: "hi" });
    const server = messageFromRow(row({ seq: 10, client_id: "c-1", sender_id: ME, body: "hi", id: "srv-uuid" }));

    const result = mergeMessages([pending], [server]);

    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({ id: "srv-uuid", clientId: "c-1", seq: 10, pending: false });
  });

  it("stores a message once even if it arrives twice (realtime + catch-up)", () => {
    const m = messageFromRow(row({ seq: 5 }));
    const once = mergeMessages([], [m]);
    const twice = mergeMessages(once, [m, { ...m }]);
    expect(twice).toHaveLength(1);
  });

  it("never downgrades a confirmed message back to pending", () => {
    const confirmed = messageFromRow(row({ seq: 7, client_id: "c-7", sender_id: ME }));
    const stalePending = optimistic({ clientId: "c-7" });
    const result = mergeMessages([confirmed], [stalePending]);
    expect(result[0].seq).toBe(7);
    expect(result[0].pending).toBe(false);
  });

  it("keeps the local image preview when the server row replaces it", () => {
    const pending = optimistic({ clientId: "c-img", localImageUrl: "blob:preview" });
    const server = messageFromRow(row({ seq: 3, client_id: "c-img", sender_id: ME, image_path: "x/y/c-img.jpg" }));
    const [merged] = mergeMessages([pending], [server]);
    expect(merged.localImageUrl).toBe("blob:preview");
    expect(merged.imagePath).toBe("x/y/c-img.jpg");
  });

  it("orders by server seq, with pending messages last", () => {
    const pending = optimistic({ clientId: "p", createdAt: "2026-01-01T00:00:00.000Z" });
    const result = mergeMessages([], [pending, messageFromRow(row({ seq: 9 })), messageFromRow(row({ seq: 2 }))]);
    expect(result.map((m) => m.seq)).toEqual([2, 9, null]);
  });

  it("computes cursors for pagination and catch-up", () => {
    const list = [row({ seq: 4 }), row({ seq: 12 }), row({ seq: 8 })].map(messageFromRow);
    expect(newestSeq(list)).toBe(12);
    expect(oldestSeq(list)).toBe(4);
    expect(newestSeq([])).toBe(0);
    expect(oldestSeq([optimistic({ clientId: "x" })])).toBeNull();
  });
});
