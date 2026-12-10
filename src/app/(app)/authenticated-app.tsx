"use client";

import type { ReactNode } from "react";
import { AppShell } from "@/components/layout/app-shell";
import { useTotalUnread } from "@/features/conversations/hooks";
import { ConnectionBanner } from "@/features/realtime/connection-banner";
import { RealtimeProvider } from "@/features/realtime/realtime-provider";
import type { Profile } from "@/types/domain";

export function AuthenticatedApp({ initialProfile, children }: { initialProfile: Profile | null; children: ReactNode }) {
  return (
    <RealtimeProvider>
      <Shell initialProfile={initialProfile}>{children}</Shell>
    </RealtimeProvider>
  );
}

function Shell({ initialProfile, children }: { initialProfile: Profile | null; children: ReactNode }) {
  const unreadTotal = useTotalUnread();
  return (
    <AppShell initialProfile={initialProfile} unreadTotal={unreadTotal} banner={<ConnectionBanner />}>
      {children}
    </AppShell>
  );
}
