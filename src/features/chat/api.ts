import type { TypedSupabaseClient } from "@/lib/supabase/client";
import type { MessageRow } from "@/types/database";
import { extensionFor } from "@/features/profile/validation";
import type { OutboxItem } from "./store/outbox-store";

export const PAGE_SIZE = 30;

/** Newest page (beforeSeq = null) or the page just older than `beforeSeq`, returned oldest → newest. */
export async function fetchMessagesPage(
  supabase: TypedSupabaseClient,
  conversationId: string,
  beforeSeq: number | null,
  limit = PAGE_SIZE,
): Promise<{ rows: MessageRow[]; hasMore: boolean }> {
  let query = supabase
    .from("messages")
    .select("*")
    .eq("conversation_id", conversationId)
    .order("seq", { ascending: false })
    .limit(limit + 1);
  if (beforeSeq !== null) query = query.lt("seq", beforeSeq);

  const { data, error } = await query;
  if (error) throw error;
  const hasMore = data.length > limit;
  return { rows: data.slice(0, limit).reverse(), hasMore };
}

/**
 * Catch-up after a reconnect: every message newer than `afterSeq` in the given
 * conversations, oldest first. Paged so a long outage can't produce a huge response.
 */
export async function fetchMessagesSince(
  supabase: TypedSupabaseClient,
  conversationIds: string[],
  afterSeq: number,
  { pageSize = 200, maxPages = 10 } = {},
): Promise<MessageRow[]> {
  if (conversationIds.length === 0) return [];
  const all: MessageRow[] = [];
  let cursor = afterSeq;
  for (let page = 0; page < maxPages; page++) {
    const { data, error } = await supabase
      .from("messages")
      .select("*")
      .in("conversation_id", conversationIds)
      .gt("seq", cursor)
      .order("seq", { ascending: true })
      .limit(pageSize);
    if (error) throw error;
    all.push(...data);
    if (data.length < pageSize) break;
    cursor = data[data.length - 1].seq;
  }
  return all;
}

export async function sendMessageRpc(supabase: TypedSupabaseClient, item: OutboxItem): Promise<MessageRow> {
  const { data, error } = await supabase.rpc("send_message", {
    p_conversation_id: item.conversationId,
    p_client_id: item.clientId,
    p_body: item.body,
    p_image_path: item.imagePath,
  });
  if (error) throw error;
  if (!data) throw new Error("Empty response from send_message");
  return data;
}

/** Path is derived from the clientId, so a retried upload overwrites instead of duplicating. */
export async function uploadChatImage(supabase: TypedSupabaseClient, item: OutboxItem, file: File): Promise<string> {
  const path = `${item.conversationId}/${item.senderId}/${item.clientId}.${extensionFor(file)}`;
  const { error } = await supabase.storage.from("chat-images").upload(path, file, {
    contentType: file.type,
    cacheControl: "31536000",
    upsert: true,
  });
  if (error) {
    // Storage errors carry an HTTP status instead of a Postgres code. A 4xx (bad
    // type, too large, forbidden) will never succeed on retry → mark permanent.
    const raw = error as unknown as { status?: number | string; statusCode?: number | string };
    const status = Number(raw.status ?? raw.statusCode ?? 0);
    if (status >= 400 && status < 500 && status !== 408 && status !== 429) {
      throw Object.assign(new Error(error.message || "Upload rejected"), { code: status === 403 ? "42501" : "22023" });
    }
    throw error;
  }
  return path;
}

export async function getChatImageUrl(supabase: TypedSupabaseClient, path: string): Promise<string> {
  const { data, error } = await supabase.storage.from("chat-images").createSignedUrl(path, 60 * 60);
  if (error) throw error;
  return data.signedUrl;
}

export async function markConversationRead(supabase: TypedSupabaseClient, conversationId: string, upToSeq: number) {
  const { error } = await supabase.rpc("mark_conversation_read", { p_conversation_id: conversationId, p_up_to_seq: upToSeq });
  if (error) throw error;
}

export async function markAllDelivered(supabase: TypedSupabaseClient) {
  const { error } = await supabase.rpc("mark_all_delivered");
  if (error) throw error;
}
