import { AdminFormPage, FormSection } from "@/components/admin/AdminFormPage";
import { ActionForm } from "@/components/admin/ActionForm";
import { getPlatformSettings } from "@/lib/platform-settings";
import { savePlatformSettings } from "../actions";

export default async function BillingSettingsPage() {
  const { billing } = await getPlatformSettings();
  return (
    <AdminFormPage
      backHref="/admin/settings"
      backLabel="Platform Settings"
      title="Billing & invoices"
      description="Seller details, tax and BrandGills' bank account, printed on every platform invoice (credit packs, memberships, commission)."
      icon="list"
    >
      <ActionForm action={savePlatformSettings.bind(null, "billing")} submitLabel="Save billing details" redirectTo="/admin/settings" cancelHref="/admin/settings">
        <FormSection title="Seller">
          <div className="input-row">
            <div className="field">
              <label htmlFor="company_name">Legal company name</label>
              <input id="company_name" name="company_name" defaultValue={billing.company_name} placeholder="BrandGills FZ-LLC" />
            </div>
            <div className="field">
              <label htmlFor="tax_id">Tax registration no. (TRN / GSTIN)</label>
              <input id="tax_id" name="tax_id" defaultValue={billing.tax_id} />
            </div>
          </div>
          <div className="field">
            <label htmlFor="address">Registered address</label>
            <textarea id="address" name="address" rows={3} defaultValue={billing.address} />
          </div>
        </FormSection>
        <FormSection title="Bank account" hint="Printed on invoices, shown to brands who top up their wallet by bank transfer, and to admins as the account creators are paid from.">
          <div className="input-row">
            <div className="field">
              <label htmlFor="bank_account_holder">Account holder</label>
              <input id="bank_account_holder" name="bank_account_holder" defaultValue={billing.bank_account_holder} />
            </div>
            <div className="field">
              <label htmlFor="bank_name">Bank</label>
              <input id="bank_name" name="bank_name" defaultValue={billing.bank_name} />
            </div>
          </div>
          <div className="input-row">
            <div className="field">
              <label htmlFor="bank_iban">IBAN</label>
              <input id="bank_iban" name="bank_iban" defaultValue={billing.bank_iban} autoComplete="off" spellCheck={false} />
            </div>
            <div className="field">
              <label htmlFor="bank_bic">BIC / SWIFT</label>
              <input id="bank_bic" name="bank_bic" defaultValue={billing.bank_bic} autoComplete="off" spellCheck={false} />
            </div>
          </div>
          <div className="field">
            <label htmlFor="bank_address">Bank address</label>
            <input id="bank_address" name="bank_address" defaultValue={billing.bank_address} />
          </div>
        </FormSection>
        <FormSection title="Tax" hint="Prices already include this tax; invoices show the split.">
          <div className="field" style={{ maxWidth: 220 }}>
            <label htmlFor="tax_pct">VAT / GST (%)</label>
            <input id="tax_pct" name="tax_pct" type="number" min="0" max="50" step="0.01" defaultValue={billing.tax_pct} />
          </div>
        </FormSection>
      </ActionForm>
    </AdminFormPage>
  );
}
