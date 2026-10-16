"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/icons/Icon";
import { Modal } from "@/components/ui/Modal";
import { confirmPayment, previewPayment, startPayment, type PaymentPurpose, type PaymentSummary } from "@/lib/actions/payments";

interface CheckoutResponse {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}
interface RazorpayCheckout {
  open: () => void;
  on: (event: "payment.failed", cb: (r: { error?: { description?: string } }) => void) => void;
}
declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => RazorpayCheckout;
  }
}

function loadCheckoutScript(): Promise<boolean> {
  if (window.Razorpay) return Promise.resolve(true);
  return new Promise((resolve) => {
    const s = document.createElement("script");
    s.src = "https://checkout.razorpay.com/v1/checkout.js";
    s.onload = () => resolve(true);
    s.onerror = () => resolve(false);
    document.body.appendChild(s);
  });
}

/**
 * The "Pay" button for wallet top-ups, credit packs and memberships. Clicking
 * it first opens an order summary (what is being bought and the total); only
 * "Continue to payment" opens Razorpay Checkout. The price is worked out on
 * the server; the browser only opens Checkout and hands the result back for
 * verification.
 */
export function PayWithRazorpay({
  purpose,
  reference = "",
  amountLocal,
  label,
  disabled,
  className = "btn btn-gold btn-sm",
  coupon,
}: {
  purpose: PaymentPurpose;
  /** Credit package id / membership plan id. */
  reference?: string;
  /** Wallet top-up amount in the user's own currency. */
  amountLocal?: number;
  label: string;
  disabled?: boolean;
  className?: string;
  /** A membership coupon code to apply; the server checks it again and prices the order. */
  coupon?: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "error" | "success"; text: string } | null>(null);
  // Order summary step.
  const [reviewOpen, setReviewOpen] = useState(false);
  const [summary, setSummary] = useState<PaymentSummary | null>(null);
  const [reviewError, setReviewError] = useState<string | null>(null);

  async function openReview() {
    setMessage(null);
    setSummary(null);
    setReviewError(null);
    setReviewOpen(true);
    try {
      const res = await previewPayment(purpose, reference, amountLocal, coupon);
      if ("error" in res) setReviewError(res.error);
      else setSummary(res);
    } catch {
      setReviewError("Couldn't load the order summary. Please try again.");
    }
  }

  async function pay() {
    setReviewError(null);
    setBusy(true);
    try {
      const started = await startPayment(purpose, reference, amountLocal, coupon);
      if ("error" in started) return setReviewError(started.error);
      if ("done" in started) {
        setReviewOpen(false);
        setMessage({ tone: "success", text: started.done });
        router.refresh();
        return;
      }
      if (!(await loadCheckoutScript()) || !window.Razorpay) return setReviewError("Couldn't load the payment window. Check your connection and try again.");
      // The summary has done its job - the secure card window takes over.
      setReviewOpen(false);

      await new Promise<void>((resolve) => {
        const checkout = new window.Razorpay!({
          key: started.keyId,
          order_id: started.orderId,
          amount: started.amountPaise,
          currency: started.currency,
          name: started.title,
          description: started.description,
          prefill: started.prefill,
          theme: { color: "#b8902f" },
          modal: {
            ondismiss: () => {
              setMessage({ tone: "error", text: "Payment cancelled — nothing was charged." });
              resolve();
            },
          },
          handler: async (r: CheckoutResponse) => {
            const res = await confirmPayment({ orderId: r.razorpay_order_id, paymentId: r.razorpay_payment_id, signature: r.razorpay_signature });
            setMessage("error" in res ? { tone: "error", text: res.error } : { tone: "success", text: res.success });
            router.refresh();
            resolve();
          },
        });
        checkout.on("payment.failed", (r) => setMessage({ tone: "error", text: r.error?.description ?? "The payment failed." }));
        checkout.open();
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      {message && (
        <div className={message.tone === "error" ? "auth-error mb-8" : "badge badge-success mb-8"} style={message.tone === "success" ? { display: "flex" } : undefined}>
          {message.text}
        </div>
      )}
      <button type="button" className={className} disabled={busy || disabled} onClick={openReview}>
        {label}
      </button>

      <Modal open={reviewOpen} onClose={() => !busy && setReviewOpen(false)} title="Review your order">
        {reviewError ? (
          <>
            <div className="auth-error">{reviewError}</div>
            <div className="pay-summary-actions">
              <button type="button" className="btn btn-secondary" onClick={() => setReviewOpen(false)}>
                Close
              </button>
            </div>
          </>
        ) : !summary ? (
          <div aria-busy="true" aria-label="Loading order summary">
            <div className="pay-skel" style={{ width: "40%", height: 12 }} />
            <div className="pay-skel" style={{ width: "70%", height: 22, marginTop: 10 }} />
            <div className="pay-skel" style={{ height: 96, marginTop: 16 }} />
            <div className="pay-skel" style={{ height: 56, marginTop: 14 }} />
          </div>
        ) : (
          <>
            <div className="pay-summary-head">
              <span className="pay-summary-kind">{summary.kind}</span>
              <span className="pay-summary-item">{summary.item}</span>
            </div>

            <div className="pay-summary-lines">
              {summary.lines.map((l) => (
                <div className="pay-summary-line" key={l.label}>
                  <span>{l.label}</span>
                  <b>{l.value}</b>
                </div>
              ))}
              <div className="pay-summary-line">
                <span>Paying as</span>
                <b>{summary.payer}</b>
              </div>
            </div>

            <div className="pay-summary-total">
              <span>{summary.free ? "Total" : "Total payable"}</span>
              <strong>{summary.free ? "Free" : summary.totalLocal}</strong>
            </div>
            {!summary.free && summary.chargedInDifferentCurrency && (
              <div className="pay-summary-note">Payments in your currency aren&apos;t available yet, so your card is charged in Indian Rupees ({summary.totalInr}). Your bank may add its own conversion fee.</div>
            )}

            {!summary.free && (
              <div className="pay-summary-secure">
                <Icon name="lock" size={14} />
                <span>You&apos;ll enter your card or UPI details in Razorpay&apos;s secure window on the next step. BrandGills never sees or stores them.</span>
              </div>
            )}
            {summary.test && !summary.free && (
              <div className="pay-summary-test">
                <b>Test mode: no real money moves.</b> Card 4386 2894 0766 0153 (Indian Visa), any future date, any CVV, or UPI: success@razorpay.
              </div>
            )}

            <div className="pay-summary-actions">
              <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => setReviewOpen(false)}>
                Cancel
              </button>
              <button type="button" className="btn btn-gold" disabled={busy} onClick={pay}>
                {busy ? "Opening secure payment…" : summary.free ? "Activate plan" : "Continue to payment"}
              </button>
            </div>
          </>
        )}
      </Modal>
    </>
  );
}
