import Link from "next/link";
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
        <FormSection title="Tax" hint="Whether tax is charged, its name and rate, per country, are set in Invoice Settings.">
          <input type="hidden" name="tax_pct" value={billing.tax_pct} />
          <Link href="/admin/invoices/settings" className="btn btn-secondary btn-sm" style={{ alignSelf: "flex-start" }}>
            Open Invoice Settings
          </Link>
        </FormSection>
      </ActionForm>
    </AdminFormPage>
  );
}
