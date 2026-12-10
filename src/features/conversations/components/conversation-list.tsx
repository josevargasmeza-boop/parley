"use client";

import Link from "next/link";
import { Camera, Compass, MessageCirclePlus, Search } from "lucide-react";
import { useMemo, useState } from "react";
import { Avatar } from "@/components/ui/avatar";
import { PremiumBadge, UnreadBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EmptyState, Skeleton } from "@/components/ui/misc";
import { useSession } from "@/features/auth/session-context";
import { MessageStatusIcon } from "@/features/chat/components/message-status-icon";
import { useOnlineUsers } from "@/features/realtime/presence-store";
import { cn, formatListTime } from "@/lib/utils";
import type { ConversationSummary, MessageStatus } from "@/types/domain";
import { useConversations } from "../hooks";

export function ConversationList({ activeId }: { activeId: string | null }) {
  const { data, isLoading, isError, refetch } = useConversations();
  const [filter, setFilter] = useState("");
  const online = useOnlineUsers();

  const visible = useMemo(() => {
    const term = filter.trim().toLowerCase();
    return (data ?? []).filter((c) => !term || c.other_display_name.toLowerCase().includes(term));
  }, [data, filter]);

  return (
    <div className="flex h-full flex-col">
      <div className="space-y-3 px-4 pt-5 pb-3">
        <div className="flex items-center justify-between">
          <h1 className="text-xl font-semibold tracking-tight">Chats</h1>
          <Link
            href="/explore"
            className="rounded-xl p-2 text-muted-fg transition-colors hover:bg-surface-2 hover:text-fg"
            aria-label="New conversation"
            title="New conversation"
          >
            <MessageCirclePlus className="size-5" />
          </Link>
        </div>
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-fg" aria-hidden="true" />
          <Input
            type="search"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Search chats"
            className="h-10 bg-surface-2 pl-9"
            aria-label="Search chats"
          />
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-4">
        {isLoading ? (
          <div className="space-y-1 px-2">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="flex items-center gap-3 py-2.5">
                <Skeleton className="size-11 rounded-full" />
                <div className="flex-1 space-y-2">
                  <Skeleton className="h-3.5 w-1/2" />
                  <Skeleton className="h-3 w-3/4" />
                </div>
              </div>
            ))}
          </div>
        ) : isError ? (
          <EmptyState title="Couldn't load chats" action={<Button onClick={() => refetch()}>Retry</Button>} />
        ) : !visible.length ? (
          <EmptyState
            icon={<Compass className="size-6" />}
            title={filter ? "No chats match" : "No conversations yet"}
            description={filter ? undefined : "Find someone in Explore and say hello."}
            action={
              filter ? undefined : (
                <Link href="/explore">
                  <Button>Explore people</Button>
                </Link>
              )
            }
          />
        ) : (
          <ul className="space-y-0.5">
            {visible.map((c) => (
              <li key={c.conversation_id}>
                <ConversationListItem conversation={c} active={c.conversation_id === activeId} online={online.has(c.other_user_id)} />
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

function lastMessageStatus(c: ConversationSummary): MessageStatus {
  if (c.other_last_read_seq >= c.last_message_seq) return "read";
  if (c.other_last_delivered_seq >= c.last_message_seq) return "delivered";
  return "sent";
}

export function ConversationListItem({
  conversation: c,
  active,
  online,
}: {
  conversation: ConversationSummary;
  active: boolean;
  online: boolean;
}) {
  const { userId } = useSession();
  const fromMe = c.last_message_sender_id === userId;
  const unread = c.is_blocked ? 0 : c.unread_count;

  const preview = c.is_blocked ? (
    <span className="italic">Blocked</span>
  ) : !c.last_message_id ? (
    <span className="italic">Say hello 👋</span>
  ) : (
    <>
      {fromMe ? <MessageStatusIcon status={lastMessageStatus(c)} className="mr-0.5" /> : null}
      {c.last_message_has_image ? <Camera className="size-3.5 shrink-0" aria-hidden="true" /> : null}
      <span className="truncate">{c.last_message_body ?? (c.last_message_has_image ? "Photo" : "")}</span>
    </>
  );

  return (
    <Link
      href={`/chats/${c.conversation_id}`}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex items-center gap-3 rounded-2xl px-3 py-2.5 transition-colors",
        active ? "bg-brand-soft" : "hover:bg-surface-2",
      )}
    >
      <Avatar name={c.other_display_name} src={c.other_avatar_url} online={online} />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className={cn("truncate text-sm", unread ? "font-semibold" : "font-medium")}>{c.other_display_name}</span>
          {c.other_is_premium ? <PremiumBadge compact /> : null}
          <span className={cn("ml-auto shrink-0 text-xs", unread ? "font-semibold text-brand" : "text-muted-fg")}>
            {formatListTime(c.last_message_at ?? c.created_at)}
          </span>
        </div>
        <div className="mt-0.5 flex items-center gap-2">
          <span className={cn("flex min-w-0 flex-1 items-center gap-1 text-sm", unread ? "text-fg" : "text-muted-fg")}>{preview}</span>
          <UnreadBadge count={unread} />
        </div>
      </div>
    </Link>
  );
}
