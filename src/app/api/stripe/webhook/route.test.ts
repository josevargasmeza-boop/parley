// @vitest-environment node
import Stripe from "stripe";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const updates: { patch: Record<string, unknown>; column: string; value: string }[] = [];
vi.mock("@/lib/supabase/admin", () => ({
  createSupabaseAdminClient: () => ({
    from: () => ({
      update: (patch: Record<string, unknown>) => ({
        eq: async (column: string, value: string) => {
          updates.push({ patch, column, value });
          return { error: null };
        },
      }),
    }),
  }),
}));

const SECRET = "whsec_test_secret";
process.env.STRIPE_SECRET_KEY = "sk_test_dummy";
process.env.STRIPE_WEBHOOK_SECRET = SECRET;

function signedRequest(event: object, secret = SECRET) {
  const payload = JSON.stringify(event);
  const header = new Stripe("sk_test_dummy").webhooks.generateTestHeaderString({ payload, secret });
  return new NextRequest("http://localhost/api/stripe/webhook", {
    method: "POST",
    body: payload,
    headers: { "stripe-signature": header },
  });
}

describe("Stripe webhook", () => {
  beforeEach(() => {
    updates.length = 0;
  });

  it("marks the user premium when checkout completes", async () => {
    const { POST } = await import("./route");
    const res = await POST(
      signedRequest({
        id: "evt_1",
        object: "event",
        type: "checkout.session.completed",
        data: { object: { object: "checkout.session", mode: "subscription", payment_status: "paid", client_reference_id: "user-1", customer: "cus_123", metadata: {} } },
      }),
    );
    expect(res.status).toBe(200);
    expect(updates).toEqual([
      { patch: expect.objectContaining({ is_premium: true, stripe_customer_id: "cus_123", premium_since: expect.any(String) }), column: "id", value: "user-1" },
    ]);
  });

  it("removes premium when the subscription is deleted", async () => {
    const { POST } = await import("./route");
    await POST(
      signedRequest({
        id: "evt_2",
        object: "event",
        type: "customer.subscription.deleted",
        data: { object: { object: "subscription", status: "canceled", customer: "cus_123", metadata: {} } },
      }),
    );
    expect(updates[0]).toMatchObject({ patch: { is_premium: false, premium_since: null }, column: "stripe_customer_id", value: "cus_123" });
  });

  it("rejects requests with an invalid signature", async () => {
    const { POST } = await import("./route");
    const res = await POST(signedRequest({ id: "evt_3", type: "checkout.session.completed", data: { object: {} } }, "whsec_wrong"));
    expect(res.status).toBe(400);
    expect(updates).toHaveLength(0);
  });
});
