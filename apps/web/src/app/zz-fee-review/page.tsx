"use client";

import { EscrowActionButton } from "@/components/collaboration/EscrowActionButton";

// Local-only demo of the Secure Funds review (never pushed).
export default function Page() {
  return (
    <div style={{ padding: 40, maxWidth: 520 }}>
      <EscrowActionButton
        action={async () => ({ error: "Demo only: nothing was secured." })}
        review={async () => ({
          title: "Summer Glow Launch",
          lines: [
            { label: "Collaboration amount", value: "₹10,000" },
            { label: "Platform fee (1%)", value: "₹100" },
          ],
          total: "₹10,100",
          wallet: "₹4,000",
          topUp: "₹6,100",
        })}
        label="Secure Payment & Open Chat"
        pendingLabel="Securing payment…"
        className="btn btn-gold btn-sm"
      />
    </div>
  );
}
