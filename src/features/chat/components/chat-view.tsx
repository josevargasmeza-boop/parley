"use client";

import Link from "next/link";
import { useEffect, useMemo } from "react";
import { MessageCircleOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/misc";
import { Spinner } from "@/components/ui/spinner";
import { useSession } from "@/features/auth/session-context";
import { useConversation } from "@/features/conversations/hooks";
import { useBlockedUsers } from "@/features/moderation/hooks";
import { useIsOnline } from "@/features/realtime/presence-store";
import { useConversationChannel } from "../hooks/use-conversation-channel";
import { useChatHistory } from "../hooks/use-chat-history";
import { useMarkRead } from "../hooks/use-mark-read";
import { sendChatMessage } from "../services";
import { useChatStore } from "../store/chat-store";
import { ChatHeader } from "./chat-header";
import { Composer } from "./composer";
import { MessageList } from "./message-list";

export function ChatView({ conversationId }: { conversationId: string }) {
  const { userId } = useSession();
  const { data: summary, isLoading: summaryLoading } = useConversation(conversationId);
  const history = useChatHistory(conversationId);
  const channel = useConversationChannel(conversationId, userId);
  const globallyOnline = useIsOnline(summary?.other_user_id);
  const { data: myBlocks } = useBlockedUsers();

  // Track which conversation is on screen (unread counting + read receipts).
  useEffect(() => {
    useChatStore.getState().setActive(conversationId);
    return () => {
      if (useChatStore.getState().activeConversationId === conversationId) useChatStore.getState().setActive(null);
    };
  }, [conversationId]);

  // Seed the other person's read/delivered cursors from the inbox row.
  useEffect(() => {
    if (!summary) return;
    useChatStore.getState().setPeerCursors(conversationId, {
      lastReadSeq: summary.other_last_read_seq,
      lastDeliveredSeq: summary.other_last_delivered_seq,
    });
  }, [conversationId, summary]);

  const blocked = summary?.is_blocked ?? false;
  useMarkRead(conversationId, history.messages, userId, history.loaded && !blocked);

  // When their message lands, they've obviously stopped typing.
  const lastIncomingId = useMemo(() => {
    for (let i = history.messages.length - 1; i >= 0; i--) if (history.messages[i].senderId !== userId) return history.messages[i].id;
    return null;
  }, [history.messages, userId]);
  const { clearPeerTyping } = channel;
  useEffect(() => {
    if (lastIncomingId) clearPeerTyping();
  }, [lastIncomingId, clearPeerTyping]);

  if (!summary) {
    if (summaryLoading) {
      return (
        <div className="flex h-full items-center justify-center text-muted-fg">
          <Spinner />
        </div>
      );
    }
    return (
      <div className="flex h-full items-center justify-center">
        <EmptyState
          icon={<MessageCircleOff className="size-6" />}
          title="Conversation not found"
          description="It may have been removed, or you don't have access to it."
          action={
            <Link href="/chats">
              <Button variant="outline">Back to chats</Button>
            </Link>
          }
        />
      </div>
    );
  }

  const iBlockedThem = !!myBlocks?.some((b) => b.id === summary.other_user_id);

  return (
    <div className="flex h-full flex-col bg-bg">
      <ChatHeader
        conversationId={conversationId}
        user={{
          id: summary.other_user_id,
          name: summary.other_display_name,
          avatarUrl: summary.other_avatar_url,
          isPremium: summary.other_is_premium,
        }}
        online={globallyOnline || channel.peerHere}
        typing={channel.peerTyping && !blocked}
        iBlockedThem={iBlockedThem}
      />

      {history.error ? (
        <div className="flex flex-1 items-center justify-center">
          <EmptyState title="Couldn't load messages" description={history.error} action={<Button onClick={history.retry}>Try again</Button>} />
        </div>
      ) : !history.loaded ? (
        <div className="flex flex-1 items-center justify-center text-muted-fg">
          <Spinner />
        </div>
      ) : history.messages.length === 0 ? (
        <div className="flex flex-1 items-center justify-center">
          <EmptyState
            title={`Say hello to ${summary.other_display_name.split(" ")[0]} 👋`}
            description="Messages are delivered in real time — even if they're offline right now, they'll get them when they're back."
          />
        </div>
      ) : (
        <MessageList
          messages={history.messages}
          myId={userId}
          peer={history.peer}
          hasMore={history.hasMore}
          loadingOlder={history.loadingOlder}
          onLoadOlder={history.loadOlder}
          peerTyping={channel.peerTyping && !blocked}
          peerName={summary.other_display_name}
        />
      )}

      {blocked ? (
        <p className="shrink-0 border-t border-border bg-surface px-4 py-3 text-center text-sm text-muted-fg">
          {iBlockedThem
            ? `You blocked ${summary.other_display_name}. Unblock them to send messages.`
            : "You can't reply to this conversation."}
        </p>
      ) : (
        <Composer
          onSend={({ body, file }) => sendChatMessage({ conversationId, senderId: userId, body, file })}
          onTyping={channel.notifyTyping}
          onStopTyping={channel.stopTyping}
        />
      )}
    </div>
  );
}
