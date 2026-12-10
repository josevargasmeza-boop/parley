import { describe, expect, it } from "vitest";
import type { ConversationSummary } from "@/types/domain";
import { CONV, ME, PEER, row } from "../../../../tests/factories";
import { applyMemberToConversations, applyMessageToConversations, totalUnread } from "./cache";

function summary(partial: Partial<ConversationSummary> = {}): ConversationSummary {
  return {
    conversation_id: CONV,
    other_user_id: PEER,
    other_display_name: "Maya Chen",
    other_avatar_url: null,
    other_is_premium: false,
    last_message_id: "m1",
    last_message_seq: 1,
    last_message_body: "old",
    last_message_has_image: false,
    last_message_sender_id: PEER,
    last_message_at: "2026-01-01T10:00:00.000Z",
    unread_count: 0,
    my_last_read_seq: 1,
    other_last_read_seq: 0,
    other_last_delivered_seq: 0,
    is_blocked: false,
    created_at: "2026-01-01T09:00:00.000Z",
    ...partial,
  };
}

describe("inbox cache updates", () => {
  it("bumps preview and unread count for an incoming message", () => {
    const other = summary({ conversation_id: "other", last_message_at: "2026-01-01T11:00:00.000Z" });
    const next = applyMessageToConversations([other, summary()], row({ seq: 2, body: "new!", created_at: "2026-01-01T12:00:00.000Z" }), {
      myId: ME,
      activeConversationId: null,
    })!;
    expect(next[0]).toMatchObject({ conversation_id: CONV, last_message_body: "new!", unread_count: 1 });
  });

  it("is idempotent and doesn't count unread for the open chat or my own messages", () => {
    const base = [summary()];
    const msg = row({ seq: 2 });
    const once = applyMessageToConversations(base, msg, { myId: ME, activeConversationId: null })!;
    const again = applyMessageToConversations(once, msg, { myId: ME, activeConversationId: null })!;
    expect(again[0].unread_count).toBe(1);

    const open = applyMessageToConversations(base, msg, { myId: ME, activeConversationId: CONV })!;
    expect(open[0].unread_count).toBe(0);

    const mine = applyMessageToConversations(base, row({ seq: 3, sender_id: ME }), { myId: ME, activeConversationId: null })!;
    expect(mine[0].unread_count).toBe(0);
  });

  it("returns null for a conversation that isn't cached (caller refetches)", () => {
    expect(applyMessageToConversations([], row({ seq: 1 }), { myId: ME, activeConversationId: null })).toBeNull();
  });

  it("applies read receipts from the other member and clears my unread", () => {
    const list = [summary({ last_message_seq: 5, unread_count: 2 })];
    const theirs = applyMemberToConversations(
      list,
      { conversation_id: CONV, user_id: PEER, last_read_seq: 5, last_delivered_seq: 5, joined_at: "" },
      ME,
    );
    expect(theirs[0]).toMatchObject({ other_last_read_seq: 5, other_last_delivered_seq: 5 });

    const mine = applyMemberToConversations(list, { conversation_id: CONV, user_id: ME, last_read_seq: 5, last_delivered_seq: 5, joined_at: "" }, ME);
    expect(mine[0].unread_count).toBe(0);
    expect(totalUnread(list)).toBe(2);
  });
});
