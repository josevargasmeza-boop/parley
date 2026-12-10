"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowLeft, Check, Eye, X } from "lucide-react";
import { format } from "date-fns";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";
import { Card, EmptyState, Skeleton } from "@/components/ui/misc";
import { toast } from "@/components/ui/toast";
import { MessageBubble } from "@/features/chat/components/message-bubble";
import { getErrorMessage } from "@/lib/utils";
import { messageFromRow, type ReportStatus } from "@/types/domain";
import { useReportDetail, useUpdateReport } from "../hooks";
import { reasonLabel, statusTone } from "./admin-reports";

export function ReportReview({ reportId }: { reportId: string }) {
  const { data, isLoading, isError } = useReportDetail(reportId);
  const update = useUpdateReport(reportId);
  const [note, setNote] = useState("");

  useEffect(() => {
    if (data?.report.admin_note) setNote(data.report.admin_note);
  }, [data?.report.admin_note]);

  if (isLoading) return <Skeleton className="h-96" />;
  if (isError || !data) return <EmptyState title="Report not found" />;

  const { report, messages } = data;
  const reportedId = report.reported_user_id;

  function setStatus(status: ReportStatus) {
    update.mutate(
      { status, admin_note: note.trim() || null },
      {
        onSuccess: () => toast.success(`Report marked as ${status}`),
        onError: (err) => toast.error(getErrorMessage(err)),
      },
    );
  }

  return (
    <div className="space-y-4">
      <Link href="/admin/reports" className="inline-flex items-center gap-1.5 text-sm text-muted-fg hover:text-fg">
        <ArrowLeft className="size-4" /> All reports
      </Link>

      <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
        <Card className="flex max-h-[70vh] min-h-80 flex-col overflow-hidden">
          <div className="border-b border-border px-4 py-3">
            <h2 className="text-sm font-semibold">Reported conversation</h2>
            <p className="text-xs text-muted-fg">
              Read-only. Visible to admins only while a report references it. Messages from the reported user are on the left.
            </p>
          </div>
          <div className="flex-1 overflow-y-auto bg-bg py-3">
            {messages.length === 0 ? (
              <EmptyState title="No messages" description="The report isn't linked to a conversation, or it's empty." />
            ) : (
              messages.map((m, i) => (
                <MessageBubble
                  key={m.id}
                  message={messageFromRow(m)}
                  mine={m.sender_id !== reportedId}
                  groupedWithPrevious={i > 0 && messages[i - 1].sender_id === m.sender_id}
                />
              ))
            )}
          </div>
        </Card>

        <div className="space-y-4">
          <Card className="space-y-4 p-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold">Report</h2>
              <Badge tone={statusTone[report.status]}>{report.status}</Badge>
            </div>
            <dl className="space-y-3 text-sm">
              <div>
                <dt className="text-xs text-muted-fg">Reported user</dt>
                <dd className="mt-1 flex items-center gap-2 font-medium">
                  <Avatar name={report.reported?.display_name ?? "?"} src={report.reported?.avatar_url} size="xs" />
                  {report.reported?.display_name}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-muted-fg">Reported by</dt>
                <dd className="mt-1 flex items-center gap-2">
                  <Avatar name={report.reporter?.display_name ?? "?"} src={report.reporter?.avatar_url} size="xs" />
                  {report.reporter?.display_name}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-muted-fg">Reason</dt>
                <dd className="mt-0.5">{reasonLabel(report.reason)}</dd>
              </div>
              {report.details ? (
                <div>
                  <dt className="text-xs text-muted-fg">Details</dt>
                  <dd className="mt-0.5 rounded-lg bg-surface-2 p-2.5">{report.details}</dd>
                </div>
              ) : null}
              <div>
                <dt className="text-xs text-muted-fg">Filed</dt>
                <dd className="mt-0.5">{format(new Date(report.created_at), "MMM d, yyyy 'at' HH:mm")}</dd>
              </div>
            </dl>
          </Card>

          <Card className="space-y-3 p-4">
            <label htmlFor="admin-note" className="text-sm font-semibold">
              Moderator note
            </label>
            <Textarea id="admin-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} rows={3} placeholder="Internal note (optional)" />
            <div className="grid grid-cols-3 gap-2">
              <Button variant="outline" size="sm" onClick={() => setStatus("reviewing")} loading={update.isPending && update.variables?.status === "reviewing"}>
                <Eye className="size-4" /> Review
              </Button>
              <Button size="sm" onClick={() => setStatus("resolved")} loading={update.isPending && update.variables?.status === "resolved"}>
                <Check className="size-4" /> Resolve
              </Button>
              <Button variant="secondary" size="sm" onClick={() => setStatus("dismissed")} loading={update.isPending && update.variables?.status === "dismissed"}>
                <X className="size-4" /> Dismiss
              </Button>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
