import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import Link from "next/link";
import { Icon } from "@/components/icons/Icon";
import { AdminFormPage } from "@/components/admin/AdminFormPage";
import { ActionForm } from "@/components/admin/ActionForm";
import { StatusBadge } from "@/components/admin/AdminUi";
import { isUuid } from "@/lib/admin/data";
import { fmtAdmin } from "@/lib/format";
import type { MembershipPlan } from "@brandgills/shared";
import { PlanFields } from "../fields";
import { audienceLabel } from "@/lib/plan-audience";
import { perLabel } from "@/lib/plan-period";
import { deleteMembershipPlanFromEdit, saveMembershipPlan } from "../actions";
import { nowMs } from "@/lib/format";

export default async function EditMembershipPlanPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const supabase = await createClient();
  const { data } = await supabase.from("membership_plans").select("*").eq("id", id).maybeSingle();
  if (!data) notFound();
  const plan = data as MembershipPlan;
  const { count: members } = await supabase.from("profiles").select("id", { count: "exact", head: true }).eq("membership_plan", plan.name).gt("membership_expires_at", new Date(nowMs()).toISOString());
  const onPlan = members ?? 0;

  return (
    <AdminFormPage
      backHref="/admin/memberships"
      backLabel="Membership Plans"
      title={`Edit “${plan.name}”`}
      description="Changes apply to new activations. Current members keep what they bought until it expires."
      icon="loyalty"
      meta={
        <>
          <StatusBadge tone={plan.active ? "success" : "neutral"}>{plan.active ? "Active" : "Inactive"}</StatusBadge>
          <span>
            {audienceLabel(plan.audience)} · {fmtAdmin(Number(plan.price_inr))} / {perLabel(plan.duration_days)}
          </span>
        </>
      }
    >
      <div className="aud-tabs" role="tablist" style={{ margin: "-4px 0 18px" }}>
        <Link href={`/admin/memberships/${plan.id}`} className="aud-tab active" role="tab" aria-selected="true">
          <Icon name="edit" size={14} /> Plan details
        </Link>
        <Link href={`/admin/memberships/${plan.id}/access`} className="aud-tab" role="tab" aria-selected="false">
          <Icon name="lock" size={14} /> Access &amp; credits
        </Link>
        <Link href={`/admin/memberships/${plan.id}/trial`} className="aud-tab" role="tab" aria-selected="false">
          <Icon name="clock" size={14} /> Trial access
        </Link>
      </div>
      <ActionForm action={saveMembershipPlan.bind(null, plan.id)} submitLabel="Save changes" redirectTo="/admin/memberships" cancelHref="/admin/memberships">
        <PlanFields plan={plan} />
      </ActionForm>

      <section className="adm-danger-zone">
        <div>
          <h4>Delete this plan</h4>
          <p>
            {onPlan > 0
              ? `${onPlan.toLocaleString("en-US")} member${onPlan === 1 ? " is" : "s are"} on this plan right now, so it can't be deleted. Hide it instead from the plans list: they keep it until it expires and nobody new can buy it.`
              : "Nobody is on this plan right now, so it can be deleted. Past purchases keep the plan name in the reports."}
          </p>
        </div>
        {onPlan > 0 ? (
          <button type="button" className="btn btn-secondary btn-sm" disabled>
            <Icon name="lock" size={12} /> Delete plan
          </button>
        ) : (
          <ActionForm action={deleteMembershipPlanFromEdit.bind(null, plan.id)} submitLabel="Delete plan" pendingLabel="Deleting…" submitClassName="btn btn-secondary btn-sm adm-del" confirmMessage={`Delete "${plan.name}" for good? Past purchases keep their plan name in the reports.`} inline />
        )}
      </section>
    </AdminFormPage>
  );
}
