import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { getBillingOverview } from "@/lib/billing";
import { countryName } from "@/lib/geo-regions";
import { currencyForCountry, fmtCurrencyLocalized } from "@/lib/currency";
import { PageHeader } from "@/components/ui/PageHeader";
import { nowMs } from "@/lib/format";
import { Icon } from "@/components/icons/Icon";
import { BillingHistory } from "./BillingHistory";
import type { Profile } from "@brandgills/shared";

// Billing (Creator + Brand): who is billed, the current plan and balances,
// totals, and the full billing history.

const fmtDay = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

export async function BillingPage({ profile, portal }: { profile: Profile; portal: "creator" | "brand" }) {
  const supabase = await createClient();
  const [overview, { data: auth }, brand] = await Promise.all([
    getBillingOverview(profile.id),
    supabase.auth.getUser(),
    portal === "brand" ? supabase.from("brand_profiles").select("website, headquarters").eq("profile_id", profile.id).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  const now = nowMs();
  const money = (inr: number) => fmtCurrencyLocalized(inr, profile.country);
  const currency = currencyForCountry(profile.country);
  const brandInfo = brand.data as { website?: string | null; headquarters?: string | null } | null;
  const billedTo = portal === "brand" ? profile.business_name || profile.full_name || "Your business" : profile.full_name || profile.username || "You";
  const plan = overview.plan;
  const daysLeft = plan?.expiresAt ? Math.max(0, Math.ceil((new Date(plan.expiresAt).getTime() - now) / 86_400_000)) : null;
  const walletHref = `/${portal}/wallet`;

  const details: { label: string; value: string | null | undefined }[] = [
    { label: portal === "brand" ? "Business name" : "Full name", value: billedTo },
    { label: "Email", value: auth.user?.email },
    { label: "Phone", value: profile.mobile },
    { label: "Country", value: profile.country ? countryName(profile.country) : null },
    { label: "Billing currency", value: `${currency.code}${currency.symbol ? ` (${currency.symbol})` : ""}` },
    ...(portal === "brand" ? [{ label: "Headquarters", value: brandInfo?.headquarters }, { label: "Website", value: brandInfo?.website }] : []),
    { label: "Account ID", value: `BG-${profile.id.replace(/-/g, "").slice(0, 8).toUpperCase()}` },
  ];

  return (
    <div className="bl">
      <PageHeader title="Billing" sub="Your billing details, plan and the full history of payments, purchases and payouts." />

      <div className="bl-top">
        {/* Plan */}
        <section className="bl-plan">
          <div className="bl-plan-head">
            <span className="bl-eyebrow">
              <Icon name="loyalty" size={12} /> Current plan
            </span>
            {plan ? <span className="bl-badge">Active</span> : <span className="bl-badge muted">Free</span>}
          </div>
          <h2>{plan ? plan.name : profile.membership_plan || "Free plan"}</h2>
          <p>
            {plan?.expiresAt
              ? `Renews or expires on ${fmtDay(plan.expiresAt)} · ${daysLeft} day${daysLeft === 1 ? "" : "s"} left`
              : "Upgrade for more credits, priority placement and lower fees."}
          </p>
          {plan?.expiresAt && plan.startedAt && (
            <div className="bl-plan-bar" aria-hidden>
              <i
                style={{
                  width: `${Math.min(100, Math.max(4, ((now - new Date(plan.startedAt).getTime()) / (new Date(plan.expiresAt).getTime() - new Date(plan.startedAt).getTime())) * 100))}%`,
                }}
              />
            </div>
          )}
          <div className="bl-balances">
            <div>
              <small>Wallet balance</small>
              <b>{money(Number(profile.wallet_balance ?? 0))}</b>
            </div>
            <div>
              <small>Credits</small>
              <b>{profile.credits ?? 0}</b>
            </div>
          </div>
          <div className="bl-plan-actions">
            <Link href={walletHref} className="btn btn-gold btn-sm">
              <Icon name="loyalty" size={13} /> {plan ? "Manage plan" : "Upgrade plan"}
            </Link>
            <Link href={walletHref} className="btn btn-secondary btn-sm">
              <Icon name="coin" size={13} /> Buy credits
            </Link>
          </div>
        </section>

        {/* Billing details */}
        <section className="bl-details card">
          <div className="bl-details-head">
            <h3>
              <Icon name="building" size={15} /> Billing details
            </h3>
            <Link href={`/${portal}/profile/edit`} className="bl-link">
              Edit profile <Icon name="chevronRight" size={11} />
            </Link>
          </div>
          <dl>
            {details.map((d) => (
              <div key={d.label}>
                <dt>{d.label}</dt>
                <dd className={d.value ? "" : "is-empty"}>{d.value || "Not added"}</dd>
              </div>
            ))}
          </dl>
          <p className="bl-note">
            <Icon name="info" size={12} /> Invoices are issued in this name. To add a tax ID (GST / VAT / TRN) to your invoices, contact{" "}
            <Link href={`/${portal}/support?category=payment&subject=${encodeURIComponent("Add tax ID to invoices")}`}>Support</Link>.
          </p>
        </section>
      </div>

      {/* Totals */}
      <div className="bl-stats">
        <div>
          <span className="bl-stat-ic">
            <Icon name="loyalty" size={16} />
          </span>
          <small>Paid to BrandGills</small>
          <b>{money(overview.totals.paidInr)}</b>
          <em>Plans & credit packs</em>
        </div>
        {portal === "creator" ? (
          <div>
            <span className="bl-stat-ic">
              <Icon name="trendUp" size={16} />
            </span>
            <small>Payouts received</small>
            <b>{money(overview.totals.receivedInr)}</b>
            <em>After platform fees</em>
          </div>
        ) : (
          <div>
            <span className="bl-stat-ic">
              <Icon name="lock" size={16} />
            </span>
            <small>Funds secured</small>
            <b>{money(overview.rows.filter((r) => r.kind === "escrow").reduce((n, r) => n + Math.abs(r.amountInr), 0))}</b>
            <em>Locked for campaigns</em>
          </div>
        )}
        <div>
          <span className="bl-stat-ic">
            <Icon name="dirham" size={16} />
          </span>
          <small>Platform fees</small>
          <b>{money(overview.totals.feesInr)}</b>
          <em>{portal === "creator" ? "Deducted at payout" : "On your collaborations"}</em>
        </div>
        <div>
          <span className="bl-stat-ic">
            <Icon name="list" size={16} />
          </span>
          <small>Invoices</small>
          <b>{overview.totals.invoices}</b>
          <em>{portal === "creator" ? (
            <Link href="/creator/wallet/invoices">Payout invoices →</Link>
          ) : (
            "Issued by BrandGills"
          )}</em>
        </div>
      </div>

      <BillingHistory rows={overview.rows} country={profile.country} portal={portal} />
    </div>
  );
}
