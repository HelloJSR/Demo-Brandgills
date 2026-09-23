import { AdminFormPage, FormSection } from "@/components/admin/AdminFormPage";
import { ActionForm } from "@/components/admin/ActionForm";
import { getPlatformSettings } from "@/lib/platform-settings";
import { CAMPAIGN_TYPES, CAMPAIGN_TYPE_META } from "@brandgills/shared";
import { savePlatformSettings } from "../../settings/actions";

export default async function CommissionSettingsPage() {
  const settings = await getPlatformSettings();
  return (
    <AdminFormPage
      backHref="/admin/pricing"
      backLabel="Credits & Commission"
      title="Platform commission"
      description="Deducted from the creator's payout when a collaboration's payment is released."
      icon="dirham"
    >
      <ActionForm action={savePlatformSettings.bind(null, "commission")} submitLabel="Save commission" redirectTo="/admin/pricing" cancelHref="/admin/pricing">
        <FormSection title="Default rate" hint="Used for every campaign type that doesn't have its own rate.">
          <div className="field" style={{ maxWidth: 260 }}>
            <label htmlFor="default_pct">Default commission (%)</label>
            <input id="default_pct" name="default_pct" type="number" min="0" max="100" step="0.1" defaultValue={settings.commission.default_pct} />
          </div>
        </FormSection>
        <FormSection title="Per campaign type" hint="Leave blank to use the default rate.">
          <div className="adm-fields-3">
            {CAMPAIGN_TYPES.map((t) => (
              <div className="field" key={t}>
                <label htmlFor={`type_${t}`}>{CAMPAIGN_TYPE_META[t].label}</label>
                <input
                  id={`type_${t}`}
                  name={`type_${t}`}
                  type="number"
                  min="0"
                  max="100"
                  step="0.1"
                  placeholder={`${settings.commission.default_pct} (default)`}
                  defaultValue={settings.commission.by_campaign_type[t] ?? ""}
                />
              </div>
            ))}
          </div>
        </FormSection>
      </ActionForm>
    </AdminFormPage>
  );
}
