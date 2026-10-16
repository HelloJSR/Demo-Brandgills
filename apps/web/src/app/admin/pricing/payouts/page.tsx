import { AdminFormPage, FormSection } from "@/components/admin/AdminFormPage";
import { ActionForm } from "@/components/admin/ActionForm";
import { getPlatformSettings } from "@/lib/platform-settings";
import { toAdmin, ADMIN_CURRENCY_CODE } from "@/lib/format";
import { savePlatformSettings } from "../../settings/actions";

export default async function PayoutRulesPage() {
  const settings = await getPlatformSettings();
  return (
    <AdminFormPage
      backHref="/admin/pricing"
      backLabel="Credits & Commission"
      title="Payout rules"
      description="Funds are always secured until the brand approves deliverables (or an admin releases it from a collaboration)."
      icon="wallet"
    >
      <ActionForm action={savePlatformSettings.bind(null, "payouts")} submitLabel="Save payout rules" redirectTo="/admin/pricing" cancelHref="/admin/pricing">
        <FormSection title="Withdrawals" hint="Creators can't request a withdrawal below this amount. 0 = no minimum.">
          <div className="field" style={{ maxWidth: 260 }}>
            <label htmlFor="min_withdrawal">Minimum withdrawal ({ADMIN_CURRENCY_CODE})</label>
            <input id="min_withdrawal" name="min_withdrawal" type="number" min="0" step="0.01" defaultValue={toAdmin(settings.payouts.min_withdrawal_inr)} />
          </div>
        </FormSection>
        <FormSection title="Platform fee on withdrawals" hint="Taken from the amount a creator withdraws when you approve the request. The creator sees the fee and what they will receive before they request. 0 = no fee.">
          <div className="field" style={{ maxWidth: 260 }}>
            <label htmlFor="withdrawal_fee_pct">Fee (% of the amount)</label>
            <input id="withdrawal_fee_pct" name="withdrawal_fee_pct" type="number" min="0" max="50" step="0.01" defaultValue={settings.payouts.withdrawal_fee_pct} />
          </div>
          <div className="field" style={{ maxWidth: 260 }}>
            <label htmlFor="withdrawal_fee_flat">Flat fee per withdrawal ({ADMIN_CURRENCY_CODE})</label>
            <input id="withdrawal_fee_flat" name="withdrawal_fee_flat" type="number" min="0" step="0.01" defaultValue={toAdmin(settings.payouts.withdrawal_fee_flat_inr)} />
          </div>
        </FormSection>
        <FormSection title="Sales team payouts" hint="Sales members ask to be paid their approved commissions from the Sales portal. They can't request less than the minimum; the fee is taken from what you pay out and shown to them before they send the request. 0 = none.">
          <div className="adm-fields-3">
            <div className="field">
              <label htmlFor="sales_min_payout">Minimum payout ({ADMIN_CURRENCY_CODE})</label>
              <input id="sales_min_payout" name="sales_min_payout" type="number" min="0" step="0.01" defaultValue={toAdmin(settings.payouts.sales_min_payout_inr ?? 0)} />
            </div>
            <div className="field">
              <label htmlFor="sales_fee_pct">Fee (% of the amount)</label>
              <input id="sales_fee_pct" name="sales_fee_pct" type="number" min="0" max="50" step="0.01" defaultValue={settings.payouts.sales_fee_pct ?? 0} />
            </div>
            <div className="field">
              <label htmlFor="sales_fee_flat">Flat fee per payout ({ADMIN_CURRENCY_CODE})</label>
              <input id="sales_fee_flat" name="sales_fee_flat" type="number" min="0" step="0.01" defaultValue={toAdmin(settings.payouts.sales_fee_flat_inr ?? 0)} />
            </div>
          </div>
        </FormSection>
      </ActionForm>
      <div className="mt-16">
        <ActionForm action={savePlatformSettings.bind(null, "credits")} submitLabel="Save credit validity" redirectTo="/admin/pricing" cancelHref="/admin/pricing">
          <FormSection title="Credit validity" hint="Purchased and membership credits expire this many days after they're added; unspent ones are written off automatically. 0 = credits never expire. Applies to credits added after saving.">
            <div className="field" style={{ maxWidth: 260 }}>
              <label htmlFor="validity_days">Valid for (days)</label>
              <input id="validity_days" name="validity_days" type="number" min="0" max="3650" step="1" defaultValue={settings.credits.validity_days ?? 0} />
            </div>
          </FormSection>
        </ActionForm>
      </div>
    </AdminFormPage>
  );
}
