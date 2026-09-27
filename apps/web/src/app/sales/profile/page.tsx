import { requireRole } from "@/lib/auth/require-role";
import { createAdminClient } from "@/lib/supabase/admin";
import { getPlatformSettings } from "@/lib/platform-settings";
import { PageHeader } from "@/components/ui/PageHeader";
import { SectionCard, StatusBadge } from "@/components/admin/AdminUi";
import { SalesPayoutForm } from "@/components/sales/SalesPayoutForm";
import { ChangePasswordCard } from "@/components/account/ChangePasswordCard";
import { fmtDate } from "@/lib/format";
import { maskIban } from "@/lib/iban";

export default async function SalesProfilePage() {
  const me = await requireRole("sales");
  const service = createAdminClient();
  const [settings, { data: sponsor }, { data: auth }] = await Promise.all([
    getPlatformSettings(),
    me.referred_by ? service.from("profiles").select("full_name, business_name, referral_code, account_type").eq("id", me.referred_by).maybeSingle() : Promise.resolve({ data: null }),
    service.auth.admin.getUserById(me.id),
  ]);
  const pct = me.sales_commission_pct ?? settings.sales.default_commission_pct;
  const payoutSummary =
    me.payout_method === "upi"
      ? `UPI · ${me.payout_upi_id}`
      : me.payout_method === "bank"
        ? `Bank ····${(me.payout_bank_account ?? "").slice(-4)} · ${me.payout_bank_ifsc}`
        : me.payout_method === "iban"
          ? `IBAN ${maskIban(me.payout_iban)}`
          : null;

  return (
    <div>
      <PageHeader title="Profile & Payouts" sub="Your sales account, commission rate and where approved commissions are paid." />
      <div className="adm-grid adm-grid-2-1">
        <div>
          <SectionCard title="Account">
            <ul className="sp-rules">
              <li>
                <span>Name</span>
                <b>{me.full_name || "—"}</b>
              </li>
              <li>
                <span>E-mail</span>
                <b>{auth.user?.email ?? "—"}</b>
              </li>
              <li>
                <span>Referral code</span>
                <b>{me.referral_code ?? "Pending"}</b>
              </li>
              <li>
                <span>Your commission</span>
                <b>
                  {pct}%{me.sales_commission_pct == null ? " (default)" : ""}
                </b>
              </li>
              <li>
                <span>Sponsor</span>
                <b>{sponsor && sponsor.account_type === "sales" ? `${sponsor.full_name || sponsor.business_name} (${sponsor.referral_code ?? "—"})` : "None — top of the tree"}</b>
              </li>
              <li>
                <span>Status</span>
                <StatusBadge tone={me.status === "active" ? "success" : "neutral"}>{me.status}</StatusBadge>
              </li>
              <li>
                <span>Member since</span>
                <b>{fmtDate(me.created_at)}</b>
              </li>
            </ul>
            <p className="text-xs text-muted mt-12">Your name, commission rate and sponsor are managed by the BrandGills admin.</p>
          </SectionCard>
          <ChangePasswordCard />
        </div>
        <SectionCard title="Payout details">
          <p className="text-xs text-muted mb-12">{payoutSummary ? `Currently: ${payoutSummary}` : "Add where you'd like approved commissions paid."}</p>
          <SalesPayoutForm profile={me} />
        </SectionCard>
      </div>
    </div>
  );
}
