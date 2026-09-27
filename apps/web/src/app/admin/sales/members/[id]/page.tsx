import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { AdminFormPage, FormSection } from "@/components/admin/AdminFormPage";
import { ActionForm } from "@/components/admin/ActionForm";
import { displayName, isUuid } from "@/lib/admin/data";
import { getPlatformSettings } from "@/lib/platform-settings";
import { toAdmin, ADMIN_CURRENCY_CODE } from "@/lib/format";
import { saveSalesMember, setSalesMemberPassword } from "../../actions";
import { PasswordInput } from "@/components/ui/PasswordInput";

export default async function EditSalesMemberPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const supabase = await createClient();
  const now = new Date();
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString().slice(0, 10);
  const [settings, { data: members }, { data: target }] = await Promise.all([
    getPlatformSettings(),
    supabase
      .from("profiles")
      .select("id, full_name, business_name, username, referral_code, sales_commission_pct, referred_by")
      .eq("account_type", "sales")
      .order("created_at"),
    supabase.from("sales_targets").select("target_amount").eq("sales_id", id).eq("period_start", monthStart).maybeSingle(),
  ]);
  const all = members ?? [];
  const m = all.find((x) => x.id === id);
  if (!m) notFound();
  const monthLabel = now.toLocaleDateString("en-IN", { month: "long", year: "numeric" });

  return (
    <AdminFormPage
      backHref="/admin/sales"
      backLabel="Sales Team & Referrals"
      title={displayName(m)}
      description="Commission rate, this month's target and position in the team tree."
      icon="sales"
      meta={<span>{m.referral_code ? `Referral code ${m.referral_code}` : "No referral code yet — one is generated when you save"}</span>}
    >
      <ActionForm action={saveSalesMember.bind(null, m.id)} submitLabel={m.referral_code ? "Save changes" : "Generate code & save"} redirectTo="/admin/sales" cancelHref="/admin/sales">
        <FormSection title="Commission & target">
          <div className="adm-fields-2">
            <div className="field">
              <label htmlFor="commission_pct">Commission %</label>
              <input
                id="commission_pct"
                name="commission_pct"
                type="number"
                min="0"
                max="100"
                step="0.1"
                defaultValue={m.sales_commission_pct ?? ""}
                placeholder={`${settings.sales.default_commission_pct}% (default)`}
              />
              <div className="hint">Blank = the default rate from Commission rules.</div>
            </div>
            <div className="field">
              <label htmlFor="target">
                Target for {monthLabel} ({ADMIN_CURRENCY_CODE})
              </label>
              <input id="target" name="target" type="number" min="0" step="1" defaultValue={target ? toAdmin(Number(target.target_amount)) : ""} placeholder="Optional" />
            </div>
          </div>
        </FormSection>
        <FormSection title="Team" hint="Their sponsor earns team commission on this member's sales.">
          <div className="field">
            <label htmlFor="sponsor_id">Sponsor (upline)</label>
            <select id="sponsor_id" name="sponsor_id" defaultValue={m.referred_by ?? ""}>
              <option value="">No sponsor (top of the tree)</option>
              {all
                .filter((o) => o.id !== m.id)
                .map((o) => (
                  <option key={o.id} value={o.id}>
                    {displayName(o)}
                  </option>
                ))}
            </select>
          </div>
          {m.referral_code && (
            <label className="adm-toggle-row">
              <input type="checkbox" name="regenerate" />
              <div>
                <b>Generate a new referral code</b>
                <span>The old link stops working. Existing sign-ups stay linked to this member.</span>
              </div>
            </label>
          )}
        </FormSection>
      </ActionForm>

      <div className="mt-16">
        <ActionForm action={setSalesMemberPassword.bind(null, m.id)} submitLabel="Set password">
          <FormSection
            title="Sign-in password"
            hint="Sets their login password directly and confirms their e-mail — use it when the invite e-mail can't be used (e.g. testing on localhost). Share it privately; they can change it from Profile & Payouts."
          >
            <div className="adm-fields-2">
              <div className="field">
                <label htmlFor="password">New password</label>
                <PasswordInput id="password" name="password" minLength={8} autoComplete="new-password" required />
              </div>
              <div className="field">
                <label htmlFor="password_confirm">Confirm password</label>
                <PasswordInput id="password_confirm" name="password_confirm" minLength={8} autoComplete="new-password" required />
              </div>
            </div>
          </FormSection>
        </ActionForm>
      </div>
    </AdminFormPage>
  );
}
