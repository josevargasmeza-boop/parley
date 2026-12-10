/**
 * Integration test of the client-side messaging pipeline, using the real
 * Zustand stores, ConnectionManager, OutboxProcessor, send service and UI
 * components — only the network (Supabase) is faked.
 */
import { act, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MessageRow } from "@/types/database";
import { ConnectionManager, type ChannelStatus } from "@/features/realtime/connection-manager";
import { useConnectionStore } from "@/features/realtime/connection-store";
import { ConnectionBanner } from "@/features/realtime/connection-banner";
import { createOutboxProcessor } from "@/features/chat/lib/outbox-processor";
import { registerChatServices, sendChatMessage } from "@/features/chat/services";
import { useChatStore } from "@/features/chat/store/chat-store";
import { pendingFiles, useOutboxStore, type OutboxItem } from "@/features/chat/store/outbox-store";
import { MessageList } from "@/features/chat/components/message-list";
import { CONV, ME, PEER, row } from "./factories";

function ChatHarness() {
  const conversation = useChatStore((s) => s.conversations[CONV]);
  return (
    <>
      <ConnectionBanner />
      <MessageList
        messages={conversation?.messages ?? []}
        myId={ME}
        peer={conversation?.peer}
        hasMore={false}
        loadingOlder={false}
        onLoadOlder={() => {}}
        peerTyping={false}
        peerName="Maya Chen"
      />
    </>
  );
}

function setupPipeline() {
  let deviceOnline = true;
  let serverReachable = true;
  let seq = 100;
  const stored = new Map<string, MessageRow>();
  const statusCallbacks: ((s: ChannelStatus) => void)[] = [];
  const missedWhileOffline: MessageRow[] = [];

  const sendRpc = vi.fn(async (item: OutboxItem) => {
    if (!serverReachable) throw new TypeError("Failed to fetch");
    const existing = stored.get(item.clientId);
    if (existing) return existing;
    const r = row({ seq: ++seq, client_id: item.clientId, sender_id: item.senderId, body: item.body });
    stored.set(item.clientId, r);
    return r;
  });

  const processor = createOutboxProcessor({
    getItems: () => useOutboxStore.getState().items,
    updateItem: (id, patch) => useOutboxStore.getState().update(id, patch),
    removeItem: (id) => useOutboxStore.getState().remove(id),
    getFile: (id) => pendingFiles.get(id),
    uploadImage: async (item) => `${item.conversationId}/${item.senderId}/${item.clientId}.jpg`,
    sendMessage: sendRpc,
    onConfirmed: (item, r) => useChatStore.getState().confirm(item.clientId, r),
    onFailed: (item, reason) => useChatStore.getState().markFailed(item.conversationId, item.clientId, reason),
    canSend: () => manager.canReachNetwork(),
    currentUserId: () => ME,
    random: () => 0,
  });

  const resync = vi.fn(async () => {
    // Server returns what we missed; the store dedupes anything we already have.
    useChatStore.getState().receive(missedWhileOffline.splice(0));
  });

  const manager = new ConnectionManager({
    transport: { connect: (cb) => void statusCallbacks.push(cb), disconnect: () => {} },
    resync,
    flushOutbox: () => processor.flush(),
    onStateChange: (s) => useConnectionStore.getState().set(s),
    isBrowserOnline: () => deviceOnline,
    random: () => 0,
  });
  registerChatServices({ processor, manager });

  return {
    manager,
    sendRpc,
    resync,
    stored,
    missedWhileOffline,
    subscribed: () => act(() => statusCallbacks[statusCallbacks.length - 1]?.("SUBSCRIBED")),
    channelError: () => act(() => statusCallbacks[statusCallbacks.length - 1]?.("CHANNEL_ERROR")),
    goOffline: () =>
      act(() => {
        deviceOnline = false;
        serverReachable = false;
        manager.handleBrowserOffline();
      }),
    goOnline: async () => {
      deviceOnline = true;
      serverReachable = true;
      await act(async () => manager.handleBrowserOnline());
    },
  };
}

const bubbles = () => screen.queryAllByTestId("message");
const statusOf = (bubble: HTMLElement) => within(bubble).getByRole("img").getAttribute("data-status");

