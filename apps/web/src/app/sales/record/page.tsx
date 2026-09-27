import { requireRole } from "@/lib/auth/require-role";
import { getSalesContext } from "@/lib/sales-portal";
import { getPlatformSettings } from "@/lib/platform-settings";
import { AdminFormPage, FormSection } from "@/components/admin/AdminFormPage";
import { ActionForm } from "@/components/admin/ActionForm";
import { reportOnsiteSale } from "@/lib/actions/sales";
import { currencyForCountry, fmtCurrencyLocalized } from "@/lib/currency";
import { fmtDate } from "@/lib/format";

// §4.22: track sales from the BrandGills On-Site Service website too.
export default async function SalesRecordPage() {
  const me = await requireRole("sales");
  const [ctx, settings] = await Promise.all([getSalesContext(me), getPlatformSettings()]);
  const currency = currencyForCountry(me.country);
  const pct = Number(me.sales_commission_pct ?? settings.sales.default_commission_pct);
  const reported = ctx.sales.filter((s) => s.level === 0 && s.source === "onsite").slice(0, 5);

  return (
    <AdminFormPage
      backHref="/sales/commissions"
      backLabel="Sales & Commissions"
      title="Report an on-site sale"
      description={`A service you sold on brandgills.com. It's added as pending; once an admin verifies the order your ${pct}% commission is approved.`}
      icon="plus"
    >
      <ActionForm action={reportOnsiteSale} submitLabel="Report sale" redirectTo="/sales/commissions" cancelHref="/sales/commissions">
        <FormSection title="What was sold">
          <div className="input-row">
            <div className="field">
              <label htmlFor="service">Service / package</label>
              <input id="service" name="service" required placeholder="e.g. Restaurant shoot — Gold package" />
            </div>
            <div className="field">
              <label htmlFor="item_type">Type</label>
              <select id="item_type" name="item_type" defaultValue="onsite_service">
                <option value="onsite_service">On-site service</option>
                <option value="other">Other</option>
              </select>
            </div>
          </div>
          <div className="input-row">
            <div className="field">
              <label htmlFor="customer_name">Customer / business</label>
              <input id="customer_name" name="customer_name" required />
            </div>
            <div className="field">
              <label htmlFor="amount">Sale amount ({currency.code})</label>
              <input id="amount" name="amount" type="number" min="1" step="0.01" required />
            </div>
          </div>
        </FormSection>
        <FormSection title="Proof" hint="The admin matches this against the order before approving your commission.">
          <div className="field">
            <label htmlFor="reference">Order / invoice reference</label>
            <input id="reference" name="reference" required placeholder="e.g. BG-ONS-10452" />
          </div>
        </FormSection>
      </ActionForm>

      {reported.length > 0 && (
        <FormSection title="Recently reported">
          <table className="dtable">
            <thead>
              <tr>
                <th>Service</th>
                <th>Reported</th>
                <th>Amount</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {reported.map((r) => (
                <tr key={r.id}>
                  <td>{r.item_label}</td>
                  <td>{fmtDate(r.created_at)}</td>
                  <td>{fmtCurrencyLocalized(Number(r.sale_amount), me.country)}</td>
                  <td style={{ textTransform: "capitalize" }}>{r.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </FormSection>
      )}
    </AdminFormPage>
  );
}
