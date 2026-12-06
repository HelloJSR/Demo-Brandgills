import "server-only";
import crypto from "node:crypto";

// Stripe Checkout, server side. Keys come from the environment
// (STRIPE_SECRET_KEY, NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY, and for the webhook
// STRIPE_WEBHOOK_SECRET); the secret never leaves the server. Talks to the
// REST API directly (form-encoded), so no SDK is needed. Amounts are in the
// charge currency's minor unit (fils, cents, paise…).

const API = "https://api.stripe.com/v1";

export const stripeConfigured = () => !!process.env.STRIPE_SECRET_KEY;
/** Test keys start with sk_test_ — no real money moves. */
export const stripeIsTest = () => (process.env.STRIPE_SECRET_KEY ?? "").trim().startsWith("sk_test_");

/** Stripe's form encoding: nested objects and arrays as a[b][0][c]=… */
function encode(value: unknown, prefix = "", out: string[] = []): string[] {
  if (value === undefined || value === null) return out;
  if (Array.isArray(value)) value.forEach((v, i) => encode(v, `${prefix}[${i}]`, out));
  else if (typeof value === "object") for (const [k, v] of Object.entries(value)) encode(v, prefix ? `${prefix}[${k}]` : k, out);
  else out.push(`${encodeURIComponent(prefix)}=${encodeURIComponent(String(value))}`);
  return out;
}

/** Keys, secrets and webhook secrets never appear in a message — not in logs, not on screen. */
const hideSecrets = (text: string) => text.replace(/(?:sk|rk|pk|whsec)_(?:live|test)?_?[A-Za-z0-9]{8,}/g, "[hidden]");

/** The secret key as saved, but only when it is one single, well-formed key (a pasted .env block or stray space is refused). */
function secretKey(): string {
  const key = (process.env.STRIPE_SECRET_KEY ?? "").trim();
  if (!/^(?:sk|rk)_(?:live|test)_[A-Za-z0-9]+$/.test(key)) {
    console.error("[stripe] STRIPE_SECRET_KEY is not a single valid Stripe key (it must be only sk_live_… or sk_test_…, on one line, with nothing else in it).");
    throw new Error("Payments aren't set up correctly yet. Please contact support.");
  }
  return key;
}

async function call<T>(path: string, init?: { method?: "GET" | "POST"; body?: Record<string, unknown>; idempotencyKey?: string }): Promise<T> {
  const res = await fetch(`${API}${path}`, {
    method: init?.method ?? "GET",
    headers: {
      authorization: `Bearer ${secretKey()}`,
      "content-type": "application/x-www-form-urlencoded",
      ...(init?.idempotencyKey ? { "idempotency-key": init.idempotencyKey } : {}),
    },
    body: init?.body ? encode(init.body).join("&") : undefined,
    cache: "no-store",
  });
  const json = (await res.json().catch(() => ({}))) as { error?: { message?: string } } & T;
  if (!res.ok) throw new Error(hideSecrets(json.error?.message ?? `Stripe returned ${res.status}`));
  return json;
}

export interface StripeCheckoutSession {
  id: string;
  url: string | null;
  status: "open" | "complete" | "expired";
  payment_status: "paid" | "unpaid" | "no_payment_required";
  amount_total: number | null;
  currency: string | null;
  payment_intent: string | null;
  client_reference_id: string | null;
  metadata: Record<string, string>;
}

/** A one-off Checkout payment. `amountMinor` is in the currency's smallest unit. */
export function createCheckoutSession(input: {
  amountMinor: number;
  currency: string;
  name: string;
  description?: string;
  successUrl: string;
  cancelUrl: string;
  email?: string | null;
  clientReferenceId: string;
  metadata: Record<string, string>;
  idempotencyKey: string;
}) {
  return call<StripeCheckoutSession>("/checkout/sessions", {
    method: "POST",
    idempotencyKey: input.idempotencyKey,
    body: {
      mode: "payment",
      success_url: input.successUrl,
      cancel_url: input.cancelUrl,
      client_reference_id: input.clientReferenceId,
      ...(input.email ? { customer_email: input.email } : {}),
      metadata: input.metadata,
      payment_intent_data: { metadata: input.metadata, description: input.name },
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: input.currency.toLowerCase(),
            unit_amount: input.amountMinor,
            product_data: { name: input.name, ...(input.description ? { description: input.description } : {}) },
          },
        },
      ],
    },
  });
}

export function getCheckoutSession(sessionId: string) {
  return call<StripeCheckoutSession & { mode?: string; setup_intent?: string | null; customer?: string | null }>(`/checkout/sessions/${encodeURIComponent(sessionId)}`);
}

// ---------------------------------------------------------------------------
// Membership trials with a card on file (lib/plan-trial-billing.ts): a Stripe
// customer, a Checkout that saves the card (setup) or charges the trial price
// and saves it, and an off-session charge of the full plan when the trial ends.
// ---------------------------------------------------------------------------

