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
      description="What BrandGills earns: one fee from the brand, secured with the campaign, and one from the creator, taken when they withdraw. They apply to every campaign type."
      icon="dirham"
    >
      <ActionForm action={savePlatformSettings.bind(null, "commission")} submitLabel="Save fees" redirectTo="/admin/pricing" cancelHref="/admin/pricing">
        <FormSection title="Creator fee" hint="Taken from every withdrawal a creator makes from their wallet (their Brand Deals earnings) and paid to BrandGills. Payouts reach the creator's wallet in full.">
          <div className="field" style={{ maxWidth: 260 }}>
            <label htmlFor="creator_pct">Creator fee (%)</label>
            <input id="creator_pct" name="creator_pct" type="number" min="0" max="100" step="0.1" defaultValue={creator} />
          </div>
        </FormSection>
        <FormSection title="Brand fee" hint="Added on top of the budget and secured with it when the brand posts a paid campaign (or secures a deal outside a campaign). It waits in the secured amount and goes to BrandGills when the work is complete; it is returned if the deal is cancelled first.">
          <div className="field" style={{ maxWidth: 260 }}>
            <label htmlFor="brand_pct">Brand fee (%)</label>
            <input id="brand_pct" name="brand_pct" type="number" min="0" max="100" step="0.1" defaultValue={brand} />
          </div>
        </FormSection>
        <FormSection title="Example" hint={`On a ${fmtAdmin(deal)} collaboration, at the rates currently saved.`}>
          <div className="pf-example">
            <div>
              <span>Brand secures</span>
              <b>{fmtAdmin(deal + brandFee)}</b>
              <small>
                {fmtAdmin(deal)} + {fmtAdmin(brandFee)} brand fee
              </small>
            </div>
            <div>
              <span>Creator gets in the bank</span>
              <b>{fmtAdmin(deal - creatorFee)}</b>
              <small>
                {fmtAdmin(deal)} to the wallet − {fmtAdmin(creatorFee)} fee on withdrawal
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
