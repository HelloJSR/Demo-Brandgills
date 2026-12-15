import { requireRole } from "@/lib/auth/require-role";
import { AdminFormPage, FormSection } from "@/components/admin/AdminFormPage";
import { ActionForm } from "@/components/admin/ActionForm";
import { createLead } from "@/lib/actions/sales-leads";
import { LEAD_STATUSES, LEAD_STATUS_META } from "@/lib/sales-leads";
import { LeadFields } from "../LeadFields";
import { FieldSuggest } from "@/components/ui/FieldSuggest";

export default async function NewLeadPage() {
  const me = await requireRole("sales");
  return (
    <AdminFormPage backHref="/sales/leads" backLabel="My Leads" title="Add a lead" description="Save the client's details and where the conversation stands. You can update the status any time." icon="plus">
      <ActionForm action={createLead} submitLabel="Save lead" redirectTo="/sales/leads" cancelHref="/sales/leads">
        <LeadFields defaultCountry={me.country ?? ""} />
        <FormSection title="Status" hint="If this client later signs up through your link and buys, the lead turns Paid on its own.">
          <div className="input-row">
            <div className="field">
              <label htmlFor="status">Status</label>
              <select id="status" name="status" defaultValue="interested">
                {LEAD_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {LEAD_STATUS_META[s].label}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="field">
            <label htmlFor="status_note">Comment</label>
            <textarea id="status_note" name="status_note" rows={3} maxLength={1000} placeholder="What did the client say?" />
            <FieldSuggest kind="lead_comment" />
          </div>
        </FormSection>
      </ActionForm>
    </AdminFormPage>
  );
}
