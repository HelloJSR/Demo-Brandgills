import { AdminFormPage } from "@/components/admin/AdminFormPage";
import { SalesCommissionForm } from "@/components/admin/SalesCommissionForm";
import { getPlatformSettings } from "@/lib/platform-settings";
import { ADMIN_CURRENCY_CODE, toAdmin } from "@/lib/format";
import { savePlatformSettings } from "../../settings/actions";

export default async function SalesCommissionSettingsPage() {
  const settings = await getPlatformSettings();
  return (
    <AdminFormPage
      backHref="/admin/sales"
      backLabel="Sales Team & Referrals"
      title="Commission rules"
      description="How much the seller earns, how much each sponsor above them earns from the same sale, and the discount referred clients get."
      icon="sales"
    >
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
        redirectTo="/admin/sales/tree"
        cancelHref="/admin/sales"
      />
    </AdminFormPage>
  );
}
