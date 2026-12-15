import { notFound } from "next/navigation";
import { requireRole } from "@/lib/auth/require-role";
import { getSalesContext } from "@/lib/sales-portal";
import { getLead, getLeads, LEAD_STATUSES, LEAD_STATUS_META } from "@/lib/sales-leads";
import { AdminFormPage, FormSection } from "@/components/admin/AdminFormPage";
import { ActionForm } from "@/components/admin/ActionForm";
import { StatusBadge } from "@/components/admin/AdminUi";
import { deleteLead, setLeadStatus, updateLead } from "@/lib/actions/sales-leads";
import { fmtDate } from "@/lib/format";
import { LeadFields } from "../LeadFields";
import "../../../sales-leads.css";
import { FieldSuggest } from "@/components/ui/FieldSuggest";

export default async function LeadPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const me = await requireRole("sales");
  const ctx = await getSalesContext(me);
  // Checks the lead against the member's clients first, so a purchase already shows as Paid here.
  const { leads, matches } = await getLeads(me.id, new Map(ctx.customers.map((c) => [c.id, c.purchases])));
  const { lead, updates } = await getLead(me.id, id);
  if (!lead) notFound();
  const current = leads.find((l) => l.id === id) ?? lead;
  const match = matches.get(id);
  const meta = LEAD_STATUS_META[current.status];

  return (
    <AdminFormPage
      backHref="/sales/leads"
      backLabel="My Leads"
      title={current.business_name}
      description={`${current.contact_name} · ${current.phone}`}
      icon="flag"
      meta={
        <>
          <StatusBadge tone={meta.tone}>{meta.label}</StatusBadge>
          <span>Added {fmtDate(current.created_at)}</span>
        </>
      }
    >
      {match && (
        <div className="sl-match">
          <b>Matched with your client {match.name}.</b>{" "}
          {match.purchases > 0 ? "They have bought, so this lead is Paid." : "They signed up through your link but haven't bought yet. This lead turns Paid when they do."}
        </div>
      )}

      <FormSection title="Update the status" hint="Write what the client said. Every update is kept in the history below.">
        <ActionForm action={setLeadStatus.bind(null, id)} submitLabel="Update status">
          <div className="input-row">
            <div className="field">
              <label htmlFor="status">Status</label>
              <select id="status" name="status" defaultValue={current.status}>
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
            <textarea id="status_note" name="status_note" rows={3} maxLength={1000} required placeholder="What did the client say?" />
            <FieldSuggest kind="lead_comment" />
          </div>
        </ActionForm>
      </FormSection>

      <FormSection title="History">
        {updates.length === 0 ? (
          <p className="text-sm text-muted">No updates yet.</p>
        ) : (
          <ol className="sl-history">
            {updates.map((u) => (
              <li key={u.id} className={`sl-h-${u.status}`}>
                <div className="sl-h-top">
                  <StatusBadge tone={LEAD_STATUS_META[u.status].tone}>{LEAD_STATUS_META[u.status].label}</StatusBadge>
                  <span className="text-xs text-muted">
                    {fmtDate(u.created_at)}
                    {u.auto ? " · automatic" : ""}
                  </span>
                </div>
                {u.note && <p>{u.note}</p>}
              </li>
            ))}
          </ol>
        )}
      </FormSection>

      <ActionForm action={updateLead.bind(null, id)} submitLabel="Save details">
        <LeadFields lead={current} />
      </ActionForm>

      <FormSection title="Delete this lead" hint="Removes the lead and its history. This can't be undone.">
        <ActionForm action={deleteLead.bind(null, id)} submitLabel="Delete lead" submitClassName="btn btn-secondary btn-sm" confirmMessage={`Delete the lead “${current.business_name}”?`} redirectTo="/sales/leads" />
      </FormSection>
    </AdminFormPage>
  );
}
