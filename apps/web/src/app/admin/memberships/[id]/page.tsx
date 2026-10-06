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
import { AUDIENCE_LABEL, PlanFields } from "../fields";
import { saveMembershipPlan } from "../actions";

export default async function EditMembershipPlanPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const supabase = await createClient();
  const { data } = await supabase.from("membership_plans").select("*").eq("id", id).maybeSingle();
  if (!data) notFound();
  const plan = data as MembershipPlan;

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
            {AUDIENCE_LABEL[plan.audience]} · {fmtAdmin(Number(plan.price_inr))} / {plan.duration_days} days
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
      </div>
      <ActionForm action={saveMembershipPlan.bind(null, plan.id)} submitLabel="Save changes" redirectTo="/admin/memberships" cancelHref="/admin/memberships">
        <PlanFields plan={plan} />
      </ActionForm>
    </AdminFormPage>
  );
}
