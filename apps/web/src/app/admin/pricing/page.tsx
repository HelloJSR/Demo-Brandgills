import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { Icon } from "@/components/icons/Icon";
import { StatusBadge } from "@/components/admin/AdminUi";
import { EmptyState } from "@/components/ui/EmptyState";
import { getPlatformSettings } from "@/lib/platform-settings";
import { fmtAdmin } from "@/lib/format";
import { CAMPAIGN_TYPES, CAMPAIGN_TYPE_META } from "@brandgills/shared";
import { TAG_OPTIONS, type PackageRow } from "./fields";

// Monetisation controls (§4.10, §4.11, §4.18): credit packages, commission
// per campaign type and payout rules. Read-only overview — every edit opens
// its own form page.
export default async function AdminPricingPage() {
  const supabase = await createClient();
  const [settings, { data: packages }] = await Promise.all([
    getPlatformSettings(),
    supabase.from("credit_packages").select("id, label, credits, price_inr, tag, active, sort_order").order("sort_order"),
  ]);
  const rows = (packages ?? []) as PackageRow[];
  const overrides = CAMPAIGN_TYPES.filter((t) => settings.commission.by_campaign_type[t] != null);
  const tagLabel = (tag: string | null) => TAG_OPTIONS.find((t) => t.value === (tag ?? ""))?.label;

  return (
    <div>
      <div className="adm-list-head">
        <div>
          <h3>Credit packages</h3>
          <p>Shown on every user&apos;s Wallet → Buy Credits. {rows.filter((r) => r.active).length} of {rows.length} active.</p>
        </div>
        <Link href="/admin/pricing/packages/new" className="btn btn-gold">
          <Icon name="plus" size={15} /> New package
        </Link>
      </div>

      {rows.length === 0 ? (
        <div className="card">
          <EmptyState icon="target" title="No credit packages yet" desc="Create one so users can buy credits." compact />
        </div>
      ) : (
        <div className="adm-summary-grid">
          {rows.map((p) => (
            <div className="adm-summary" key={p.id}>
              <div className="adm-summary-top">
                <span className="adm-summary-icon">
                  <Icon name="target" size={16} />
                </span>
                <div className="adm-summary-title">
                  <h4>{p.label}</h4>
                  <p>{p.tag ? tagLabel(p.tag) : "No tag"} · order {p.sort_order}</p>
                </div>
                <StatusBadge tone={p.active ? "success" : "neutral"}>{p.active ? "Active" : "Hidden"}</StatusBadge>
              </div>
              <div className="adm-price">
                {fmtAdmin(Number(p.price_inr))} <small>for {p.credits} credits</small>
              </div>
              <div className="adm-summary-foot">
                <span className="text-xs text-muted">{fmtAdmin(Number(p.price_inr) / p.credits)} per credit</span>
                <Link href={`/admin/pricing/packages/${p.id}`} className="btn btn-secondary btn-sm">
                  <Icon name="edit" size={13} /> Edit
                </Link>
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="adm-list-head adm-section-gap">
        <div>
          <h3>Commission &amp; payouts</h3>
          <p>How BrandGills earns on collaborations and when creators can withdraw.</p>
        </div>
      </div>
      <div className="adm-summary-grid">
        <div className="adm-summary">
          <div className="adm-summary-top">
            <span className="adm-summary-icon">
              <Icon name="dirham" size={16} />
            </span>
            <div className="adm-summary-title">
              <h4>Platform commission</h4>
              <p>Deducted from creator payouts</p>
            </div>
          </div>
          <div className="adm-price">
            {settings.commission.default_pct}% <small>default</small>
          </div>
          <div className="adm-summary-rows">
            {overrides.length === 0 ? (
              <div>
                <span>Per campaign type</span>
                <b>All use default</b>
              </div>
            ) : (
              overrides.map((t) => (
                <div key={t}>
                  <span>{CAMPAIGN_TYPE_META[t].label}</span>
                  <b>{settings.commission.by_campaign_type[t]}%</b>
                </div>
              ))
            )}
          </div>
          <div className="adm-summary-foot">
            <span />
            <Link href="/admin/pricing/commission" className="btn btn-secondary btn-sm">
              <Icon name="edit" size={13} /> Edit
            </Link>
          </div>
        </div>

        <div className="adm-summary">
          <div className="adm-summary-top">
            <span className="adm-summary-icon">
              <Icon name="wallet" size={16} />
            </span>
            <div className="adm-summary-title">
              <h4>Payout rules</h4>
              <p>Creator withdrawals</p>
            </div>
          </div>
          <div className="adm-price">
            {settings.payouts.min_withdrawal_inr > 0 ? fmtAdmin(settings.payouts.min_withdrawal_inr) : "No minimum"} <small>minimum withdrawal</small>
          </div>
          <div className="adm-summary-rows">
            <div>
              <span>Secured-funds release</span>
              <b>On brand approval</b>
            </div>
            <div>
              <span>Credit validity</span>
              <b>{settings.credits.validity_days > 0 ? `${settings.credits.validity_days} days` : "Never expire"}</b>
            </div>
          </div>
          <div className="adm-summary-foot">
            <span />
            <Link href="/admin/pricing/payouts" className="btn btn-secondary btn-sm">
              <Icon name="edit" size={13} /> Edit
            </Link>
          </div>
        </div>

        <div className="adm-summary">
          <div className="adm-summary-top">
            <span className="adm-summary-icon">
              <Icon name="lock" size={16} />
            </span>
            <div className="adm-summary-title">
              <h4>What credits unlock</h4>
              <p>Access Control Center</p>
            </div>
          </div>
          <p className="text-sm text-muted" style={{ margin: 0 }}>
            Creator unlocks, brand reveals, application fees and chat contact sharing — what&apos;s locked and what each unlock costs.
          </p>
          <div className="adm-summary-foot">
            <span />
            <Link href="/admin/access" className="btn btn-secondary btn-sm">
              Open <Icon name="chevronRight" size={13} />
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
