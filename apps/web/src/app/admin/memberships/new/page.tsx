import { AdminFormPage } from "@/components/admin/AdminFormPage";
import { ActionForm } from "@/components/admin/ActionForm";
import { PlanFields } from "../fields";
import { saveMembershipPlan } from "../actions";

export default function NewMembershipPlanPage() {
  return (
    <AdminFormPage
      backHref="/admin/memberships"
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
      <ActionForm action={saveMembershipPlan.bind(null, null)} submitLabel="Create plan & choose access →" cancelHref="/admin/memberships">
        <PlanFields />
      </ActionForm>
    </AdminFormPage>
  );
}
