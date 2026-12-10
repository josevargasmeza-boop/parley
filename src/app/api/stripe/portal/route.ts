import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getStripe, isStripeConfigured, siteUrl } from "@/features/billing/stripe";

/** Opens the Stripe customer portal so a premium user can cancel (test mode). */
export async function POST(request: NextRequest) {
  if (!isStripeConfigured()) return NextResponse.json({ error: "Payments are not configured." }, { status: 501 });

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Not signed in." }, { status: 401 });

  const { data: profile } = await supabase.from("profiles").select("stripe_customer_id").eq("id", user.id).single();
  if (!profile?.stripe_customer_id) return NextResponse.json({ error: "No subscription found." }, { status: 404 });

  try {
    const session = await getStripe().billingPortal.sessions.create({
      customer: profile.stripe_customer_id,
      return_url: `${siteUrl(request.nextUrl.origin)}/premium`,
    });
    return NextResponse.json({ url: session.url });
  } catch (error) {
    console.error("[stripe] portal failed", error);
    return NextResponse.json({ error: "Could not open the billing portal." }, { status: 500 });
  }
}
