"use client";

import { useState } from "react";
import { ChevronLeft, ChevronRight, Search } from "lucide-react";
import { format } from "date-fns";
import { Avatar } from "@/components/ui/avatar";
import { Badge, PremiumBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, EmptyState, Skeleton } from "@/components/ui/misc";
import { useDebouncedValue } from "@/features/explore/hooks";
import { useAdminUsers } from "../hooks";

const PAGE_SIZE = 20;

export function AdminUsers() {
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);
  const term = useDebouncedValue(search.trim());
  const { data, isLoading, isError, refetch } = useAdminUsers(term, page);
  const totalPages = Math.max(1, Math.ceil((data?.total ?? 0) / PAGE_SIZE));

  return (
    <div className="space-y-4">
      <div className="relative max-w-sm">
        <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-fg" aria-hidden="true" />
        <Input
          type="search"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(0);
          }}
          placeholder="Search name or email"
          className="pl-10"
          aria-label="Search users"
        />
      </div>

      <Card className="overflow-hidden">
        {isError ? (
          <EmptyState title="Couldn't load users" action={<Button onClick={() => refetch()}>Retry</Button>} />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead className="border-b border-border bg-surface-2/60 text-xs text-muted-fg uppercase">
                <tr>
                  <th className="px-4 py-3 font-medium">User</th>
                  <th className="px-4 py-3 font-medium">Role</th>
                  <th className="px-4 py-3 text-right font-medium">Messages</th>
                  <th className="px-4 py-3 text-right font-medium">Reports</th>
                  <th className="px-4 py-3 font-medium">Joined</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {isLoading
                  ? Array.from({ length: 6 }).map((_, i) => (
                      <tr key={i}>
                        <td colSpan={5} className="px-4 py-3">
                          <Skeleton className="h-8" />
                        </td>
                      </tr>
                    ))
                  : data?.users.map((u) => (
                      <tr key={u.id} className="hover:bg-surface-2/50">
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-3">
                            <Avatar name={u.display_name} src={u.avatar_url} size="sm" />
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 font-medium">
                                {u.display_name} {u.is_premium ? <PremiumBadge compact /> : null}
                              </div>
                              <div className="truncate text-xs text-muted-fg">{u.email}</div>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <Badge tone={u.role === "admin" ? "brand" : "neutral"}>{u.role}</Badge>
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums">{u.message_count.toLocaleString()}</td>
                        <td className="px-4 py-3 text-right tabular-nums">
                          {u.reports_received > 0 ? <Badge tone="danger">{u.reports_received}</Badge> : <span className="text-muted-fg">0</span>}
                        </td>
                        <td className="px-4 py-3 text-muted-fg">{format(new Date(u.created_at), "MMM d, yyyy")}</td>
                      </tr>
                    ))}
              </tbody>
            </table>
            {!isLoading && !data?.users.length ? <EmptyState title="No users found" /> : null}
          </div>
        )}
      </Card>

      <div className="flex items-center justify-between text-sm text-muted-fg">
        <span>{data ? `${data.total.toLocaleString()} users` : ""}</span>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => setPage((p) => p - 1)} disabled={page === 0} aria-label="Previous page">
            <ChevronLeft className="size-4" />
          </Button>
          <span className="tabular-nums">
            {page + 1} / {totalPages}
          </span>
          <Button variant="outline" size="sm" onClick={() => setPage((p) => p + 1)} disabled={page + 1 >= totalPages} aria-label="Next page">
            <ChevronRight className="size-4" />
          </Button>
        </div>
      </div>
    </div>
  );
}
