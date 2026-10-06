"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { confirmPayment, startPayment, type PaymentPurpose } from "@/lib/actions/payments";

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
 * The "Pay" button for wallet top-ups, credit packs and memberships. The price
 * is worked out on the server; the browser only opens Razorpay Checkout and
 * hands the result back for verification.
 */
export function PayWithRazorpay({
  purpose,
  reference = "",
  amountLocal,
  label,
  disabled,
  test,
  className = "btn btn-gold btn-sm",
}: {
  purpose: PaymentPurpose;
  /** Credit package id / membership plan id. */
  reference?: string;
  /** Wallet top-up amount in the user's own currency. */
  amountLocal?: number;
  label: string;
  disabled?: boolean;
  /** Razorpay is running with test keys — show the test card hint. */
  test?: boolean;
  className?: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "error" | "success"; text: string } | null>(null);

  async function pay() {
    setMessage(null);
    setBusy(true);
    try {
      const started = await startPayment(purpose, reference, amountLocal);
      if ("error" in started) return setMessage({ tone: "error", text: started.error });
      if ("done" in started) {
        setMessage({ tone: "success", text: started.done });
        router.refresh();
        return;
      }
      if (!(await loadCheckoutScript()) || !window.Razorpay) return setMessage({ tone: "error", text: "Couldn't load the payment window. Check your connection and try again." });

      await new Promise<void>((resolve) => {
        const checkout = new window.Razorpay!({
          key: started.keyId,
          order_id: started.orderId,
          amount: started.amountPaise,
          currency: "INR",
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
      <button type="button" className={className} disabled={busy || disabled} onClick={pay}>
        {busy ? "Opening payment…" : label}
      </button>
      {test && <div className="text-xs text-muted mt-8">Test mode — card 4386 2894 0766 0153 (Indian Visa), any future date, any CVV — or UPI: success@razorpay. No real money moves.</div>}
    </>
  );
}
