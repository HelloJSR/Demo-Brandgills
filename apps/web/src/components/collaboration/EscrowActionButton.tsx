"use client";

import { useActionState, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import type { ActionState } from "@/lib/actions/collaboration";
import { startPayment } from "@/lib/actions/payments";

export function EscrowActionButton({
  action,
  label,
  pendingLabel,
  className,
}: {
  action: (prev: ActionState, formData: FormData) => Promise<ActionState>;
  label: string;
  pendingLabel: string;
  className?: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [state, formAction, pending] = useActionState<ActionState, FormData>(action, undefined);
  const [payError, setPayError] = useState<string | null>(null);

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

  const message = payError ?? state?.error;
  return (
    <form action={formAction}>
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
      <button type="submit" className={className ?? "btn btn-gold"} disabled={pending || (!!topUp && !payError)}>
        {pending ? pendingLabel : topUp && !payError ? "Opening payment…" : label}
      </button>
    </form>
  );
}
