"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { useConnectionStore } from "@/features/realtime/connection-store";

const TYPING_THROTTLE_MS = 2_500;
const TYPING_TIMEOUT_MS = 5_000;

type TypingPayload = { userId: string; typing: boolean };

/**
 * Private channel `conversation:<id>` (authorised by RLS on realtime.messages):
 *  - Broadcast "typing" events (ephemeral, never stored)
 *  - Presence: who currently has this conversation open
 * Re-joins after every reconnect (connection epoch).
 */
export function useConversationChannel(conversationId: string, myId: string) {
  const epoch = useConnectionStore((s) => s.epoch);
  const online = useConnectionStore((s) => s.status === "online");
  const channelRef = useRef<RealtimeChannel | null>(null);
  const lastSentRef = useRef(0);
  const [peerTyping, setPeerTyping] = useState(false);
  const [peerHere, setPeerHere] = useState(false);
  const typingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    setPeerTyping(false);
    setPeerHere(false);
    if (!online) return;

    const supabase = getSupabaseBrowserClient();
    const channel = supabase.channel(`conversation:${conversationId}`, {
      config: { private: true, broadcast: { self: false }, presence: { key: myId } },
    });
    channelRef.current = channel;

    channel
      .on("broadcast", { event: "typing" }, ({ payload }) => {
        const { userId, typing } = payload as TypingPayload;
        if (userId === myId) return;
        if (typingTimer.current) clearTimeout(typingTimer.current);
        setPeerTyping(typing);
        if (typing) typingTimer.current = setTimeout(() => setPeerTyping(false), TYPING_TIMEOUT_MS);
      })
      .on("presence", { event: "sync" }, () => {
        setPeerHere(Object.keys(channel.presenceState()).some((key) => key !== myId));
      })
      .subscribe((status) => {
        if (status === "SUBSCRIBED") void channel.track({ joined_at: new Date().toISOString() });
      });

    return () => {
      if (typingTimer.current) clearTimeout(typingTimer.current);
      channelRef.current = null;
      void supabase.removeChannel(channel);
    };
  }, [conversationId, myId, online, epoch]);

  const send = useCallback(
    (typing: boolean) => {
      const channel = channelRef.current;
      if (!channel) return;
      void channel.send({ type: "broadcast", event: "typing", payload: { userId: myId, typing } satisfies TypingPayload });
    },
    [myId],
  );

  /** Call on every keystroke; actually sends at most once per throttle window. */
  const notifyTyping = useCallback(() => {
    const now = Date.now();
    if (now - lastSentRef.current < TYPING_THROTTLE_MS) return;
    lastSentRef.current = now;
    send(true);
  }, [send]);

  const stopTyping = useCallback(() => {
    if (lastSentRef.current === 0) return;
    lastSentRef.current = 0;
    send(false);
  }, [send]);

  // A message from the peer means they stopped typing.
  const clearPeerTyping = useCallback(() => setPeerTyping(false), []);

  return { peerTyping, peerHere, notifyTyping, stopTyping, clearPeerTyping };
}
