"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowLeft, Ban, Flag, MoreVertical, ShieldCheck } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { PremiumBadge } from "@/components/ui/badge";
import { Menu, MenuItem } from "@/components/ui/menu";
import { toast } from "@/components/ui/toast";
import { BlockDialog, ReportDialog } from "@/features/moderation/components/report-dialog";
import { useUnblockUser } from "@/features/moderation/hooks";
import { NetworkSimulatorToggle } from "@/features/realtime/network-simulator";
import { cn } from "@/lib/utils";

export function ChatHeader({
  conversationId,
  user,
  online,
  typing,
  iBlockedThem,
}: {
  conversationId: string;
  user: { id: string; name: string; avatarUrl: string | null; isPremium: boolean };
  online: boolean;
  typing: boolean;
  iBlockedThem: boolean;
}) {
  const [dialog, setDialog] = useState<"report" | "block" | null>(null);
  const unblock = useUnblockUser();

  return (
    <header className="flex shrink-0 items-center gap-2 border-b border-border bg-surface/95 px-2 py-2.5 backdrop-blur sm:px-4">
      <Link href="/chats" className="rounded-xl p-2 text-muted-fg hover:bg-surface-2 hover:text-fg md:hidden" aria-label="Back to chats">
        <ArrowLeft className="size-5" />
      </Link>
      <Avatar name={user.name} src={user.avatarUrl} online={online} />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <h2 className="truncate font-semibold">{user.name}</h2>
          {user.isPremium ? <PremiumBadge /> : null}
        </div>
        <p className={cn("text-xs", typing ? "font-medium text-brand" : "text-muted-fg")} aria-live="polite">
          {typing ? "typing…" : online ? "Online" : "Offline"}
        </p>
      </div>

      <NetworkSimulatorToggle />

      <Menu label="Conversation options" trigger={<MoreVertical className="size-5" />}>
        {(close) => (
          <>
            {iBlockedThem ? (
              <MenuItem
                onSelect={() => {
                  close();
                  unblock.mutate(user.id, { onSuccess: () => toast.success(`${user.name} unblocked`) });
                }}
              >
                <ShieldCheck className="size-4" /> Unblock {user.name}
              </MenuItem>
            ) : (
              <MenuItem
                danger
                onSelect={() => {
                  close();
                  setDialog("block");
                }}
              >
                <Ban className="size-4" /> Block
              </MenuItem>
            )}
            <MenuItem
              danger
              onSelect={() => {
                close();
                setDialog("report");
              }}
            >
              <Flag className="size-4" /> Report
            </MenuItem>
          </>
        )}
      </Menu>

      <ReportDialog
        open={dialog === "report"}
        onClose={() => setDialog(null)}
        userId={user.id}
        userName={user.name}
        conversationId={conversationId}
      />
      <BlockDialog open={dialog === "block"} onClose={() => setDialog(null)} userId={user.id} userName={user.name} />
    </header>
  );
}
