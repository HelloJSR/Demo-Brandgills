import { NextResponse } from "next/server";
import { verifyWebhookSignature } from "@/lib/stripe";
import { fulfilCheckout } from "@/lib/payment-fulfil";

// Stripe → BrandGills: a Checkout payment finished. Credits it even when the
// payer never came back to the site (closed the tab, lost connection). Point a
// webhook at /api/payments/stripe/webhook for checkout.session.completed and
// checkout.session.async_payment_succeeded, and put its signing secret in
// STRIPE_WEBHOOK_SECRET. The event body is only used for the session id —
// the session itself is read back from Stripe before anything is credited.

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const raw = await request.text();
  if (!verifyWebhookSignature(raw, request.headers.get("stripe-signature"))) {
    return NextResponse.json({ error: "Invalid signature" }, { status: 400 });
  }
  let event: { type?: string; data?: { object?: { id?: string; object?: string } } };
  try {
    event = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: "Invalid body" }, { status: 400 });
  }
  const session = event.data?.object;
  if ((event.type === "checkout.session.completed" || event.type === "checkout.session.async_payment_succeeded") && session?.object === "checkout.session" && session.id) {
    const res = await fulfilCheckout(session.id);
    // A payment we don't know (another app on the same Stripe account) is acknowledged and skipped.
    if ("error" in res && !/wasn't found/.test(res.error)) {
      // Non-2xx makes Stripe retry later.
      return NextResponse.json({ error: res.error }, { status: 500 });
    }
  }
  return NextResponse.json({ received: true });
}
