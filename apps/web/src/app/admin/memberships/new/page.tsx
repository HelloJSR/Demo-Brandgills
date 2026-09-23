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
      <ActionForm action={saveMembershipPlan.bind(null, null)} submitLabel="Create plan" redirectTo="/admin/memberships" cancelHref="/admin/memberships">
        <PlanFields />
      </ActionForm>
    </AdminFormPage>
  );
}
