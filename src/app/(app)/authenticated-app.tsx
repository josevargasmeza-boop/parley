"use client";

import type { ReactNode } from "react";
import { AppShell } from "@/components/layout/app-shell";
import type { Profile } from "@/types/domain";

export function AuthenticatedApp({ initialProfile, children }: { initialProfile: Profile | null; children: ReactNode }) {
  return <AppShell initialProfile={initialProfile}>{children}</AppShell>;
}
