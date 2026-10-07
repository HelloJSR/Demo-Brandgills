import crypto from "node:crypto";

// Razorpay Standard Checkout, server side. Keys are read from the environment
// (RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET) and the secret never leaves the
// server. Amounts are in the charge currency's minor unit (INR paise by default).

const API = "https://api.razorpay.com/v1";

export const razorpayConfigured = () => !!(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET);
export const razorpayKeyId = () => process.env.RAZORPAY_KEY_ID ?? "";
/** Test keys start with rzp_test_ — no real money moves. */
export const razorpayIsTest = () => razorpayKeyId().startsWith("rzp_test_");

async function call<T>(path: string, init?: { method?: "GET" | "POST"; body?: unknown }): Promise<T> {
  const auth = Buffer.from(`${process.env.RAZORPAY_KEY_ID}:${process.env.RAZORPAY_KEY_SECRET}`).toString("base64");
  const res = await fetch(`${API}${path}`, {
    method: init?.method ?? "GET",
    headers: { authorization: `Basic ${auth}`, "content-type": "application/json" },
    body: init?.body ? JSON.stringify(init.body) : undefined,
    cache: "no-store",
  });
  const json = (await res.json().catch(() => ({}))) as { error?: { description?: string } } & T;
  if (!res.ok) throw new Error(json.error?.description ?? `Razorpay returned ${res.status}`);
  return json;
}

export interface RazorpayOrder {
  id: string;
  amount: number;
  currency: string;
  status: string;
}
export interface RazorpayPayment {
  id: string;
  order_id: string | null;
  amount: number;
  currency: string;
  status: "created" | "authorized" | "captured" | "refunded" | "failed";
  method?: string;
}

/** `amountMinor` is in the currency's smallest unit (paise, fils, cents…). */
export function createRazorpayOrder(amountMinor: number, receipt: string, notes: Record<string, string>, currency = "INR") {
  return call<RazorpayOrder>("/orders", { method: "POST", body: { amount: amountMinor, currency, receipt, notes } });
}
export function getRazorpayPayment(paymentId: string) {
  return call<RazorpayPayment>(`/payments/${encodeURIComponent(paymentId)}`);
}
export function captureRazorpayPayment(paymentId: string, amountMinor: number, currency = "INR") {
  return call<RazorpayPayment>(`/payments/${encodeURIComponent(paymentId)}/capture`, { method: "POST", body: { amount: amountMinor, currency } });
}

/** The signature Razorpay Checkout returns: HMAC-SHA256(order_id|payment_id, key secret). */
export function verifyCheckoutSignature(orderId: string, paymentId: string, signature: string): boolean {
  const expected = crypto.createHmac("sha256", process.env.RAZORPAY_KEY_SECRET ?? "").update(`${orderId}|${paymentId}`).digest("hex");
  const a = Buffer.from(expected);
  const b = Buffer.from(signature);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
