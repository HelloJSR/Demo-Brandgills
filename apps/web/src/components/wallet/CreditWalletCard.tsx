import Link from "next/link";
import { Icon } from "@/components/icons/Icon";
import { fmtDate } from "@/lib/format";
import type { CreditBuckets } from "@/lib/credit-buckets";

// "Your Credit Wallet": the two credit balances side by side (dashboard and My
// Credits), so it's clear which credits come with the plan and expire at its
// renewal, and which were bought and stay. Plan credits are spent first.

export function CreditWalletCard({
  buckets,
  creditsHref,
  plansHref,
  hasPlan,
  compact = false,
}: {
  buckets: CreditBuckets;
  /** My Credits (buy more). */
  creditsHref: string;
  /** Plans page, for someone without a plan. */
  plansHref: string;
  hasPlan: boolean;
  compact?: boolean;
}) {
  const n = (v: number) => v.toLocaleString("en-US");
  const membershipSub =
    buckets.membership > 0 && buckets.membershipExpiresAt
      ? `Expire at billing renewal · ${fmtDate(buckets.membershipExpiresAt)}`
      : hasPlan
        ? "Expire at billing renewal"
        : "Come with a membership plan";
  const topUpSub = buckets.topUpNextExpiry ? `${n(buckets.topUpNextExpiry.amount)} expire on ${fmtDate(buckets.topUpNextExpiry.at)}` : "No expiry";

  return (
    <div className={`cw${compact ? " cw-compact" : ""}`}>
      <div className="cw-head">
        <b>Your Credit Wallet</b>
        <span>
          {n(buckets.total)} credit{buckets.total === 1 ? "" : "s"} in total
        </span>
      </div>
      <div className="cw-grid">
        <div className="cw-box cw-plan">
          <span className="cw-label">
            <Icon name="loyalty" size={13} /> Membership credits
          </span>
          <strong>{n(buckets.membership)}</strong>
          <small>{membershipSub}</small>
        </div>
        <div className="cw-box cw-topup">
          <span className="cw-label">
            <Icon name="wallet" size={13} /> Top-up credits
          </span>
          <strong>{n(buckets.topUp)}</strong>
          <small>{topUpSub}</small>
        </div>
      </div>
      <div className="cw-foot">
        <span>Membership credits are used first, then top-up credits.</span>
        <span className="cw-links">
          {!hasPlan && (
            <Link href={plansHref}>
              Get a plan <Icon name="arrowRight" size={12} />
            </Link>
          )}
          <Link href={creditsHref}>
            Buy credits <Icon name="arrowRight" size={12} />
          </Link>
        </span>
      </div>
    </div>
  );
}
