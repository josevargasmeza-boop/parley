import type { ConversationMemberRow, MessageRow } from "@/types/database";
import type { ConversationSummary } from "@/types/domain";

const sortByRecent = (list: ConversationSummary[]) =>
  list.slice().sort((a, b) => (b.last_message_at ?? b.created_at).localeCompare(a.last_message_at ?? a.created_at));

/**
 * Apply an incoming message to the cached inbox: new preview, bump to top,
 * unread +1 if it's from the other person and that chat isn't open.
 * Returns `null` when the conversation isn't in the cache (caller refetches).
 * Idempotent: a message with a seq we've already applied is ignored.
 */
export function applyMessageToConversations(
  list: ConversationSummary[],
  message: MessageRow,
  ctx: { myId: string; activeConversationId: string | null },
): ConversationSummary[] | null {
  const index = list.findIndex((c) => c.conversation_id === message.conversation_id);
  if (index === -1) return null;

  const current = list[index];
  if (message.seq <= current.last_message_seq) return list;

  const fromMe = message.sender_id === ctx.myId;
  const isOpen = ctx.activeConversationId === message.conversation_id;

  const updated: ConversationSummary = {
    ...current,
    last_message_id: message.id,
    last_message_seq: message.seq,
    last_message_body: message.body,
    last_message_has_image: message.image_path !== null,
    last_message_sender_id: message.sender_id,
    last_message_at: message.created_at,
    unread_count: fromMe || isOpen ? (fromMe ? current.unread_count : 0) : current.unread_count + 1,
    my_last_read_seq: fromMe ? message.seq : current.my_last_read_seq,
  };

  const next = list.slice();
  next[index] = updated;
  return sortByRecent(next);
}

/** Apply a conversation_members change (read/delivered cursors) to the inbox. */
export function applyMemberToConversations(
  list: ConversationSummary[],
  member: ConversationMemberRow,
  myId: string,
): ConversationSummary[] {
  return list.map((c) => {
    if (c.conversation_id !== member.conversation_id) return c;
    if (member.user_id === myId) {
      const lastRead = Math.max(c.my_last_read_seq, member.last_read_seq);
      return {
        ...c,
        my_last_read_seq: lastRead,
        unread_count: lastRead >= c.last_message_seq ? 0 : c.unread_count,
      };
    }
    return {
      ...c,
      other_last_read_seq: Math.max(c.other_last_read_seq, member.last_read_seq),
      other_last_delivered_seq: Math.max(c.other_last_delivered_seq, member.last_delivered_seq),
    };
  });
}

export function markConversationReadInList(list: ConversationSummary[], conversationId: string): ConversationSummary[] {
  return list.map((c) =>
    c.conversation_id === conversationId ? { ...c, unread_count: 0, my_last_read_seq: c.last_message_seq } : c,
  );
}

export function totalUnread(list: ConversationSummary[] | undefined): number {
  return (list ?? []).reduce((sum, c) => sum + (c.is_blocked ? 0 : c.unread_count), 0);
}
