import { describe, expect, it } from "vitest";
import { messageFromRow } from "@/types/domain";
import { ME, optimistic, row } from "../../../../tests/factories";
import { getMessageStatus } from "./status";
import { isRetryableError } from "./errors";

describe("getMessageStatus", () => {
  const sent = messageFromRow(row({ seq: 10, sender_id: ME }));

  it.each([
    ["sending", optimistic({ clientId: "a" }), { lastReadSeq: 0, lastDeliveredSeq: 0 }],
    ["failed", optimistic({ clientId: "b", pending: false, failed: true }), { lastReadSeq: 0, lastDeliveredSeq: 0 }],
    ["sent", sent, { lastReadSeq: 0, lastDeliveredSeq: 9 }],
    ["delivered", sent, { lastReadSeq: 9, lastDeliveredSeq: 10 }],
    ["read", sent, { lastReadSeq: 15, lastDeliveredSeq: 15 }],
  ] as const)("is %s", (expected, message, peer) => {
    expect(getMessageStatus(message, peer)).toBe(expected);
  });
});

describe("isRetryableError", () => {
  it("retries network failures and server errors", () => {
    expect(isRetryableError(new TypeError("Failed to fetch"))).toBe(true);
    expect(isRetryableError({ message: "timeout", code: "" })).toBe(true);
    expect(isRetryableError({ code: "PGRST301" })).toBe(true);
    expect(isRetryableError({ status: 503, code: "XX000" })).toBe(true);
  });

  it("does not retry errors the server will always refuse", () => {
    expect(isRetryableError({ code: "42501" })).toBe(false); // RLS: blocked / not a member
    expect(isRetryableError({ code: "23514" })).toBe(false); // check constraint
    expect(isRetryableError({ code: "22001" })).toBe(false); // value too long
  });
});
