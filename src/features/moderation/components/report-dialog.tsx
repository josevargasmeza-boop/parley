"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/input";
import { toast } from "@/components/ui/toast";
import { cn, getErrorMessage } from "@/lib/utils";
import type { ReportReason } from "@/types/domain";
import { REPORT_REASONS } from "../api";
import { useBlockUser, useReportUser } from "../hooks";

export function ReportDialog({
  open,
  onClose,
  userId,
  userName,
  conversationId,
}: {
  open: boolean;
  onClose: () => void;
  userId: string;
  userName: string;
  conversationId: string | null;
}) {
  const [reason, setReason] = useState<ReportReason>("spam");
  const [details, setDetails] = useState("");
  const [alsoBlock, setAlsoBlock] = useState(true);
  const report = useReportUser();
  const block = useBlockUser();

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    try {
      await report.mutateAsync({ reportedUserId: userId, conversationId, reason, details });
      if (alsoBlock) await block.mutateAsync(userId);
      toast.success("Thanks — our moderators will review this report.");
      setDetails("");
      onClose();
    } catch (err) {
      toast.error(getErrorMessage(err, "Could not send the report"));
    }
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={`Report ${userName}`}
      description="Reports are private. A moderator will review this conversation."
    >
      <form onSubmit={submit} className="space-y-4">
        <fieldset className="space-y-1.5">
          <legend className="mb-1 text-sm font-medium">What&apos;s going on?</legend>
          {REPORT_REASONS.map((r) => (
            <label
              key={r.value}
              className={cn(
                "flex cursor-pointer items-center gap-3 rounded-xl border px-3 py-2.5 text-sm transition-colors",
                reason === r.value ? "border-brand bg-brand-soft" : "border-border hover:bg-surface-2",
              )}
            >
              <input type="radio" name="reason" value={r.value} checked={reason === r.value} onChange={() => setReason(r.value)} className="accent-[var(--brand)]" />
              {r.label}
            </label>
          ))}
        </fieldset>
        <Textarea value={details} onChange={(e) => setDetails(e.target.value)} maxLength={1000} placeholder="Add details (optional)" rows={3} aria-label="Details" />
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={alsoBlock} onChange={(e) => setAlsoBlock(e.target.checked)} className="size-4 accent-[var(--brand)]" />
          Also block {userName}
        </label>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="danger" loading={report.isPending || block.isPending}>
            Send report
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

export function BlockDialog({ open, onClose, userId, userName }: { open: boolean; onClose: () => void; userId: string; userName: string }) {
  const block = useBlockUser();
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={`Block ${userName}?`}
      description={`${userName} won't be able to message you or find you in Explore. They won't be notified. You can unblock them any time from your profile.`}
    >
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={onClose}>
          Cancel
        </Button>
        <Button
          variant="danger"
          loading={block.isPending}
          onClick={() =>
            block.mutate(userId, {
              onSuccess: () => {
                toast.success(`${userName} blocked`);
                onClose();
              },
              onError: (err) => toast.error(getErrorMessage(err)),
            })
          }
        >
          Block
        </Button>
      </div>
    </Dialog>
  );
}
