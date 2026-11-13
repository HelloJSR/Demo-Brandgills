import Link from "next/link";
import { Icon } from "@/components/icons/Icon";
import { SalesCommissionForm } from "@/components/admin/SalesCommissionForm";
import { getPlatformSettings } from "@/lib/platform-settings";
import { createClient } from "@/lib/supabase/server";
import { ADMIN_CURRENCY_CODE, toAdmin } from "@/lib/format";
import { savePlatformSettings } from "../../settings/actions";

export default async function SalesCommissionSettingsPage() {
  const supabase = await createClient();
  const [settings, { data: members }] = await Promise.all([
    getPlatformSettings(),
    supabase.from("profiles").select("sales_commission_pct, metadata").eq("account_type", "sales").limit(5000),
  ]);
  const list = members ?? [];
  const ownRateCount = list.filter((m) => m.sales_commission_pct !== null && m.sales_commission_pct !== undefined).length;
  const ownDiscountCount = list.filter((m) => {
    const d = (m.metadata as { referral_discount?: { type?: string } } | null)?.referral_discount;
    return d?.type === "percent" || d?.type === "fixed";
  }).length;

  return (
    <div className="crx">
      <Link href="/admin/sales" className="adm-form-back">
        <Icon name="chevronLeft" size={14} /> Sales Team &amp; Referrals
      </Link>
      <header className="adm-form-head">
        <span className="adm-form-icon">
          <Icon name="sales" size={20} />
        </span>
        <div>
          <h2>Commission rules</h2>
          <p>How much the seller earns, what each sponsor above them gets from the same sale, the discount referred clients get and how long a member stays active.</p>
        </div>
      </header>
      <SalesCommissionForm
        action={savePlatformSettings.bind(null, "sales")}
        directPct={settings.sales.default_commission_pct}
        overridePcts={settings.sales.override_pcts}
        referralDiscountPct={settings.sales.referral_discount_pct}
        more={{
          discountType: settings.sales.referral_discount_type,
          discountFixed: toAdmin(settings.sales.referral_discount_fixed_inr),
          cookieDays: settings.sales.referral_cookie_days,
          recurringPct: settings.sales.recurring_commission_pct,
          inactiveDays: settings.sales.inactive_after_days,
          inactiveMinSale: toAdmin(settings.sales.inactive_min_sale_inr),
        }}
        currency={ADMIN_CURRENCY_CODE}
        ownRateCount={ownRateCount}
        ownDiscountCount={ownDiscountCount}
        membersHref="/admin/sales"
        cancelHref="/admin/sales"
      />
    </div>
  );
}
