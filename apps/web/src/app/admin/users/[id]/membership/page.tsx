import Link from "next/link";
import { AdminFormPage, FormSection } from "@/components/admin/AdminFormPage";
import { ActionForm } from "@/components/admin/ActionForm";
import { StatusBadge } from "@/components/admin/AdminUi";
import { fmtAdmin, fmtDate } from "@/lib/format";
import type { MembershipPlan } from "@brandgills/shared";
import { assignMembership } from "../../actions";
import { loadAdminUser } from "../load";
import { planAudienceOf, planAudiencesFor } from "@/lib/plan-audience";

export default async function AssignMembershipPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const u = await loadAdminUser(id);
  const audiences = planAudiencesFor(u.profile);
  const { data: plans } = await u.supabase.from("membership_plans").select("*").eq("active", true).order("sort_order");
  const eligible = ((plans ?? []) as MembershipPlan[]).filter((p) => audiences.includes(p.audience));
  const current = u.profile.membership_plan;
  const expires = u.profile.membership_expires_at;

  return (
    <AdminFormPage
      backHref={u.back}
      backLabel={u.name}
      title="Membership"
      description={`Assign, change or remove ${u.name}'s membership plan.`}
      icon="loyalty"
      meta={
        current ? (
          <>
            <StatusBadge tone="gold">{current}</StatusBadge>
            {expires && <span>valid until {fmtDate(expires)}</span>}
          </>
        ) : (
          <span>No membership right now</span>
        )
      }
    >
      <ActionForm action={assignMembership.bind(null, id)} submitLabel="Update membership" redirectTo={u.back} cancelHref={u.back}>
        <FormSection title="Plan" hint={`Only active plans for ${{ creator: "creators", brand: "brands", agency: "agencies" }[planAudienceOf(u.profile) ?? "brand"]} and for everyone are listed.`}>
          <div className="field">
            <label htmlFor="plan_id">Plan</label>
            <select id="plan_id" name="plan_id" defaultValue="">
              <option value="">No membership</option>
              {eligible.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} — {fmtAdmin(Number(p.price_inr))} / {p.duration_days} days
                </option>
              ))}
            </select>
            {eligible.length === 0 && (
              <div className="hint">
                No active plans for this role yet — <Link className="link" href="/admin/memberships/new">create one</Link>.
              </div>
            )}
          </div>
          <label className="adm-toggle-row">
            <input type="checkbox" name="grant_credits" defaultChecked />
            <div>
              <b>Also grant the plan&apos;s included credits</b>
              <span>Adds the credits to the user&apos;s balance right away.</span>
            </div>
          </label>
        </FormSection>
      </ActionForm>
    </AdminFormPage>
  );
}
