import { AdminFormPage } from "@/components/admin/AdminFormPage";
import { ActionForm } from "@/components/admin/ActionForm";
import { PackageFields } from "../../fields";
import { saveCreditPackage } from "../../actions";

export default function NewCreditPackagePage() {
  return (
    <AdminFormPage
      backHref="/admin/pricing"
      backLabel="Credits & Commission"
      title="New credit package"
      description="Users buy credits in packages; credits pay for unlocks and other gated actions."
      icon="target"
    >
      <ActionForm action={saveCreditPackage.bind(null, null)} submitLabel="Create package" redirectTo="/admin/pricing" cancelHref="/admin/pricing">
        <PackageFields />
      </ActionForm>
    </AdminFormPage>
  );
}
