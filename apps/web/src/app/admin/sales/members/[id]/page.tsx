import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { AdminFormPage, FormSection } from "@/components/admin/AdminFormPage";
import { ActionForm } from "@/components/admin/ActionForm";
import { displayName, isUuid } from "@/lib/admin/data";
import { getPlatformSettings } from "@/lib/platform-settings";
import { toAdmin, ADMIN_CURRENCY_CODE } from "@/lib/format";
import { saveSalesMember, setSalesMemberPassword } from "../../actions";
import { PasswordInput } from "@/components/ui/PasswordInput";
import { LocationSelect } from "@/components/ui/LocationSelect";
import { SalesTargetFields } from "@/components/admin/SalesTargetFields";
import { countryName } from "@/lib/geo-regions";
import { Icon } from "@/components/icons/Icon";
import { FranchiseRoleFields } from "@/components/admin/FranchiseRoleFields";
import { franchiseFormData } from "@/lib/franchise";
import { salesActivityFor } from "@/lib/sales-activity";
import { AUTO_DEACTIVATE_CHOICES, autoDeactivateInfo } from "@/lib/sales-auto-deactivate";

export default async function EditSalesMemberPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const supabase = await createClient();
  const now = new Date();
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString().slice(0, 10);
  const [settings, { data: members }, { data: target }, franchise] = await Promise.all([
    getPlatformSettings(),
    supabase
      .from("profiles")
      .select("id, full_name, business_name, username, referral_code, sales_commission_pct, referred_by, country, metadata, status, status_reason, created_at")
      .eq("account_type", "sales")
      .order("created_at"),
    supabase.from("sales_targets").select("target_amount, note, banner_url").eq("sales_id", id).eq("period_start", monthStart).maybeSingle(),
    franchiseFormData(),
  ]);
  const role = franchise.holders.find((h) => h.profileId === id);
  const all = members ?? [];
  const m = all.find((x) => x.id === id);
  if (!m) notFound();
  const monthLabel = now.toLocaleDateString("en-IN", { month: "long", year: "numeric" });
  const meta = (m.metadata ?? {}) as { state?: string; city?: string; location?: string; referral_discount?: { type?: string; value?: number } };
  const ownDiscount = meta.referral_discount;
  const defaultDiscount =
    settings.sales.referral_discount_type === "fixed"
      ? `${ADMIN_CURRENCY_CODE} ${toAdmin(settings.sales.referral_discount_fixed_inr)}`
      : `${settings.sales.referral_discount_pct}%`;
  const [activity, auto] = await Promise.all([salesActivityFor(m.id, settings), autoDeactivateInfo(m)]);
  const isActive = m.status === "active";
  const fmtDay = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
  const locationText = meta.location || [meta.city, meta.state, m.country ? countryName(m.country) : ""].filter(Boolean).join(", ");

  return (
    <AdminFormPage
      backHref="/admin/sales"
      backLabel="Sales Team & Referrals"
      title={displayName(m)}
      description="Commission rate, this month's target and position in the team tree."
      icon="sales"
      meta={
        <span>
          {m.referral_code ? `Referral code ${m.referral_code}` : "No referral code yet — one is generated when you save"}
          {activity.ruleOn && (
            <>
              {" · "}
              <b style={{ color: activity.active ? "var(--color-success)" : "var(--color-danger)" }}>{activity.active ? "Active" : "Inactive"}</b> ({activity.summary})
            </>
          )}
        </span>
      }
    >
      <ActionForm action={saveSalesMember.bind(null, m.id)} submitLabel={m.referral_code ? "Save changes" : "Generate code & save"} redirectTo="/admin/sales" cancelHref="/admin/sales">
        <FormSection title="Account status" hint="A deactivated member can't sign in and earns nothing new. Their past sales and commissions stay as they are.">
          <div className="adm-fields-2">
            <div className="field">
              <label htmlFor="account_status">Status</label>
              <select id="account_status" name="account_status" defaultValue={isActive ? "active" : "deactivated"}>
                <option value="active">Active: can sign in and earn</option>
                <option value="deactivated">Deactivated: can&apos;t sign in</option>
              </select>
              <div className="hint">{isActive ? "Choose Deactivated and save to switch the account off." : `Switched off${m.status_reason ? `: ${m.status_reason}` : "."} Choose Active and save to turn it back on.`}</div>
            </div>
            <div className="field">
              <label htmlFor="auto_deactivate_days">Deactivate automatically after no new sale for</label>
              <select id="auto_deactivate_days" name="auto_deactivate_days" defaultValue={String(auto.days)}>
                <option value="0">Never</option>
                {AUTO_DEACTIVATE_CHOICES.filter((d) => d > 0).map((d) => (
                  <option key={d} value={d}>
                    {d} days
                  </option>
                ))}
              </select>
              <div className="hint">
                {auto.days && auto.deadline && isActive
                  ? `Without a new direct sale, this account switches off on ${fmtDay(auto.deadline)}${auto.lastSaleAt ? ` (last new sale ${fmtDay(auto.lastSaleAt)})` : ""}. `
                  : ""}
                Each new direct sale starts the days again; renewals don&apos;t count. Changing this, or activating the account, also starts from today.
              </div>
            </div>
          </div>
        </FormSection>
        <FormSection title="Location" hint="Where the member is based. Country and state are required.">
          <div className="field">
            <label>Country, state and city</label>
            <LocationSelect name="location" id="sm-loc" required defaultValue={locationText} defaultCountry={m.country} />
          </div>
        </FormSection>
        <FormSection title="Role" hint="A Franchise Partner also earns a % on every sale by the other sales members in their state or country. Their own commission below stays as it is.">
          {franchise.missing ? (
            <div className="alert-banner" style={{ margin: 0 }}>
              <Icon name="info" size={14} />
              <span>Run migration 0080_franchise_partners.sql in Supabase to use Franchise Partner roles.</span>
            </div>
          ) : (
            <FranchiseRoleFields selfId={m.id} role={role?.kind ?? null} country={role?.country} state={role?.state} pct={role?.pct} holders={franchise.holders} members={franchise.members} />
          )}
        </FormSection>
        <FormSection title="Commission & target">
          <div className="adm-fields-2">
            <div className="field">
              <label htmlFor="commission_pct">Own commission %</label>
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
              <div className="hint">On their own sales, as today. Blank = the default rate from Commission rules.</div>
            </div>
            <div className="field">
              <label htmlFor="target">
                Target for {monthLabel} ({ADMIN_CURRENCY_CODE})
              </label>
              <input id="target" name="target" type="number" min="0" step="1" defaultValue={target ? toAdmin(Number(target.target_amount)) : ""} placeholder="Optional" />
            </div>
          </div>
          <SalesTargetFields note={target?.note} bannerUrl={target?.banner_url} />
        </FormSection>
        <FormSection title="Client discount" hint={`What clients who sign up with this member's code save on their first membership. Default from Commission rules: ${defaultDiscount}.`}>
          <div className="adm-fields-2">
            <div className="field">
              <label htmlFor="discount_mode">Discount for this member&apos;s clients</label>
              <select id="discount_mode" name="discount_mode" defaultValue={ownDiscount?.type === "percent" || ownDiscount?.type === "fixed" ? ownDiscount.type : "default"}>
                <option value="default">Use the default ({defaultDiscount})</option>
                <option value="percent">Own percentage (%)</option>
                <option value="fixed">Own fixed amount ({ADMIN_CURRENCY_CODE})</option>
              </select>
            </div>
            <div className="field">
              <label htmlFor="discount_value">Amount</label>
              <input
                id="discount_value"
                name="discount_value"
                type="number"
                min="0"
                step="0.5"
                defaultValue={ownDiscount?.type === "percent" ? Number(ownDiscount.value) : ownDiscount?.type === "fixed" ? toAdmin(Number(ownDiscount.value)) : ""}
                placeholder="e.g. 15 for 15%, or 50 for AED 50"
              />
              <div className="hint">For a strong performer, give their clients a bigger discount. Ignored when using the default.</div>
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
          <div className="field">
            <label htmlFor="custom_code">Custom referral code (optional)</label>
            <input id="custom_code" name="custom_code" maxLength={20} autoComplete="off" placeholder={m.referral_code ?? "e.g. MEGHA2026"} style={{ textTransform: "uppercase", letterSpacing: "0.06em" }} />
            <div className="hint">
              Leave empty to keep {m.referral_code ? <b>{m.referral_code}</b> : "the code made from their name"}. Or type your own: 4 to 16 letters and numbers, e.g. MEGHA2026. Links already shared with the old code keep working.
            </div>
          </div>
          {m.referral_code && (
            <label className="adm-toggle-row">
              <input type="checkbox" name="regenerate" />
              <div>
                <b>Generate a new referral code</b>
                <span>Links already shared with the old code keep working. Existing sign-ups stay linked to this member.</span>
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
