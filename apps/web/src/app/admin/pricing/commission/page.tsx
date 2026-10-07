import { AdminFormPage, FormSection } from "@/components/admin/AdminFormPage";
import { ActionForm } from "@/components/admin/ActionForm";
import { getPlatformSettings } from "@/lib/platform-settings";
import { fmtAdmin } from "@/lib/format";
import { savePlatformSettings } from "../../settings/actions";

export default async function CommissionSettingsPage() {
  const settings = await getPlatformSettings();
  const creator = settings.commission.default_pct;
  const brand = settings.commission.brand_pct;
  // Worked example, so the effect of the two numbers is obvious (AED 1,000 deal).
  const deal = 1000;
  const creatorFee = Math.round(deal * creator) / 100;
  const brandFee = Math.round(deal * brand) / 100;
  return (
    <AdminFormPage
      backHref="/admin/pricing"
      backLabel="Credits & Commission"
      title="Platform fees"
      description="What BrandGills earns on every collaboration: one fee from the creator and one from the brand. They apply to every campaign type."
      icon="dirham"
    >
      <ActionForm action={savePlatformSettings.bind(null, "commission")} submitLabel="Save fees" redirectTo="/admin/pricing" cancelHref="/admin/pricing">
        <FormSection title="Creator fee" hint="Deducted from the creator's payout when the payment is released.">
          <div className="field" style={{ maxWidth: 260 }}>
            <label htmlFor="creator_pct">Creator fee (%)</label>
            <input id="creator_pct" name="creator_pct" type="number" min="0" max="100" step="0.1" defaultValue={creator} />
          </div>
        </FormSection>
        <FormSection title="Brand fee" hint="Charged to the brand on top of the agreed amount, when it secures the funds for a collaboration. Returned if the deal is cancelled before payout.">
          <div className="field" style={{ maxWidth: 260 }}>
            <label htmlFor="brand_pct">Brand fee (%)</label>
            <input id="brand_pct" name="brand_pct" type="number" min="0" max="100" step="0.1" defaultValue={brand} />
          </div>
        </FormSection>
        <FormSection title="Example" hint={`On a ${fmtAdmin(deal)} collaboration, at the rates currently saved.`}>
          <div className="pf-example">
            <div>
              <span>Brand pays</span>
              <b>{fmtAdmin(deal + brandFee)}</b>
              <small>
                {fmtAdmin(deal)} + {fmtAdmin(brandFee)} brand fee
              </small>
            </div>
            <div>
              <span>Creator receives</span>
              <b>{fmtAdmin(deal - creatorFee)}</b>
              <small>
                {fmtAdmin(deal)} − {fmtAdmin(creatorFee)} creator fee
              </small>
            </div>
            <div className="pf-earn">
              <span>BrandGills earns</span>
              <b>{fmtAdmin(creatorFee + brandFee)}</b>
              <small>
                {fmtAdmin(creatorFee)} + {fmtAdmin(brandFee)}
              </small>
            </div>
          </div>
        </FormSection>
      </ActionForm>
    </AdminFormPage>
  );
}
