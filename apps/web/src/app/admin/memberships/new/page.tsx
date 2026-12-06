import { AdminFormPage } from "@/components/admin/AdminFormPage";
import { ActionForm } from "@/components/admin/ActionForm";
import { PlanFields } from "../fields";
import { saveMembershipPlan } from "../actions";

// ?for=creator / ?for=brand (from the Creators or Brands / Agencies sub-menu) ticks that audience.
export default async function NewMembershipPlanPage({ searchParams }: { searchParams: Promise<{ for?: string }> }) {
  const who = (await searchParams).for;
  const audience = who === "creator" ? "creator" : who === "brand" ? "brand,agency" : undefined;
  const back = who === "creator" ? "/admin/memberships/creators" : who === "brand" ? "/admin/memberships/brands" : "/admin/memberships";
  return (
    <AdminFormPage
      backHref={back}
      backLabel="Membership Plans"
      title="New membership plan"
      description="Plans appear on the Wallet page of the audience you choose."
      icon="loyalty"
    >
      <div className="pa-steps" aria-label="Steps">
        <span className="active">
          <b>1</b> Plan details
        </span>
        <i />
        <span>
          <b>2</b> What members get (screens, actions, credits)
        </span>
      </div>
      <ActionForm action={saveMembershipPlan.bind(null, null)} submitLabel="Create plan & choose access →" cancelHref={back}>
        <PlanFields audience={audience} />
      </ActionForm>
    </AdminFormPage>
  );
}
