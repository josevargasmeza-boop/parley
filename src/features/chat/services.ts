"use client";

import type { ConnectionManager } from "@/features/realtime/connection-manager";
import type { OutboxProcessor } from "./lib/outbox-processor";
import { newClientId, tempIdFor } from "./lib/messages";
import { useChatStore } from "./store/chat-store";
import { pendingFiles, useOutboxStore, type OutboxItem } from "./store/outbox-store";

type Services = { processor: OutboxProcessor; manager: ConnectionManager };

let services: Services | null = null;

/** Called by <RealtimeProvider> once the connection + outbox are wired up. */
export function registerChatServices(next: Services | null) {
  services = next;
}

export function getChatServices(): Services | null {
  return services;
}

function kick() {
  if (services?.manager.canReachNetwork()) void services.processor.flush();
}

/**
 * The one entry point for sending. Optimistic first, network second:
 *  1. the bubble appears instantly with a temporary id ("sending" clock)
 *  2. the message is written to the persistent outbox
 *  3. the outbox is flushed now if we have network, or on reconnect if not
 */
export function sendChatMessage(input: { conversationId: string; senderId: string; body: string; file?: File | null }) {
  const body = input.body.trim();
  if (!body && !input.file) return;

  const clientId = newClientId();
  const createdAt = new Date().toISOString();
  const localImageUrl = input.file ? URL.createObjectURL(input.file) : null;
  if (input.file) pendingFiles.set(clientId, input.file);

  useChatStore.getState().addOptimistic({
    id: tempIdFor(clientId),
    clientId,
    conversationId: input.conversationId,
    senderId: input.senderId,
    body: body || null,
    imagePath: null,
    localImageUrl,
    createdAt,
    seq: null,
    pending: true,
    failed: false,
  });

  const item: OutboxItem = {
    clientId,
    conversationId: input.conversationId,
    senderId: input.senderId,
    body: body || null,
    hasImage: !!input.file,
    imagePath: null,
    createdAt,
    attempts: 0,
    state: "queued",
  };
  useOutboxStore.getState().enqueue(item);
  kick();
}

/** Manual retry of a message the server rejected. */
export function retryMessage(conversationId: string, clientId: string) {
  useOutboxStore.getState().update(clientId, { state: "queued", error: null });
  useChatStore.getState().markPending(conversationId, clientId);
  kick();
}

export function discardMessage(conversationId: string, clientId: string) {
  useOutboxStore.getState().remove(clientId);
  pendingFiles.delete(clientId);
  useChatStore.getState().removeMessage(conversationId, clientId);
}
