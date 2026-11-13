import { createClient } from "@/lib/supabase/server";
import { AdminFormPage, FormSection } from "@/components/admin/AdminFormPage";
import { ActionForm } from "@/components/admin/ActionForm";
import { Icon } from "@/components/icons/Icon";
import { AUTO_DEACTIVATE_CHOICES } from "@/lib/sales-auto-deactivate";
import { displayName } from "@/lib/admin/data";
import { getPlatformSettings } from "@/lib/platform-settings";
import { ADMIN_CURRENCY_CODE } from "@/lib/format";
import { addSalesMember } from "../actions";
import { PasswordInput } from "@/components/ui/PasswordInput";
import { LocationSelect } from "@/components/ui/LocationSelect";
import { SalesTargetFields } from "@/components/admin/SalesTargetFields";
import { FranchiseRoleFields } from "@/components/admin/FranchiseRoleFields";
import { franchiseFormData } from "@/lib/franchise";

export default async function AddSalesMemberPage({ searchParams }: { searchParams: Promise<{ role?: string }> }) {
  const { role } = await searchParams;
  const supabase = await createClient();
  const [settings, { data: members }, franchise] = await Promise.all([
    getPlatformSettings(),
    supabase.from("profiles").select("id, full_name, business_name, username, referral_code").eq("account_type", "sales").order("created_at"),
    franchiseFormData(),
  ]);

  return (
    <AdminFormPage
      backHref="/admin/sales"
      backLabel="Sales Team & Referrals"
      title="Add sales team member"
      description="Sales accounts are created only by an admin. They get an e-mail invite to set their own password — or set a temporary password below to skip the e-mail."
      icon="users"
    >
      <ActionForm action={addSalesMember} submitLabel="Add member" pendingLabel="Adding…" cancelHref="/admin/sales">
        <FormSection title="Person">
          <div className="field">
            <label htmlFor="full_name">Full name</label>
            <input id="full_name" name="full_name" placeholder="e.g. Priya Kapoor" required />
          </div>
          <div className="adm-fields-2">
            <div className="field">
              <label htmlFor="email">E-mail</label>
              <input id="email" name="email" type="email" placeholder="priya@brandgills.com" required />
              <div className="hint">The invite link is sent here; they log in with it.</div>
            </div>
            <div className="field">
              <label htmlFor="mobile">Mobile</label>
              <input id="mobile" name="mobile" type="tel" placeholder="+971 50 123 4567" required />
            </div>
          </div>
        </FormSection>
        <FormSection title="Account status" hint="The account is active once they sign in. You can switch it off or on later from their Edit page.">
          <div className="field">
            <label htmlFor="auto_deactivate_days">Deactivate automatically after no new sale for</label>
            <select id="auto_deactivate_days" name="auto_deactivate_days" defaultValue="0">
              <option value="0">Never</option>
                {AUTO_DEACTIVATE_CHOICES.filter((d) => d > 0).map((d) => (
                  <option key={d} value={d}>
                    {d} days
                  </option>
                ))}
            </select>
            <div className="hint">If they make no new direct sale in this time, their account switches off by itself. The days start from today and again with every new sale; renewals don&apos;t count.</div>
          </div>
        </FormSection>
        <FormSection title="Location" hint="Where the member is based. Country and state are required.">
          <div className="field">
            <label>Country, state and city</label>
            <LocationSelect name="location" id="sm-loc" required />
          </div>
        </FormSection>
        <FormSection title="Sign-in" hint="Leave empty to e-mail an invite link. Fill it to create the login right away (useful for testing on localhost) — share the password privately; they can change it from Profile & Payouts.">
          <div className="field" style={{ maxWidth: 320 }}>
            <label htmlFor="temp_password">Temporary password (optional)</label>
            <PasswordInput id="temp_password" name="temp_password" minLength={8} autoComplete="new-password" placeholder="At least 8 characters" />
          </div>
        </FormSection>
        <FormSection title="Sponsor" hint="Whose referral code did they join with? Their sponsor (and the sponsor's sponsor…) earn team commission on this member's sales.">
          <div className="adm-fields-2">
            <div className="field">
              <label htmlFor="sponsor_id">Sponsor</label>
              <select id="sponsor_id" name="sponsor_id" defaultValue="">
                <option value="">No sponsor (top of the tree)</option>
                {(members ?? []).map((o) => (
                  <option key={o.id} value={o.id}>
                    {displayName(o)}
                    {o.referral_code ? ` · ${o.referral_code}` : ""}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="sponsor_code">…or sponsor&apos;s referral code</label>
              <input id="sponsor_code" name="sponsor_code" type="text" placeholder="e.g. PRIYA24" />
            </div>
          </div>
        </FormSection>
        <FormSection title="Role" hint="A Franchise Partner also earns a % on every sale by the other sales members in their state or country. Their own commission below stays as it is.">
          {franchise.missing ? (
            <div className="alert-banner" style={{ margin: 0 }}>
              <Icon name="info" size={14} />
              <span>Run migration 0080_franchise_partners.sql in Supabase to use Franchise Partner roles.</span>
            </div>
          ) : (
            <FranchiseRoleFields role={role === "state" || role === "country" ? role : null} holders={franchise.holders} members={franchise.members} />
          )}
        </FormSection>
        <FormSection title="Commission & target">
          <div className="adm-fields-2">
            <div className="field">
              <label htmlFor="commission_pct">Own commission %</label>
              <input id="commission_pct" name="commission_pct" type="number" min="0" max="100" step="0.1" placeholder={`${settings.sales.default_commission_pct} (default)`} />
              <div className="hint">On their own sales — the same as for every sales member.</div>
            </div>
            <div className="field">
              <label htmlFor="target">Monthly target ({ADMIN_CURRENCY_CODE})</label>
              <input id="target" name="target" type="number" min="0" step="0.01" placeholder="Optional" />
            </div>
          </div>
          <SalesTargetFields />
          <div className="field">
            <label htmlFor="custom_code">Custom referral code (optional)</label>
            <input id="custom_code" name="custom_code" maxLength={20} autoComplete="off" placeholder="Leave empty for an automatic code" style={{ textTransform: "uppercase", letterSpacing: "0.06em" }} />
            <div className="hint">4 to 16 letters and numbers, e.g. MEGHA2026. It must not be used by anyone else.</div>
          </div>
          <div className="alert-banner admin-info-banner" style={{ margin: 0 }}>
            <Icon name="info" size={14} />
            <span>A referral code like MEGHA-D9U8 (first name and 4 letters / numbers) is made automatically, unless you type one below. The account is active as soon as they set their password.</span>
          </div>
        </FormSection>
      </ActionForm>
    </AdminFormPage>
  );
}