export function createCustomer(input: { profileId: string; email?: string | null; name?: string | null }) {
  return call<{ id: string }>("/customers", {
    method: "POST",
    idempotencyKey: `bg_customer_${input.profileId}_${new Date().toISOString().slice(0, 10)}`,
    body: { ...(input.email ? { email: input.email } : {}), ...(input.name ? { name: input.name } : {}), metadata: { profile_id: input.profileId } },
  });
}

/** Checkout for a trial: "setup" saves a card for later; "payment" charges the trial price and saves the card. */
export function createTrialCheckout(input: {
  mode: "setup" | "payment";
  customer: string;
  amountMinor: number;
  currency: string;
  name: string;
  successUrl: string;
  cancelUrl: string;
  clientReferenceId: string;
  metadata: Record<string, string>;
  idempotencyKey: string;
}) {
  const base = {
    success_url: input.successUrl,
    cancel_url: input.cancelUrl,
    client_reference_id: input.clientReferenceId,
    customer: input.customer,
    metadata: input.metadata,
  };
  const body =
    input.mode === "setup"
      ? { ...base, mode: "setup", payment_method_types: ["card"], setup_intent_data: { metadata: input.metadata, description: input.name } }
      : {
          ...base,
          mode: "payment",
          payment_method_types: ["card"],
          payment_intent_data: { setup_future_usage: "off_session", metadata: input.metadata, description: input.name },
          line_items: [{ quantity: 1, price_data: { currency: input.currency.toLowerCase(), unit_amount: input.amountMinor, product_data: { name: input.name } } }],
        };
  return call<StripeCheckoutSession>("/checkout/sessions", { method: "POST", idempotencyKey: input.idempotencyKey, body });
}

export function getSetupIntent(id: string) {
  return call<{ id: string; status: string; payment_method: string | null }>(`/setup_intents/${encodeURIComponent(id)}`);
}

export function getPaymentIntent(id: string) {
  return call<{ id: string; status: string; payment_method: string | null }>(`/payment_intents/${encodeURIComponent(id)}`);
}

/** The card's fingerprint: the same for the same card number on every account. Null for other payment methods. */
export async function getCardFingerprint(paymentMethodId: string): Promise<string | null> {
  const pm = await call<{ card?: { fingerprint?: string | null } | null }>(`/payment_methods/${encodeURIComponent(paymentMethodId)}`);
  return pm.card?.fingerprint ?? null;
}

/** Charges a saved card without the customer present (the end of a trial). Throws with Stripe's message when declined. */
export function chargeSavedCard(input: { customer: string; paymentMethod: string; amountMinor: number; currency: string; description: string; metadata: Record<string, string>; idempotencyKey: string }) {
  return call<{ id: string; status: string }>("/payment_intents", {
    method: "POST",
    idempotencyKey: input.idempotencyKey,
    body: {
      amount: input.amountMinor,
      currency: input.currency.toLowerCase(),
      customer: input.customer,
      payment_method: input.paymentMethod,
      off_session: true,
      confirm: true,
      description: input.description,
      metadata: input.metadata,
    },
  });
}

/**
 * Checks a webhook's Stripe-Signature header ("t=…,v1=…") against the raw body:
 * HMAC-SHA256 of "t.body" with the endpoint's signing secret, and a timestamp no
 * older than five minutes.
 */
export function verifyWebhookSignature(rawBody: string, header: string | null): boolean {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret || !header) return false;
  const parts = Object.fromEntries(header.split(",").map((p) => p.split("=", 2) as [string, string]));
  const t = Number(parts.t);
  const signatures = header
    .split(",")
    .filter((p) => p.startsWith("v1="))
    .map((p) => p.slice(3));
  if (!t || !signatures.length || Math.abs(Date.now() / 1000 - t) > 300) return false;
  const expected = crypto.createHmac("sha256", secret).update(`${t}.${rawBody}`).digest("hex");
  return signatures.some((sig) => {
    const a = Buffer.from(expected);
    const b = Buffer.from(sig);
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  });
}

/** "Visa ending 4242" for a PaymentIntent, when Stripe says which card paid. */
export async function getPaymentCardLabel(paymentIntentId: string): Promise<string | null> {
  if (!paymentIntentId.startsWith("pi_")) return null;
  try {
    const pi = await call<{ latest_charge?: { payment_method_details?: { type?: string; card?: { brand?: string; last4?: string } } } | null }>(
      `/payment_intents/${encodeURIComponent(paymentIntentId)}?expand[]=latest_charge`,
    );
    const d = pi.latest_charge?.payment_method_details;
    if (d?.card?.last4) {
      const brand = (d.card.brand ?? "card").replace(/^amex$/, "American Express").replace(/^\w/, (ch) => ch.toUpperCase());
      return `${brand} ending ${d.card.last4}`;
    }
    return d?.type ? d.type.replace(/_/g, " ").replace(/^\w/, (ch) => ch.toUpperCase()) : null;
  } catch {
    return null;
  }
}
