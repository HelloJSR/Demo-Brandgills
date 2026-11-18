import { requireRole } from "@/lib/auth/require-role";
import { createAdminClient } from "@/lib/supabase/admin";
import { getSalesContext } from "@/lib/sales-portal";
import { getSalesLocation } from "@/lib/admin/location";
import { getPlatformSettings } from "@/lib/platform-settings";
import { PageHeader } from "@/components/ui/PageHeader";
import { ReferralLinkCard } from "@/components/sales/ReferralLinkCard";
import { fmtCurrencyLocalized } from "@/lib/currency";
import { plansForCountry } from "@/lib/country-pricing";

const STEPS = [
  { title: "Share", text: "Send your link or QR to creators and brands." },
  { title: "They sign up", text: "Accounts made through it are tied to you automatically." },
  { title: "They buy", text: "Memberships they buy become your sales — on-site services you report." },
  { title: "BrandGills approves", text: "Your commission is verified, approved and paid out." },
] as const;

export default async function SalesReferralPage() {
  const me = await requireRole("sales");
  const [ctx, settings, { data: planRows }, loc] = await Promise.all([
    getSalesContext(me),
    getPlatformSettings(),
    createAdminClient().from("membership_plans").select("id, name, audience, price_inr, duration_days").eq("active", true).order("sort_order"),
    getSalesLocation(),
  ]);
  // Plans and prices of the country picked at the top (else the member's own).
  const cc = loc?.country || me.country;
  const plans = await plansForCountry(planRows ?? [], cc);
  const myPct = Number(me.sales_commission_pct ?? settings.sales.default_commission_pct);
  const overrides = settings.sales.override_pcts;

  return (
    <div>
      <PageHeader title="Referral Link & QR" sub="Your personal code and link. Anyone who signs up with it is credited to you for every membership they buy." />

      <div className="adm-panel mb-16">
        <ReferralLinkCard code={ctx.code} link={ctx.link} />
      </div>

      <div className="sp-steps mb-16">
        {STEPS.map((s, i) => (
          <div className="sp-step" key={s.title}>
            <span className="sp-step-no">{i + 1}</span>
            <div>
              <b>{s.title}</b>
              <p>{s.text}</p>
            </div>
          </div>
        ))}
      </div>

      <div className="adm-grid adm-grid-2-1">
        <div className="adm-panel">
          <div className="adm-panel-head">
            <div>
              <h3>What you can sell</h3>
              <p>Active membership plans and what you earn on each</p>
            </div>
          </div>
          {(plans ?? []).length === 0 ? (
            <div className="adm-empty">No active membership plans yet.</div>
          ) : (
            <table className="dtable">
              <thead>
                <tr>
                  <th>Plan</th>
                  <th>For</th>
                  <th>Price</th>
                  <th>You earn ({myPct}%)</th>
                </tr>
              </thead>
              <tbody>
                {(plans ?? []).map((p) => (
                  <tr key={p.id}>
                    <td>
                      <b>{p.name}</b>
                      <div className="text-xs text-muted">{p.duration_days} days</div>
                    </td>
                    <td style={{ textTransform: "capitalize" }}>{p.audience === "all" ? "Everyone" : p.audience === "agency" ? "Agencies" : `${p.audience}s`}</td>
                    <td>{fmtCurrencyLocalized(Number(p.price_inr), cc)}</td>
                    <td className="admin-amount-in">{fmtCurrencyLocalized((Number(p.price_inr) * myPct) / 100, cc)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <p className="text-xs text-muted mt-12">On-site services sold on brandgills.com are reported from “Report On-site Sale” and earn the same {myPct}%.</p>
        </div>
        <div className="adm-panel">
          <div className="adm-panel-head">
            <div>
              <h3>Your commission rules</h3>
              <p>Set by BrandGills</p>
            </div>
          </div>
          <ul className="sp-rules">
            <li>
              <span>Your own sales</span>
              <b>{myPct}%</b>
            </li>
            {overrides.map((pct, i) => (
              <li key={i}>
                <span>Team Sales — level {i + 1}</span>
                <b>{pct}%</b>
              </li>
            ))}
          </ul>
          <p className="text-xs text-muted mt-12">
            Level 1 = sales by members placed directly under you, level 2 = the members under them, and so on. Commissions start as pending and are paid once BrandGills approves them.
          </p>
        </div>
      </div>
    </div>
  );
}
