import { redirect } from "next/navigation";
import { requireRole } from "@/lib/auth/require-role";
import { createAdminClient } from "@/lib/supabase/admin";
import { AdminFormPage, FormSection } from "@/components/admin/AdminFormPage";
import { ActionForm } from "@/components/admin/ActionForm";
import { Icon } from "@/components/icons/Icon";
import { FranchiseRoleFields } from "@/components/admin/FranchiseRoleFields";
import { SalesTargetFields } from "@/components/admin/SalesTargetFields";
import { displayName } from "@/lib/admin/data";
import { ADMIN_CURRENCY_CODE } from "@/lib/format";
import { countryName } from "@/lib/geo-regions";
import { franchiseFormData } from "@/lib/franchise";
import { assignFranchisePartner } from "@/app/admin/sales/actions";
import { FRANCHISE_LABEL, adminCanAccess } from "@brandgills/shared";

/** Admin → State / Country Franchise Partners → Add: give an existing sales member an area. */
export default async function AddFranchisePartnerPage({ searchParams }: { searchParams: Promise<{ kind?: string }> }) {
  const { kind: raw } = await searchParams;
  const kind = raw === "country" ? "country" : "state";
  const me = await requireRole("admin");
  const back = `/admin/users/${kind}-partners`;
  if (!adminCanAccess(me.admin_role ?? null, "/admin/sales")) redirect(back);

  const [franchise, { data: people }] = await Promise.all([
    franchiseFormData(),
    createAdminClient().from("profiles").select("id, full_name, business_name, username, status, country, metadata").eq("account_type", "sales").order("full_name"),
  ]);
  const roleOf = new Map(franchise.holders.map((h) => [h.profileId, h]));
  const now = new Date();
  const monthLabel = now.toLocaleDateString("en-IN", { month: "long", year: "numeric" });

  return (
    <AdminFormPage
      backHref={back}
      backLabel={`${FRANCHISE_LABEL[kind]}s`}
      title={`Add ${FRANCHISE_LABEL[kind]}`}
      description={`Pick a sales member and the ${kind} they cover. They keep their own commission and also earn this % on every sale by the other sales members there.`}
      icon={kind === "state" ? "flag" : "globe"}
    >
      {franchise.missing ? (
        <div className="alert-banner">
          <Icon name="info" size={15} />
          <span>Run migration 0080_franchise_partners.sql in Supabase first.</span>
        </div>
      ) : (
        <ActionForm action={assignFranchisePartner} submitLabel={`Make ${FRANCHISE_LABEL[kind]}`} pendingLabel="Saving…" cancelHref={back}>
          <FormSection title="Person" hint="Someone not on the sales team yet? Use “Add a new person” on the previous page — the add form has the same role section.">
            <div className="field">
              <label htmlFor="member_id">Sales member</label>
              <select id="member_id" name="member_id" required defaultValue="">
                <option value="" disabled>
                  Choose a sales member…
                </option>
                {(people ?? []).map((p) => {
                  const role = roleOf.get(p.id);
                  const state = typeof p.metadata?.state === "string" ? p.metadata.state : "";
                  return (
                    <option key={p.id} value={p.id}>
                      {displayName(p)}
                      {` · ${[state, p.country ? countryName(p.country) : ""].filter(Boolean).join(", ") || "no location"}`}
                      {role ? ` · now ${FRANCHISE_LABEL[role.kind]} (${role.state ?? countryName(role.country)})` : ""}
                      {p.status !== "active" ? " · inactive" : ""}
                    </option>
                  );
                })}
              </select>
              <div className="hint">A person has one franchise role. Picking someone who already has one moves them to this area.</div>
            </div>
          </FormSection>
          <FormSection title="Role">
            <FranchiseRoleFields role={kind} holders={franchise.holders} members={franchise.members} hideMember />
          </FormSection>
          <FormSection title={`Target for ${monthLabel}`} hint="Optional. For a Franchise Partner the target counts every sale in their area. They see the reward image and notes on their Targets page.">
            <div className="field" style={{ maxWidth: 260 }}>
              <label htmlFor="target">Monthly target ({ADMIN_CURRENCY_CODE})</label>
              <input id="target" name="target" type="number" min="0" step="1" placeholder="Optional" />
            </div>
            <SalesTargetFields />
          </FormSection>
        </ActionForm>
      )}
    </AdminFormPage>
  );
}
