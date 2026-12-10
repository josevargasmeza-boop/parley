"use client";

import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card, Skeleton } from "@/components/ui/misc";
import { toast } from "@/components/ui/toast";
import { getErrorMessage } from "@/lib/utils";
import { useBlockedUsers, useUnblockUser } from "../hooks";

export function BlockedUsers() {
  const { data, isLoading } = useBlockedUsers();
  const unblock = useUnblockUser();

  return (
    <Card className="p-5 sm:p-6">
      <h2 className="text-base font-semibold">Blocked people</h2>
      <p className="mt-1 text-sm text-muted-fg">Blocked people can&apos;t message you or find you in Explore.</p>
      <div className="mt-4">
        {isLoading ? (
          <Skeleton className="h-12" />
        ) : !data?.length ? (
          <p className="rounded-xl bg-surface-2 px-3 py-3 text-sm text-muted-fg">You haven&apos;t blocked anyone.</p>
        ) : (
          <ul className="divide-y divide-border">
            {data.map((user) => (
              <li key={user.id} className="flex items-center gap-3 py-2.5">
                <Avatar name={user.displayName} src={user.avatarUrl} size="sm" />
                <span className="flex-1 truncate text-sm font-medium">{user.displayName}</span>
                <Button
                  variant="outline"
                  size="sm"
                  loading={unblock.isPending && unblock.variables === user.id}
                  onClick={() =>
                    unblock.mutate(user.id, {
                      onSuccess: () => toast.success(`${user.displayName} unblocked`),
                      onError: (err) => toast.error(getErrorMessage(err)),
                    })
                  }
                >
                  Unblock
                </Button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Card>
  );
}
