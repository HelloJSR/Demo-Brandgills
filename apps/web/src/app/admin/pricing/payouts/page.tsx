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
    </AdminFormPage>
  );
}
