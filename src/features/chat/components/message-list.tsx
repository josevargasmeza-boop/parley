"use client";

import { Fragment, useEffect, useLayoutEffect, useRef, useState } from "react";
import { ArrowDown } from "lucide-react";
import { Spinner } from "@/components/ui/spinner";
import { formatDayDivider } from "@/lib/utils";
import type { ChatMessage, PeerCursors } from "@/types/domain";
import { getMessageStatus } from "../lib/status";
import { MessageBubble } from "./message-bubble";
import { TypingIndicator } from "./typing-indicator";

const GROUP_WINDOW_MS = 5 * 60 * 1000;
const NEAR_BOTTOM_PX = 120;

function sameDay(a: string, b: string) {
  return new Date(a).toDateString() === new Date(b).toDateString();
}

/**
 * Scrollable message history.
 *  - Infinite scroll upwards: a sentinel at the top loads the previous page.
 *  - Scroll position is preserved when older messages are prepended.
 *  - Sticks to the bottom for new messages if you were already there (or sent it).
 */
export function MessageList({
  messages,
  myId,
  peer,
  hasMore,
  loadingOlder,
  onLoadOlder,
  peerTyping,
  peerName,
}: {
  messages: ChatMessage[];
  myId: string;
  peer: PeerCursors | undefined;
  hasMore: boolean;
  loadingOlder: boolean;
  onLoadOlder: () => void;
  peerTyping: boolean;
  peerName: string;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const sentinelRef = useRef<HTMLDivElement>(null);
  const atBottomRef = useRef(true);
  const prevRef = useRef<{ firstId: string | null; lastId: string | null; scrollHeight: number; count: number }>({
    firstId: null,
    lastId: null,
    scrollHeight: 0,
    count: 0,
  });
  const [showJump, setShowJump] = useState(false);

  // Load older messages when the top sentinel becomes visible.
  useEffect(() => {
    const root = scrollRef.current;
    const sentinel = sentinelRef.current;
    if (!root || !sentinel || !hasMore) return;
    const observer = new IntersectionObserver((entries) => entries[0]?.isIntersecting && onLoadOlder(), {
      root,
      rootMargin: "200px 0px 0px 0px",
    });
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [hasMore, onLoadOlder]);

  // Keep the viewport stable on prepend; follow the bottom on append.
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const prev = prevRef.current;
    const firstId = messages[0]?.clientId ?? null;
    const last = messages[messages.length - 1];
    const lastId = last?.clientId ?? null;

    if (prev.count === 0 && messages.length > 0) {
      el.scrollTop = el.scrollHeight; // first render
    } else if (firstId !== prev.firstId && lastId === prev.lastId) {
      el.scrollTop += el.scrollHeight - prev.scrollHeight; // older page prepended
    } else if (lastId !== prev.lastId) {
      if (atBottomRef.current || last?.senderId === myId) {
        el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
      } else {
        setShowJump(true);
      }
    }

    prevRef.current = { firstId, lastId, scrollHeight: el.scrollHeight, count: messages.length };
  }, [messages, myId]);

  useEffect(() => {
    const el = scrollRef.current;
    if (peerTyping && el && atBottomRef.current) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  }, [peerTyping]);

  function onScroll() {
    const el = scrollRef.current;
    if (!el) return;
    const atBottom = el.scrollHeight - el.scrollTop - el.clientHeight < NEAR_BOTTOM_PX;
    atBottomRef.current = atBottom;
    if (atBottom) setShowJump(false);
  }

  function jumpToBottom() {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
    setShowJump(false);
  }

  return (
    <div className="relative min-h-0 flex-1">
      <div ref={scrollRef} onScroll={onScroll} className="h-full overflow-y-auto overscroll-contain pb-3" data-testid="message-list">
        <div ref={sentinelRef} aria-hidden="true" />
        {loadingOlder ? (
          <div className="flex justify-center py-3 text-muted-fg">
            <Spinner className="size-5" />
          </div>
        ) : !hasMore && messages.length > 0 ? (
          <p className="py-6 text-center text-xs text-muted-fg">This is the beginning of your conversation.</p>
        ) : null}

        {messages.map((m, i) => {
          const prev = messages[i - 1];
          const newDay = !prev || !sameDay(prev.createdAt, m.createdAt);
          const grouped =
            !!prev && !newDay && prev.senderId === m.senderId && Date.parse(m.createdAt) - Date.parse(prev.createdAt) < GROUP_WINDOW_MS;
          const mine = m.senderId === myId;
          return (
            <Fragment key={m.clientId}>
              {newDay ? (
                <div className="sticky top-2 z-10 my-3 flex justify-center">
                  <span className="rounded-full border border-border bg-surface/90 px-3 py-1 text-[11px] font-medium text-muted-fg shadow-sm backdrop-blur">
                    {formatDayDivider(m.createdAt)}
                  </span>
                </div>
              ) : null}
              <MessageBubble message={m} mine={mine} status={mine ? getMessageStatus(m, peer) : undefined} groupedWithPrevious={grouped} />
            </Fragment>
          );
        })}

        {peerTyping ? <TypingIndicator name={peerName} /> : null}
      </div>

      {showJump ? (
        <button
          type="button"
          onClick={jumpToBottom}
          className="absolute right-4 bottom-4 inline-flex items-center gap-1.5 rounded-full bg-brand px-3 py-2 text-xs font-semibold text-brand-fg shadow-lg"
        >
          <ArrowDown className="size-4" /> New messages
        </button>
      ) : null}
    </div>
  );
}
