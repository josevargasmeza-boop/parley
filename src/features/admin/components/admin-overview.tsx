"use client";

import Link from "next/link";
import { Flag, MessageSquare, MessagesSquare, Sparkles, UserPlus, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, EmptyState, Skeleton } from "@/components/ui/misc";
import { useAdminMetrics } from "../hooks";
import { DailyBarChart } from "./daily-bar-chart";

export function AdminOverview() {
  const { data, isLoading, isError, refetch } = useAdminMetrics(14);

  if (isError) {
    return <EmptyState title="Couldn't load metrics" action={<Button onClick={() => refetch()}>Retry</Button>} />;
  }

  const stats = [
    { label: "Total users", value: data?.total_users, icon: Users, sub: data ? `+${data.new_users_7d} this week` : "" },
    { label: "Messages", value: data?.total_messages, icon: MessageSquare, sub: data ? `${data.messages_24h} in the last 24h` : "" },
    { label: "Active chats (7d)", value: data?.active_conversations_7d, icon: MessagesSquare, sub: "with at least one message" },
    { label: "Open reports", value: data?.open_reports, icon: Flag, sub: "open or in review", href: "/admin/reports" },
    { label: "Premium members", value: data?.premium_users, icon: Sparkles, sub: "active subscriptions" },
    { label: "New users (7d)", value: data?.new_users_7d, icon: UserPlus, sub: "sign-ups" },
  ];

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        {stats.map(({ label, value, icon: Icon, sub, href }) => {
          const body = (
            <Card className="h-full p-4 transition-shadow hover:shadow-md">
              <div className="flex items-center justify-between text-muted-fg">
                <span className="text-xs font-medium sm:text-sm">{label}</span>
                <Icon className="size-4" aria-hidden="true" />
              </div>
              {isLoading ? (
                <Skeleton className="mt-3 h-8 w-20" />
              ) : (
                <p className="mt-2 text-2xl font-semibold tracking-tight tabular-nums sm:text-3xl">{(value ?? 0).toLocaleString()}</p>
              )}
              <p className="mt-1 text-xs text-muted-fg">{sub}</p>
            </Card>
          );
          return href ? (
            <Link key={label} href={href}>
              {body}
            </Link>
          ) : (
            <div key={label}>{body}</div>
          );
        })}
      </div>

      <Card className="p-4 sm:p-5">
        <h2 className="text-sm font-semibold">Messages per day — last 14 days</h2>
        <p className="mb-3 text-xs text-muted-fg">All conversations, UTC days.</p>
        {isLoading || !data ? <Skeleton className="h-52" /> : <DailyBarChart data={data.messages_per_day} label="Messages per day, last 14 days" />}
      </Card>

      <Card className="p-4 sm:p-5">
        <h2 className="text-sm font-semibold">Sign-ups per day — last 14 days</h2>
        <p className="mb-3 text-xs text-muted-fg">New accounts, UTC days.</p>
        {isLoading || !data ? <Skeleton className="h-52" /> : <DailyBarChart data={data.signups_per_day} label="Sign-ups per day, last 14 days" />}
      </Card>
    </div>
  );
}
