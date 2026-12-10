"use client";

import Link from "next/link";
import { useState } from "react";
import { ChevronRight, ShieldCheck } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, EmptyState, Skeleton } from "@/components/ui/misc";
import { REPORT_REASONS } from "@/features/moderation/api";
import { cn, formatListTime } from "@/lib/utils";
import type { ReportStatus } from "@/types/domain";
import { useReports } from "../hooks";

const FILTERS: { value: ReportStatus | "all"; label: string }[] = [
  { value: "open", label: "Open" },
  { value: "reviewing", label: "In review" },
  { value: "resolved", label: "Resolved" },
  { value: "dismissed", label: "Dismissed" },
  { value: "all", label: "All" },
];

export const statusTone = { open: "danger", reviewing: "warning", resolved: "success", dismissed: "neutral" } as const;
export const reasonLabel = (value: string) => REPORT_REASONS.find((r) => r.value === value)?.label ?? value;

export function AdminReports() {
  const [status, setStatus] = useState<ReportStatus | "all">("open");
  const { data, isLoading, isError, refetch } = useReports(status);

  return (
    <div className="space-y-4">
      <div role="tablist" aria-label="Filter reports" className="flex flex-wrap gap-1.5">
        {FILTERS.map((f) => (
          <button
            key={f.value}
            role="tab"
            aria-selected={status === f.value}
            onClick={() => setStatus(f.value)}
            className={cn(
              "rounded-full px-3 py-1.5 text-sm font-medium transition-colors",
              status === f.value ? "bg-fg text-bg" : "bg-surface-2 text-muted-fg hover:text-fg",
            )}
          >
            {f.label}
          </button>
        ))}
      </div>

      <Card className="overflow-hidden">
        {isLoading ? (
          <div className="space-y-2 p-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="h-14" />
            ))}
          </div>
        ) : isError ? (
          <EmptyState title="Couldn't load reports" action={<Button onClick={() => refetch()}>Retry</Button>} />
        ) : !data?.length ? (
          <EmptyState icon={<ShieldCheck className="size-6" />} title="Queue is clear" description="No reports with this status." />
        ) : (
          <ul className="divide-y divide-border">
            {data.map((r) => (
              <li key={r.id}>
                <Link href={`/admin/reports/${r.id}`} className="flex items-center gap-3 px-4 py-3.5 hover:bg-surface-2/60">
                  <Avatar name={r.reported?.display_name ?? "?"} src={r.reported?.avatar_url} size="sm" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm">
                      <span className="font-semibold">{r.reported?.display_name ?? "Deleted user"}</span>
                      <span className="text-muted-fg"> reported by {r.reporter?.display_name ?? "deleted user"}</span>
                    </p>
                    <p className="truncate text-xs text-muted-fg">
                      {reasonLabel(r.reason)}
                      {r.details ? ` · “${r.details}”` : ""}
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1">
                    <Badge tone={statusTone[r.status]}>{r.status}</Badge>
                    <span className="text-xs text-muted-fg">{formatListTime(r.created_at)}</span>
                  </div>
                  <ChevronRight className="size-4 shrink-0 text-muted-fg" aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