describe("chat flow: optimistic send, offline queue, reconnection", () => {
  beforeEach(() => {
    useChatStore.getState().reset();
    useOutboxStore.getState().clear();
    useConnectionStore.getState().set({ status: "connecting", attempt: 0, nextRetryAt: null, syncing: false, epoch: 0 });
  });
  afterEach(() => registerChatServices(null));

  it("shows the message instantly, then confirms it without duplicating", async () => {
    const p = setupPipeline();
    p.manager.start();
    p.subscribed();
    act(() => useChatStore.getState().loadInitial(CONV, [row({ seq: 1, body: "Hey Alex!" })], false));
    render(<ChatHarness />);

    act(() => sendChatMessage({ conversationId: CONV, senderId: ME, body: "Hi Maya 👋" }));

    // Optimistic: rendered synchronously with the temp id and the "sending" clock.
    const mine = bubbles()[1];
    expect(mine).toHaveTextContent("Hi Maya 👋");
    expect(useChatStore.getState().conversations[CONV].messages[1].id).toMatch(/^temp-/);

    await waitFor(() => expect(statusOf(bubbles()[1])).toBe("sent"));
    expect(useChatStore.getState().conversations[CONV].messages[1].id).not.toMatch(/^temp-/);

    // Realtime echo of the same row arrives afterwards → still one bubble.
    const echo = [...p.stored.values()][0];
    act(() => useChatStore.getState().receive([echo]));
    expect(bubbles()).toHaveLength(2);

    // The other person reads it → ✓✓ read.
    act(() => useChatStore.getState().setPeerCursors(CONV, { lastReadSeq: echo.seq, lastDeliveredSeq: echo.seq }));
    expect(statusOf(bubbles()[1])).toBe("read");
  });

  it("queues messages while offline, shows the banner, and syncs everything on reconnect", async () => {
    const p = setupPipeline();
    p.manager.start();
    p.subscribed();
    act(() => useChatStore.getState().loadInitial(CONV, [row({ seq: 1 })], false));
    render(<ChatHarness />);
    await waitFor(() => expect(p.resync).toHaveBeenCalledTimes(1));

    p.goOffline();
    expect(screen.getByRole("status")).toHaveTextContent("You're offline");

    act(() => {
      sendChatMessage({ conversationId: CONV, senderId: ME, body: "first while offline" });
      sendChatMessage({ conversationId: CONV, senderId: ME, body: "second while offline" });
    });
    expect(bubbles()).toHaveLength(3);
    expect(bubbles().slice(1).map(statusOf)).toEqual(["sending", "sending"]);
    expect(p.sendRpc).not.toHaveBeenCalled();
    expect(screen.getByRole("status")).toHaveTextContent("2 messages will be sent automatically");
    expect(JSON.parse(localStorage.getItem("parley-outbox-v1")!).state.items).toHaveLength(2); // survives a reload

    // Meanwhile Maya sent something we didn't receive.
    p.missedWhileOffline.push(row({ seq: 50, sender_id: PEER, body: "did you get my message?" }));

    await p.goOnline();
    expect(useConnectionStore.getState().status).toBe("reconnecting");
    p.subscribed();

    await waitFor(() => expect(useOutboxStore.getState().items).toHaveLength(0));
    expect(p.resync).toHaveBeenCalledTimes(2);
    expect(bubbles().map((b) => b.textContent)).toEqual([
      expect.stringContaining("message 1"),
      expect.stringContaining("did you get my message?"),
      expect.stringContaining("first while offline"),
      expect.stringContaining("second while offline"),
    ]);
    expect(bubbles().slice(2).map(statusOf)).toEqual(["sent", "sent"]);
    expect(p.stored.size).toBe(2);
    expect(screen.getByRole("status")).toHaveTextContent("Back online");
  });

  it("shows Reconnecting… with the countdown when the channel drops", async () => {
    const p = setupPipeline();
    p.manager.start();
    p.subscribed();
    render(<ChatHarness />);
    await waitFor(() => expect(useConnectionStore.getState().syncing).toBe(false));

    p.channelError(); // socket dropped
    expect(useConnectionStore.getState().status).toBe("reconnecting");
    expect(screen.getByRole("status")).toHaveTextContent(/Reconnecting… retrying in 1s \(attempt 1\)/);
    expect(screen.getByRole("button", { name: "Retry now" })).toBeInTheDocument();

    p.channelError(); // stale callback from the torn-down channel: ignored
    expect(useConnectionStore.getState().attempt).toBe(1);
  });
});
