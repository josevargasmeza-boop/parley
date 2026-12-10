"use client";

/* eslint-disable @next/next/no-img-element */
import { memo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ImageOff, RotateCcw, Trash2 } from "lucide-react";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { cn, formatMessageTime } from "@/lib/utils";
import { Dialog } from "@/components/ui/dialog";
import type { ChatMessage, MessageStatus } from "@/types/domain";
import { getChatImageUrl } from "../api";
import { discardMessage, retryMessage } from "../services";
import { MessageStatusIcon } from "./message-status-icon";

export const MessageBubble = memo(function MessageBubble({
  message,
  mine,
  status,
  groupedWithPrevious,
}: {
  message: ChatMessage;
  mine: boolean;
  status?: MessageStatus;
  groupedWithPrevious: boolean;
}) {
  const hasImage = !!(message.imagePath || message.localImageUrl);

  return (
    <div
      className={cn("flex animate-fade-in px-3 sm:px-6", mine ? "justify-end" : "justify-start", groupedWithPrevious ? "mt-0.5" : "mt-3")}
      data-testid="message"
      data-client-id={message.clientId}
    >
      <div className={cn("flex max-w-[82%] flex-col sm:max-w-[68%]", mine ? "items-end" : "items-start")}>
        <div
          className={cn(
            "overflow-hidden rounded-2xl shadow-sm",
            mine ? "bg-bubble-out text-bubble-out-fg" : "border border-border bg-bubble-in text-bubble-in-fg",
            mine ? (groupedWithPrevious ? "rounded-tr-md" : "rounded-br-md") : groupedWithPrevious ? "rounded-tl-md" : "rounded-bl-md",
            message.pending && "opacity-80",
            message.failed && "ring-2 ring-danger/60",
          )}
        >
          {hasImage ? <ChatImage path={message.imagePath} localUrl={message.localImageUrl ?? null} /> : null}
          <div className={cn("flex flex-wrap items-end gap-x-2 px-3.5", message.body ? "py-2" : "py-1.5")}>
            {message.body ? <p className="text-[15px] leading-snug break-words whitespace-pre-wrap">{message.body}</p> : null}
            <span
              className={cn(
                "ml-auto inline-flex translate-y-0.5 items-center gap-1 text-[11px] tabular-nums",
                mine ? "text-bubble-out-fg/75" : "text-muted-fg",
              )}
            >
              {formatMessageTime(message.createdAt)}
              {mine && status ? <MessageStatusIcon status={status} onBrand /> : null}
            </span>
          </div>
        </div>

        {message.failed ? (
          <div className="mt-1 flex items-center gap-2 text-xs text-danger" role="alert">
            <span>{message.error ?? "Not sent"}</span>
            <button
              type="button"
              onClick={() => retryMessage(message.conversationId, message.clientId)}
              className="inline-flex items-center gap-1 font-semibold hover:underline"
            >
              <RotateCcw className="size-3" /> Retry
            </button>
            <button
              type="button"
              onClick={() => discardMessage(message.conversationId, message.clientId)}
              className="inline-flex items-center gap-1 text-muted-fg hover:text-fg"
            >
              <Trash2 className="size-3" /> Delete
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
});

function ChatImage({ path, localUrl }: { path: string | null; localUrl: string | null }) {
  const [open, setOpen] = useState(false);
  const { data: signedUrl, isError } = useQuery({
    queryKey: ["chat-image", path],
    queryFn: () => getChatImageUrl(getSupabaseBrowserClient(), path!),
    enabled: !!path && !localUrl,
    staleTime: 50 * 60 * 1000,
    gcTime: 55 * 60 * 1000,
  });
  const src = localUrl ?? signedUrl;

  return (
    <>
      <button
        type="button"
        onClick={() => src && setOpen(true)}
        className="block w-64 max-w-full bg-black/5 dark:bg-white/5"
        aria-label="Open photo"
      >
        {src ? (
          <img src={src} alt="Shared photo" className="max-h-80 w-full object-cover" loading="lazy" />
        ) : (
          <span className="flex aspect-[4/3] w-full items-center justify-center text-muted-fg">
            {isError ? <ImageOff className="size-6" /> : <span className="size-6 animate-pulse rounded-full bg-current/20" />}
          </span>
        )}
      </button>
      <Dialog open={open} onClose={() => setOpen(false)} title="Photo" className="max-w-3xl">
        {src ? <img src={src} alt="Shared photo, full size" className="max-h-[75vh] w-full rounded-xl object-contain" /> : null}
      </Dialog>
    </>
  );
}
