import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { getCurrentUser } from "@/lib/supabase/server";
import { AdminNav } from "@/features/admin/components/admin-nav";

/**
 * Server-side gate: non-admins get a 404. This is UX only — the real
 * protection is in the database (admin RPCs assert the role, RLS limits reads).
 */
export default async function AdminLayout({ children }: { children: ReactNode }) {
  const { profile } = await getCurrentUser();
  if (profile?.role !== "admin") notFound();

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6 sm:py-10">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Admin</h1>
          <p className="mt-1 text-sm text-muted-fg">Usage, users and moderation.</p>
        </div>
        <AdminNav />
        {children}
      </div>
    </div>
  );
}
