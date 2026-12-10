import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { getCurrentUser } from "@/lib/supabase/server";
import { SessionProvider } from "@/features/auth/session-context";
import { AuthenticatedApp } from "./authenticated-app";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: ReactNode }) {
  const { user, profile } = await getCurrentUser();
  if (!user) redirect("/login");

  return (
    <SessionProvider value={{ userId: user.id, email: user.email ?? "" }}>
      <AuthenticatedApp initialProfile={profile}>{children}</AuthenticatedApp>
    </SessionProvider>
  );
}
