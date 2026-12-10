import type { Metadata } from "next";
import { Suspense } from "react";
import { PremiumView } from "@/features/billing/components/premium-view";

export const metadata: Metadata = { title: "Premium" };

export default function PremiumPage() {
  return (
    <Suspense>
      <PremiumView />
    </Suspense>
  );
}
