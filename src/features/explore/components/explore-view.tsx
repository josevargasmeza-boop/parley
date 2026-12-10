"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Hand, MessageCircle, Search, UsersRound } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { PremiumBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, EmptyState, PageHeader, Skeleton } from "@/components/ui/misc";
import { toast } from "@/components/ui/toast";
import { useOnlineUsers } from "@/features/realtime/presence-store";
import { getErrorMessage } from "@/lib/utils";
import { useExploreProfiles, useStartConversation } from "../hooks";

export function ExploreView() {
  const [search, setSearch] = useState("");
  const { data, isLoading, isError, refetch } = useExploreProfiles(search);
  const start = useStartConversation();
  const router = useRouter();
  const online = useOnlineUsers();

  async function sayHello(userId: string, existing: string | null) {
    if (existing) return router.push(`/chats/${existing}`);
    try {
      const conversationId = await start.mutateAsync(userId);
      router.push(`/chats/${conversationId}`);
    } catch (err) {
      toast.error(getErrorMessage(err, "Could not start the conversation"));
    }
  }

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-5xl space-y-6 px-4 py-6 sm:px-6 sm:py-10">
        <PageHeader title="Explore" description="Find people and start a conversation." />

        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-fg" aria-hidden="true" />
          <Input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name or bio"
            className="pl-10"
            aria-label="Search people"
          />
        </div>

        {isLoading ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} className="h-44 rounded-2xl" />
            ))}
          </div>
        ) : isError ? (
          <EmptyState
            title="Couldn't load people"
            description="Check your connection and try again."
            action={<Button onClick={() => refetch()}>Retry</Button>}
          />
        ) : !data?.length ? (
          <EmptyState
            icon={<UsersRound className="size-6" />}
            title={search ? "No matches" : "No one here yet"}
            description={search ? "Try a different name." : "Invite a friend to sign up and say hello."}
          />
        ) : (
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {data.map((person) => (
              <li key={person.id}>
                <Card className="flex h-full flex-col p-5 transition-shadow hover:shadow-md">
                  <div className="flex items-center gap-3">
                    <Avatar name={person.display_name} src={person.avatar_url} size="lg" online={online.has(person.id)} />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <p className="truncate font-semibold">{person.display_name}</p>
                        {person.is_premium ? <PremiumBadge compact /> : null}
                      </div>
                      <p className="text-xs text-muted-fg">{online.has(person.id) ? "Online now" : "Offline"}</p>
                    </div>
                  </div>
                  <p className="mt-3 line-clamp-2 min-h-10 flex-1 text-sm text-muted-fg">{person.bio || "No bio yet."}</p>
                  <Button
                    className="mt-4 w-full"
                    variant={person.conversation_id ? "outline" : "primary"}
                    loading={start.isPending && start.variables === person.id}
                    onClick={() => sayHello(person.id, person.conversation_id)}
                  >
                    {person.conversation_id ? (
                      <>
                        <MessageCircle className="size-4" aria-hidden="true" /> Open chat
                      </>
                    ) : (
                      <>
                        <Hand className="size-4" aria-hidden="true" /> Say hello
                      </>
                    )}
                  </Button>
                </Card>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
