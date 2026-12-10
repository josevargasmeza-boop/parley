"use client";

import type { ReactNode } from "react";
import { useParams } from "next/navigation";
import { cn } from "@/lib/utils";
import { ConversationList } from "@/features/conversations/components/conversation-list";

/**
 * Two panes on desktop (list + chat). On phones only one is visible at a time:
 * the list on /chats, the conversation on /chats/:id.
 */
export default function ChatsLayout({ children }: { children: ReactNode }) {
  const params = useParams<{ conversationId?: string }>();
  const activeId = params.conversationId ?? null;

  return (
    <div className="flex h-full">
      <aside
        className={cn(
          "h-full w-full shrink-0 border-r border-border bg-surface md:w-[340px] lg:w-[380px]",
          activeId ? "hidden md:block" : "block",
        )}
      >
        <ConversationList activeId={activeId} />
      </aside>
      <section className={cn("h-full min-w-0 flex-1", activeId ? "block" : "hidden md:block")}>{children}</section>
    </div>
  );
}
