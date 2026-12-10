import type { ChatMessage, MessageStatus, PeerCursors } from "@/types/domain";

/**
 * Status of one of MY messages, derived from the other member's cursors:
 *   sending   – optimistic, not yet stored (or waiting in the offline queue)
 *   failed    – the server rejected it (e.g. you were blocked)
 *   sent      – stored on the server (has a seq)
 *   delivered – reached the other person's device (their delivered cursor ≥ seq)
 *   read      – they opened the conversation      (their read cursor ≥ seq)
 */
export function getMessageStatus(message: ChatMessage, peer: PeerCursors | undefined): MessageStatus {
  if (message.failed) return "failed";
  if (message.pending || message.seq === null) return "sending";
  if (peer && peer.lastReadSeq >= message.seq) return "read";
  if (peer && peer.lastDeliveredSeq >= message.seq) return "delivered";
  return "sent";
}
