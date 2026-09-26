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
      description="Escrow is always held until the brand approves deliverables (or an admin releases it from a collaboration)."
      icon="wallet"
    >
      <ActionForm action={savePlatformSettings.bind(null, "payouts")} submitLabel="Save payout rules" redirectTo="/admin/pricing" cancelHref="/admin/pricing">
        <FormSection title="Withdrawals" hint="Creators can't request a withdrawal below this amount. 0 = no minimum.">
          <div className="field" style={{ maxWidth: 260 }}>
            <label htmlFor="min_withdrawal">Minimum withdrawal ({ADMIN_CURRENCY_CODE})</label>
            <input id="min_withdrawal" name="min_withdrawal" type="number" min="0" step="0.01" defaultValue={toAdmin(settings.payouts.min_withdrawal_inr)} />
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
