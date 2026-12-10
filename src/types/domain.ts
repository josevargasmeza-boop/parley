import type { ConversationSummaryRow, Enums, MessageRow, ProfileRow } from "./database";

export type Profile = ProfileRow;
export type ConversationSummary = ConversationSummaryRow;
export type ReportReason = Enums<"report_reason">;
export type ReportStatus = Enums<"report_status">;

/** Lifecycle of a message from the sender's point of view. */
export type MessageStatus = "sending" | "failed" | "sent" | "delivered" | "read";

/**
 * A message as the UI sees it. Optimistic messages exist before the server has
 * stored them: they have a temporary id (`temp-<clientId>`) and no `seq` yet.
 * Once the server confirms, the same entry is replaced in place by the server
 * row (matched by `clientId`), so React keeps a stable key and nothing jumps.
 */
export type ChatMessage = {
  id: string;
  clientId: string;
  conversationId: string;
  senderId: string;
  body: string | null;
  imagePath: string | null;
  /** Local object URL for an image that is still uploading. */
  localImageUrl?: string | null;
  createdAt: string;
  seq: number | null;
  pending: boolean;
  failed: boolean;
  error?: string | null;
};

export type PeerCursors = {
  lastReadSeq: number;
  lastDeliveredSeq: number;
};

export function messageFromRow(row: MessageRow): ChatMessage {
  return {
    id: row.id,
    clientId: row.client_id,
    conversationId: row.conversation_id,
    senderId: row.sender_id,
    body: row.body,
    imagePath: row.image_path,
    createdAt: row.created_at,
    seq: row.seq,
    pending: false,
    failed: false,
  };
}
