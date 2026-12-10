import type { MessageRow } from "@/types/database";
import type { ChatMessage } from "@/types/domain";
import type { OutboxItem } from "@/features/chat/store/outbox-store";

export const ME = "11111111-1111-4111-8111-111111111111";
export const PEER = "22222222-2222-4222-8222-222222222222";
export const CONV = "33333333-3333-4333-8333-333333333333";

let n = 0;
const uuid = (prefix: string) => `${prefix}-${(++n).toString().padStart(4, "0")}`;

export function row(partial: Partial<MessageRow> & { seq: number }): MessageRow {
  return {
    id: partial.id ?? uuid("srv"),
    conversation_id: CONV,
    sender_id: PEER,
    client_id: partial.client_id ?? uuid("cli"),
    body: `message ${partial.seq}`,
    image_path: null,
    created_at: new Date(Date.UTC(2026, 0, 1, 12, 0, partial.seq)).toISOString(),
    ...partial,
  };
}

export function optimistic(partial: Partial<ChatMessage> & { clientId: string }): ChatMessage {
  return {
    id: `temp-${partial.clientId}`,
    conversationId: CONV,
    senderId: ME,
    body: "hello",
    imagePath: null,
    createdAt: new Date().toISOString(),
    seq: null,
    pending: true,
    failed: false,
    ...partial,
  };
}

export function outboxItem(partial: Partial<OutboxItem> & { clientId: string }): OutboxItem {
  return {
    conversationId: CONV,
    senderId: ME,
    body: "hello",
    hasImage: false,
    imagePath: null,
    createdAt: new Date().toISOString(),
    attempts: 0,
    state: "queued",
    ...partial,
  };
}
