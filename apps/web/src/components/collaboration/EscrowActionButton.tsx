"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Modal } from "@/components/ui/Modal";
import type { ActionState, SecureFundsReview } from "@/lib/actions/collaboration";
import { startPayment } from "@/lib/actions/payments";

export function EscrowActionButton({
  action,
  label,
  pendingLabel,
  className,
  review,
}: {
  action: (prev: ActionState, formData: FormData) => Promise<ActionState>;
  label: string;
  pendingLabel: string;
  className?: string;
  /** When given, the brand first sees the amount, the platform fee and the total before the funds are secured. */
  review?: () => Promise<SecureFundsReview | { error: string }>;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const formRef = useRef<HTMLFormElement>(null);
  const [state, formAction, pending] = useActionState<ActionState, FormData>(action, undefined);
  const [payError, setPayError] = useState<string | null>(null);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [summary, setSummary] = useState<SecureFundsReview | null>(null);
  const [reviewError, setReviewError] = useState<string | null>(null);

  // Too little in the wallet: go straight to payment for the gap, then come back to this page.
  const topUp = state?.topUpLocal;
  useEffect(() => {
    if (!topUp) return;
    let alive = true;
    startPayment("wallet_topup", "", topUp, undefined, pathname)
      .then((res) => {
        if (!alive) return;
        if ("url" in res) window.location.assign(res.url);
        else if ("done" in res) router.refresh();
        else setPayError(res.error);
      })
      .catch(() => alive && setPayError("Couldn't open the payment page. Top up from your wallet instead."));
    return () => {
      alive = false;
    };
  }, [topUp, state, router, pathname]);

  function openReview() {
    if (!review) return;
    setSummary(null);
    setReviewError(null);
    setReviewOpen(true);
    review()
      .then((res) => ("error" in res ? setReviewError(res.error) : setSummary(res)))
      .catch(() => setReviewError("Couldn't load the summary. Try again."));
  }

  function confirm() {
    setReviewOpen(false);
    formRef.current?.requestSubmit();
  }

  const message = payError ?? state?.error;
  const busy = pending || (!!topUp && !payError);
  return (
    <form action={formAction} ref={formRef}>
      {message && (
        <div className={topUp && !payError ? "alert-banner info" : "auth-error"} style={{ marginBottom: 10 }}>
          {message}
          {payError && (
            <>
              {" "}
              <Link href={pathname.startsWith("/creator") ? "/creator/wallet" : "/brand/wallet"}>Open wallet</Link>
            </>
          )}
        </div>
      )}
      <button type={review ? "button" : "submit"} className={className ?? "btn btn-gold"} disabled={busy} onClick={review ? openReview : undefined}>
        {pending ? pendingLabel : topUp && !payError ? "Opening payment…" : label}
      </button>

      {review && (
        <Modal open={reviewOpen} onClose={() => setReviewOpen(false)} title="Review & secure payment">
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
            <div aria-busy="true" aria-label="Loading summary">
              <div className="pay-skel" style={{ width: "40%", height: 12 }} />
              <div className="pay-skel" style={{ width: "70%", height: 22, marginTop: 10 }} />
              <div className="pay-skel" style={{ height: 96, marginTop: 16 }} />
            </div>
          ) : (
            <>
              <div className="pay-summary-head">
                <span className="pay-summary-kind">Collaboration payment</span>
                <span className="pay-summary-item">{summary.title}</span>
              </div>
              <div className="pay-summary-lines">
                {summary.lines.map((l) => (
                  <div className="pay-summary-line" key={l.label}>
                    <span>{l.label}</span>
                    <b className={l.muted ? "text-muted" : undefined}>{l.value}</b>
                  </div>
                ))}
                <div className="pay-summary-line">
                  <span>Wallet balance</span>
                  <b>{summary.wallet}</b>
                </div>
              </div>
              <div className="pay-summary-total">
                <span>Total from your wallet</span>
                <strong>{summary.total}</strong>
              </div>
              <div className="pay-summary-note">
                {summary.topUp
                  ? `Your wallet is short, so you'll add ${summary.topUp} on the secure payment page first. The money is held safely and released to the creator only after you approve the work.`
                  : "The money is held safely and released to the creator only after you approve the work."}
              </div>
              <div className="pay-summary-actions">
                <button type="button" className="btn btn-secondary" onClick={() => setReviewOpen(false)}>
                  Cancel
                </button>
                <button type="button" className="btn btn-gold" onClick={confirm}>
                  {summary.topUp ? "Add money & secure" : "Confirm & secure"}
                </button>
              </div>
            </>
          )}
        </Modal>
      )}
    </form>
  );
}
