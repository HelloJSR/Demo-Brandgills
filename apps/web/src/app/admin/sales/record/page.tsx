import { createClient } from "@/lib/supabase/server";
import { AdminFormPage, FormSection } from "@/components/admin/AdminFormPage";
import { ActionForm } from "@/components/admin/ActionForm";
import { Icon } from "@/components/icons/Icon";
import { displayName, humanize } from "@/lib/admin/data";
import { ADMIN_CURRENCY_CODE } from "@/lib/format";
import { REFERRAL_ITEM_TYPES } from "@brandgills/shared";
import { recordReferralSale } from "../actions";

export default async function RecordSalePage() {
  const supabase = await createClient();
  const { data: members } = await supabase
    .from("profiles")
    .select("id, full_name, business_name, username")
    .eq("account_type", "sales")
    .order("created_at");

  return (
    <AdminFormPage
      backHref="/admin/sales?tab=sales"
      backLabel="Sales Team & Referrals"
      title="Record a sale"
      description="Only for sales made outside the platform — On-Site Services, offline or bank-transfer deals."
      icon="sales"
    >
      <ActionForm action={recordReferralSale} submitLabel="Record sale" redirectTo="/admin/sales?tab=sales" cancelHref="/admin/sales?tab=sales">
        <FormSection title="Automatic sales" hint={undefined}>
          <div className="alert-banner admin-info-banner" style={{ margin: 0 }}>
            <Icon name="info" size={14} />
            <span>
              When someone who signed up through a member&apos;s referral link buys a paid membership, the sale and commission are recorded on their own —
              no need to add those here.
            </span>
          </div>
        </FormSection>
        <FormSection title="Who sold it" hint="Commission goes to this member; their sponsors earn team commission.">
          <div className="field">
            <label htmlFor="sales_id">Sales member</label>
            <select id="sales_id" name="sales_id" defaultValue="" required>
              <option value="" disabled>
                Choose…
              </option>
              {(members ?? []).map((m) => (
                <option key={m.id} value={m.id}>
                  {displayName(m)}
                </option>
              ))}
            </select>
          </div>
        </FormSection>
        <FormSection title="What was sold">
          <div className="adm-fields-2">
            <div className="field">
              <label htmlFor="item_type">Sold</label>
              <select id="item_type" name="item_type" defaultValue="onsite_service">
                {REFERRAL_ITEM_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {humanize(t)}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="source">Website</label>
              <select id="source" name="source" defaultValue="onsite">
                <option value="onsite">On-Site Service site</option>
                <option value="platform">AI Platform</option>
              </select>
            </div>
          </div>
          <div className="adm-fields-2">
            <div className="field">
              <label htmlFor="item_label">Item</label>
              <input id="item_label" name="item_label" type="text" placeholder="e.g. Restaurant shoot package" required />
            </div>
            <div className="field">
              <label htmlFor="customer_name">Customer</label>
              <input id="customer_name" name="customer_name" type="text" placeholder="Business / person name" />
            </div>
          </div>
        </FormSection>
        <FormSection title="Amount">
          <div className="adm-fields-2">
            <div className="field">
              <label htmlFor="sale_amount">Sale amount ({ADMIN_CURRENCY_CODE})</label>
              <input id="sale_amount" name="sale_amount" type="number" min="1" step="0.01" required />
            </div>
            <div className="field">
              <label htmlFor="commission_pct">Commission %</label>
              <input id="commission_pct" name="commission_pct" type="number" min="0" max="100" step="0.1" placeholder="Member's rate" />
            </div>
          </div>
        </FormSection>
      </ActionForm>
    </AdminFormPage>
  );
}
