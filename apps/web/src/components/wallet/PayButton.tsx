"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/icons/Icon";
import { Modal } from "@/components/ui/Modal";
import { previewPayment, startPayment, type PaymentPurpose, type PaymentSummary } from "@/lib/actions/payments";

/**
 * The "Pay" button for wallet top-ups, credit packs and memberships. Clicking
 * it first opens an order summary (what is being bought and the total); only
 * "Continue to payment" goes on to Stripe's secure payment page. The price is
 * worked out on the server; Stripe sends the payer back to this page, where
 * StripeReturn confirms the payment.
 */
export function PayButton({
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
  const [message, setMessage] = useState<string | null>(null);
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
      const started = await startPayment(purpose, reference, amountLocal, coupon, window.location.pathname);
      if ("error" in started) {
        setBusy(false);
        return setReviewError(started.error);
      }
      if ("done" in started) {
        setBusy(false);
        setReviewOpen(false);
        setMessage(started.done);
        router.refresh();
        return;
      }
      // Stripe's page takes over; it sends the payer back here when they finish.
      window.location.assign(started.url);
    } catch {
      setBusy(false);
      setReviewError("Couldn't open the payment page. Please try again.");
    }
  }

  return (
    <>
      {message && (
        <div className="badge badge-success mb-8" style={{ display: "flex" }}>
          {message}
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
              <div className="pay-summary-note">
                Payments in your currency aren&apos;t available yet, so your card is charged in {summary.chargeCurrency} ({summary.totalLocal}). Your bank may add its own conversion fee.
              </div>
            )}

            {!summary.free && (
              <div className="pay-summary-secure">
                <Icon name="lock" size={14} />
                <span>You&apos;ll enter your card details on Stripe&apos;s secure payment page on the next step. BrandGills never sees or stores them.</span>
              </div>
            )}
            {summary.test && !summary.free && (
              <div className="pay-summary-test">
                <b>Test mode: no real money moves.</b> Card 4242 4242 4242 4242, any future date, any CVC.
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
