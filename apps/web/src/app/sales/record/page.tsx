import Link from "next/link";
import { requireRole } from "@/lib/auth/require-role";
import { commissionStatusLabel, getSalesContext } from "@/lib/sales-portal";
import { getPlatformSettings } from "@/lib/platform-settings";
import { getSalesLocation } from "@/lib/admin/location";
import { AdminFormPage, FormSection } from "@/components/admin/AdminFormPage";
import { ActionForm } from "@/components/admin/ActionForm";
import { reportOnsiteSale } from "@/lib/actions/sales";
import { currencyForCountry, fmtCurrencyLocalized } from "@/lib/currency";
import { fmtDate } from "@/lib/format";
import { Icon } from "@/components/icons/Icon";

// §4.22: track sales from the BrandGills On-Site Service website too.
export default async function SalesRecordPage() {
  const me = await requireRole("sales");
  const [ctx, settings, loc] = await Promise.all([getSalesContext(me), getPlatformSettings(), getSalesLocation()]);
  const currency = currencyForCountry(me.country);
  const pct = Number(me.sales_commission_pct ?? settings.sales.default_commission_pct);
  const recurringPct = Number(settings.sales.recurring_commission_pct) || 0;
  const reported = ctx.sales.filter((s) => s.level === 0 && s.source === "onsite").slice(0, 5);

  return (
    <AdminFormPage
      backHref="/sales/commissions"
      backLabel="Sales & Commissions"
      title="Report an on-site sale"
      description={`A service you sold on brandgills.com. It goes to the admin for review first (Pending review). Once the admin checks the invoice and approves it, the client shows in My Clients and your ${pct}% commission is approved.`}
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
              <label htmlFor="service_details">Service details</label>
              <input id="service_details" name="service_details" maxLength={200} placeholder="A short note on the service, e.g. 2 reels + 10 stories, 1 month" />
            </div>
          </div>
          <div className="input-row">
            <div className="field">
              <label htmlFor="customer_name">Business Name</label>
              <input id="customer_name" name="customer_name" required />
            </div>
            <div className="field">
              <label htmlFor="amount">Sale amount ({currency.code})</label>
              <input id="amount" name="amount" type="number" min="1" step="0.01" required />
              <div className="hint">For a recurring sale, the amount the client pays each month.</div>
            </div>
          </div>
          <div className="field">
            <label>Sale type</label>
            <div className="radio-card-group is-two">
              <label className="radio-card">
                <input type="radio" name="sale_type" value="one_time" defaultChecked required />
                <div className="rc-row">
                  <div className="rc-icon">
                    <Icon name="checkCircle" size={17} />
                  </div>
                  <div>
                    <div className="rc-title">One-time</div>
                    <div className="rc-sub">Paid once. You earn {pct}% of it.</div>
                  </div>
                </div>
              </label>
              <label className="radio-card">
                <input type="radio" name="sale_type" value="recurring" required />
                <div className="rc-row">
                  <div className="rc-icon">
                    <Icon name="refresh" size={17} />
                  </div>
                  <div>
                    <div className="rc-title">Recurring monthly</div>
                    <div className="rc-sub">
                      The client pays every month. You earn {pct}% now, then {recurringPct}% of each month&apos;s payment while you stay active.
                    </div>
                  </div>
                </div>
              </label>
            </div>
          </div>
        </FormSection>
        <FormSection title="Point of contact" hint="Who at the business BrandGills can reach to verify the order.">
          <div className="input-row">
            <div className="field">
              <label htmlFor="contact_name">Name</label>
              <input id="contact_name" name="contact_name" required maxLength={120} />
            </div>
            <div className="field">
              <label htmlFor="contact_phone">Contact number</label>
              <input id="contact_phone" name="contact_phone" type="tel" required maxLength={30} placeholder="+971 50 123 4567" />
            </div>
          </div>
          <div className="field">
            <label htmlFor="contact_email">E-mail</label>
            <input id="contact_email" name="contact_email" type="email" maxLength={160} />
          </div>
        </FormSection>
        <FormSection title="Proof" hint="BrandGills matches this against the order before approving your commission.">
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
                  <td>{fmtCurrencyLocalized(Number(r.sale_amount), loc?.country || me.country)}</td>
                  <td>{commissionStatusLabel(r.status)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <Link href="/sales/commissions?source=onsite" className="link text-sm" style={{ display: "inline-block", marginTop: 10 }}>
            See every on-site sale, with date filters →
          </Link>
        </FormSection>
      )}
    </AdminFormPage>
  );
}
