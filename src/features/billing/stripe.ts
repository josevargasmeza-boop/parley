import "server-only";
import Stripe from "stripe";

let stripe: Stripe | null = null;

export function isStripeConfigured() {
  return !!process.env.STRIPE_SECRET_KEY;
}

export function getStripe(): Stripe {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) throw new Error("STRIPE_SECRET_KEY is not set");
  if (!key.startsWith("sk_test_") && process.env.ALLOW_STRIPE_LIVE !== "true") {
    // This is a demo: refuse live keys unless explicitly allowed.
    throw new Error("Use a Stripe TEST key (sk_test_…) for this demo.");
  }
  stripe ??= new Stripe(key, { appInfo: { name: "Parley demo" } });
  return stripe;
}

export const PREMIUM_PLAN = {
  name: "Parley Premium",
  amountCents: 499,
  currency: "usd",
  interval: "month" as const,
};

export function siteUrl(requestOrigin: string) {
  return (process.env.NEXT_PUBLIC_SITE_URL || requestOrigin).replace(/\/$/, "");
}

/** Subscription states that grant premium. */
export function isActiveSubscription(status: Stripe.Subscription.Status) {
  return status === "active" || status === "trialing";
}
