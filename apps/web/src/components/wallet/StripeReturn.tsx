"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Icon } from "@/components/icons/Icon";
import { confirmPayment } from "@/lib/actions/payments";

// Stripe sends the payer back to the page they paid from with
// ?stripe_session=cs_… (paid) or ?stripe_cancelled=1. This confirms the
// payment with the server (which checks it with Stripe and credits it once),
// shows the result, and tidies the address bar.
export function StripeReturn() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const sessionId = params.get("stripe_session");
  const cancelled = params.get("stripe_cancelled") === "1";
  const [result, setResult] = useState<{ tone: "ok" | "err" | "wait"; text: string } | null>(null);

  useEffect(() => {
    if (!sessionId && !cancelled) return;
    let alive = true;
    // Drop the Stripe params so a refresh doesn't try again.
    const tidy = () => router.replace(pathname, { scroll: false });
    if (cancelled) {
      queueMicrotask(() => alive && setResult({ tone: "err", text: "Payment cancelled — nothing was charged." }));
      tidy();
      return () => {
        alive = false;
      };
    }
    queueMicrotask(() => alive && setResult({ tone: "wait", text: "Confirming your payment…" }));
    confirmPayment(sessionId!)
      .then((res) => {
        if (!alive) return;
        setResult("error" in res ? { tone: "err", text: res.error } : { tone: "ok", text: res.success });
        tidy();
        router.refresh();
      })
      .catch(() => alive && setResult({ tone: "err", text: "Couldn't confirm the payment. If money was taken, it will be added shortly — contact support if not." }));
    return () => {
      alive = false;
    };
  }, [sessionId, cancelled, pathname, router]);

  if (!result) return null;
  return (
    <div className={`stripe-return ${result.tone}`} role="status">
      <Icon name={result.tone === "ok" ? "checkCircle" : result.tone === "wait" ? "clock" : "info"} size={16} />
      <span>{result.text}</span>
      {result.tone !== "wait" && (
        <button type="button" className="icon-btn" aria-label="Dismiss" onClick={() => setResult(null)}>
          <Icon name="close" size={14} />
        </button>
      )}
    </div>
  );
}
