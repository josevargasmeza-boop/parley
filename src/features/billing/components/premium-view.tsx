"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Check, CreditCard, Sparkles } from "lucide-react";
import { PremiumBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, PageHeader } from "@/components/ui/misc";
import { toast } from "@/components/ui/toast";
import { useMyProfile } from "@/features/profile/hooks";
import { env } from "@/lib/env";

const perks = [
  "Premium badge next to your name in every chat",
  "Support an indie side project (it's a demo — nothing is charged)",
  "Priority spot in Explore (coming soon)",
];

async function redirectTo(endpoint: string) {
  const res = await fetch(endpoint, { method: "POST" });
  const body = (await res.json().catch(() => ({}))) as { url?: string; error?: string };
  if (!res.ok || !body.url) throw new Error(body.error ?? "Something went wrong");
  window.location.assign(body.url);
}

export function PremiumView() {
  const params = useSearchParams();
  const status = params.get("status");
  const { data: profile, refetch } = useMyProfile();
  const [loading, setLoading] = useState(false);

  // The webhook may land a moment after the redirect: poll briefly.
  useEffect(() => {
    if (status !== "success" || profile?.is_premium) return;
    const id = setInterval(() => void refetch(), 2000);
    const stop = setTimeout(() => clearInterval(id), 30_000);
    return () => {
      clearInterval(id);
      clearTimeout(stop);
    };
  }, [status, profile?.is_premium, refetch]);

  async function go(endpoint: string) {
    setLoading(true);
    try {
      await redirectTo(endpoint);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Something went wrong");
      setLoading(false);
    }
  }

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-2xl space-y-6 px-4 py-6 sm:px-6 sm:py-10">
        <PageHeader title="Premium" description="An optional Stripe integration in test mode." />

        {status === "cancelled" ? (
          <p className="rounded-xl bg-surface-2 px-4 py-3 text-sm text-muted-fg">Checkout was cancelled — no changes were made.</p>
        ) : null}
        {status === "success" && !profile?.is_premium ? (
          <p className="rounded-xl bg-brand-soft px-4 py-3 text-sm text-brand">Payment received — activating your badge…</p>
        ) : null}

        <Card className="overflow-hidden">
          <div className="bg-gradient-to-br from-amber-400 via-orange-500 to-rose-500 p-6 text-white">
            <Sparkles className="size-7" aria-hidden="true" />
            <h2 className="mt-3 text-xl font-semibold">Parley Premium</h2>
            <p className="mt-1 text-3xl font-semibold">
              $4.99<span className="text-base font-normal opacity-80"> / month</span>
            </p>
          </div>
          <div className="space-y-5 p-6">
            <ul className="space-y-2.5">
              {perks.map((perk) => (
                <li key={perk} className="flex gap-2.5 text-sm">
                  <Check className="mt-0.5 size-4 shrink-0 text-success" aria-hidden="true" />
                  {perk}
                </li>
              ))}
            </ul>

            {!env.premiumEnabled ? (
              <p className="rounded-xl bg-surface-2 px-4 py-3 text-sm text-muted-fg">Payments aren&apos;t enabled on this deployment.</p>
            ) : profile?.is_premium ? (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="flex items-center gap-2 text-sm font-medium">
                  You&apos;re Premium <PremiumBadge />
                </p>
                <Button variant="outline" loading={loading} onClick={() => go("/api/stripe/portal")}>
                  Manage subscription
                </Button>
              </div>
            ) : (
              <>
                <Button size="lg" className="w-full" loading={loading} onClick={() => go("/api/stripe/checkout")}>
                  <CreditCard className="size-4" aria-hidden="true" /> Upgrade with Stripe
                </Button>
                <p className="text-center text-xs text-muted-fg">
                  Test mode: use card <span className="font-mono text-fg">4242 4242 4242 4242</span>, any future date and any CVC.
                </p>
              </>
            )}
          </div>
        </Card>
      </div>
    </div>
  );
}
