import { NextResponse, type NextRequest } from "next/server";
import type Stripe from "stripe";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getStripe, isActiveSubscription } from "@/features/billing/stripe";

export const runtime = "nodejs";

/**
 * Stripe → Supabase. The signature is verified against the raw body, then the
 * user's premium flag is set with the service-role client (users can't write
 * `is_premium` themselves — it's protected by column privileges).
 */
export async function POST(request: NextRequest) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  const signature = request.headers.get("stripe-signature");
  if (!secret || !signature) return NextResponse.json({ error: "Webhook not configured" }, { status: 400 });

  let event: Stripe.Event;
  try {
    event = getStripe().webhooks.constructEvent(await request.text(), signature, secret);
  } catch (error) {
    console.error("[stripe] invalid webhook signature", error);
    return NextResponse.json({ error: "Invalid signature" }, { status: 400 });
  }

  const admin = createSupabaseAdminClient();

  async function setPremium(
    match: { userId?: string | null; customerId?: string | null },
    premium: boolean,
    { startedNow = false } = {},
  ) {
    // premium_since is stamped when checkout completes and cleared when it ends.
    const patch = {
      is_premium: premium,
      ...(startedNow ? { premium_since: new Date().toISOString() } : premium ? {} : { premium_since: null }),
    };
    const query = admin.from("profiles").update(match.customerId ? { ...patch, stripe_customer_id: match.customerId } : patch);
    const { error } = match.userId ? await query.eq("id", match.userId) : await query.eq("stripe_customer_id", match.customerId!);
    if (error) throw error;
  }

  try {
    switch (event.type) {
      case "checkout.session.completed": {
        const session = event.data.object as Stripe.Checkout.Session;
        if (session.mode === "subscription" && (session.payment_status === "paid" || session.payment_status === "no_payment_required")) {
          await setPremium(
            {
              userId: session.client_reference_id ?? session.metadata?.supabase_user_id,
              customerId: typeof session.customer === "string" ? session.customer : session.customer?.id,
            },
            true,
            { startedNow: true },
          );
        }
        break;
      }
      case "customer.subscription.updated":
      case "customer.subscription.deleted": {
        const subscription = event.data.object as Stripe.Subscription;
        const active = event.type === "customer.subscription.updated" && isActiveSubscription(subscription.status);
        await setPremium(
          {
            userId: subscription.metadata?.supabase_user_id,
            customerId: typeof subscription.customer === "string" ? subscription.customer : subscription.customer.id,
          },
          active,
        );
        break;
      }
      default:
        break;
    }
  } catch (error) {
    console.error(`[stripe] failed to handle ${event.type}`, error);
    return NextResponse.json({ error: "Handler failed" }, { status: 500 }); // Stripe will retry
  }

  return NextResponse.json({ received: true });
}
