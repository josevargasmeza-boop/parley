"use client";

/* eslint-disable @next/next/no-img-element */
import { useEffect, useRef, useState } from "react";
import { ImagePlus, SendHorizontal, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { CHAT_IMAGE_RULES, validateImageFile } from "@/features/profile/validation";
import { toast } from "@/components/ui/toast";

const MAX_LENGTH = 4000;

export function Composer({
  onSend,
  onTyping,
  onStopTyping,
  disabled,
}: {
  onSend: (input: { body: string; file: File | null }) => void;
  onTyping?: () => void;
  onStopTyping?: () => void;
  disabled?: boolean;
}) {
  const [body, setBody] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!file) return setPreview(null);
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  // Auto-grow up to ~5 lines.
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 140)}px`;
  }, [body]);

  const canSend = !disabled && (body.trim().length > 0 || !!file);

  function submit() {
    if (!canSend) return;
    onSend({ body, file });
    onStopTyping?.();
    setBody("");
    setFile(null);
    textareaRef.current?.focus();
  }

  function onPick(e: React.ChangeEvent<HTMLInputElement>) {
    const picked = e.target.files?.[0];
    e.target.value = "";
    if (!picked) return;
    const problem = validateImageFile(picked, CHAT_IMAGE_RULES);
    if (problem) return toast.error(problem);
    setFile(picked);
  }

  return (
    <div className="shrink-0 border-t border-border bg-surface px-3 pt-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))] sm:px-5">
      {preview ? (
        <div className="relative mb-2 inline-block">
          <img src={preview} alt="Photo to send" className="h-20 w-20 rounded-xl border border-border object-cover" />
          <button
            type="button"
            onClick={() => setFile(null)}
            className="absolute -top-2 -right-2 flex size-6 items-center justify-center rounded-full bg-fg text-bg shadow"
            aria-label="Remove photo"
          >
            <X className="size-3.5" />
          </button>
        </div>
      ) : null}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
        className="flex items-end gap-2"
      >
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          disabled={disabled}
          className="mb-0.5 flex size-10 shrink-0 items-center justify-center rounded-xl text-muted-fg transition-colors hover:bg-surface-2 hover:text-fg disabled:opacity-40"
          aria-label="Attach a photo"
          title="Attach a photo"
        >
          <ImagePlus className="size-5" />
        </button>
        <input ref={fileRef} type="file" accept={CHAT_IMAGE_RULES.types.join(",")} className="hidden" onChange={onPick} data-testid="file-input" />

        <textarea
          ref={textareaRef}
          value={body}
          rows={1}
          maxLength={MAX_LENGTH}
          disabled={disabled}
          onChange={(e) => {
            setBody(e.target.value);
            if (e.target.value) onTyping?.();
            else onStopTyping?.();
          }}
          onBlur={onStopTyping}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              submit();
            }
          }}
          placeholder={disabled ? "You can't reply to this conversation" : "Write a message…"}
          aria-label="Message"
          className="max-h-[140px] min-h-10 flex-1 resize-none rounded-2xl border border-border bg-surface-2 px-4 py-2.5 text-[15px] leading-snug text-fg placeholder:text-muted-fg/80 focus:border-brand focus:bg-surface focus:outline-none focus:ring-4 focus:ring-brand/15 disabled:opacity-60"
        />

        <button
          type="submit"
          disabled={!canSend}
          className={cn(
            "mb-0.5 flex size-10 shrink-0 items-center justify-center rounded-xl transition-all",
            canSend ? "bg-brand text-brand-fg shadow-sm hover:opacity-90 active:scale-95" : "bg-surface-2 text-muted-fg",
          )}
          aria-label="Send message"
        >
          <SendHorizontal className="size-5" />
        </button>
      </form>
    </div>
  );
}
