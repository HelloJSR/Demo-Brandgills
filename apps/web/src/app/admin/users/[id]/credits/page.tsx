import { AdminFormPage, FormSection } from "@/components/admin/AdminFormPage";
import { ActionForm } from "@/components/admin/ActionForm";
import { adjustCredits } from "../../actions";
import { loadAdminUser } from "../load";

export default async function CreditsAdjustmentPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const u = await loadAdminUser(id);
  return (
    <AdminFormPage
      backHref={u.back}
      backLabel={u.name}
      title="Credits adjustment"
      description="Add or remove platform credits, e.g. goodwill credit after a failed unlock."
      icon="target"
      meta={<span>Current balance {u.profile.credits ?? 0} credits</span>}
    >
      <ActionForm action={adjustCredits.bind(null, id)} submitLabel="Apply to credits" redirectTo={u.back} cancelHref={u.back}>
        <FormSection title="Adjustment">
          <div className="adm-fields-2">
            <div className="field">
              <label htmlFor="direction">Action</label>
              <select id="direction" name="direction" defaultValue="credit">
                <option value="credit">Add credits</option>
                <option value="debit">Remove credits</option>
              </select>
            </div>
            <div className="field">
              <label htmlFor="amount">Credits</label>
              <input id="amount" name="amount" type="number" min="1" step="1" required />
            </div>
          </div>
        </FormSection>
        <FormSection title="Reason" hint="Shown on the user's credit ledger and kept in the audit log.">
          <div className="field">
            <label htmlFor="reason">Reason</label>
            <input id="reason" name="reason" placeholder="e.g. Goodwill credit for a failed unlock" required />
          </div>
        </FormSection>
      </ActionForm>
    </AdminFormPage>
  );
}
