import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getStripe, isStripeConfigured, PREMIUM_PLAN, siteUrl } from "@/features/billing/stripe";

/** Creates a Stripe Checkout session (subscription, test mode) for the signed-in user. */
export async function POST(request: NextRequest) {
  if (!isStripeConfigured()) return NextResponse.json({ error: "Payments are not configured." }, { status: 501 });

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Not signed in." }, { status: 401 });

  const { data: profile } = await supabase.from("profiles").select("*").eq("id", user.id).single();
  if (profile?.is_premium) return NextResponse.json({ error: "You're already Premium." }, { status: 409 });

  try {
    const stripe = getStripe();
    const origin = siteUrl(request.nextUrl.origin);

    let customerId = profile?.stripe_customer_id ?? null;
    if (!customerId) {
      const customer = await stripe.customers.create({
        email: user.email,
        name: profile?.display_name,
        metadata: { supabase_user_id: user.id },
      });
      customerId = customer.id;
      await createSupabaseAdminClient().from("profiles").update({ stripe_customer_id: customerId }).eq("id", user.id);
    }

    const priceId = process.env.STRIPE_PRICE_ID;
    const session = await stripe.checkout.sessions.create({
      mode: "subscription",
      customer: customerId,
      client_reference_id: user.id,
      metadata: { supabase_user_id: user.id },
      subscription_data: { metadata: { supabase_user_id: user.id } },
      line_items: [
        priceId
          ? { price: priceId, quantity: 1 }
          : {
              quantity: 1,
              price_data: {
                currency: PREMIUM_PLAN.currency,
                unit_amount: PREMIUM_PLAN.amountCents,
                recurring: { interval: PREMIUM_PLAN.interval },
                product_data: { name: PREMIUM_PLAN.name },
              },
            },
      ],
      success_url: `${origin}/premium?status=success`,
      cancel_url: `${origin}/premium?status=cancelled`,
    });

    return NextResponse.json({ url: session.url });
  } catch (error) {
    console.error("[stripe] checkout failed", error);
    return NextResponse.json({ error: "Could not start checkout." }, { status: 500 });
  }
}
