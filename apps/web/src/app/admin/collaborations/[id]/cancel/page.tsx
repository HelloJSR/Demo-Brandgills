import { notFound } from "next/navigation";
import { AdminFormPage, FormSection } from "@/components/admin/AdminFormPage";
import { ActionForm } from "@/components/admin/ActionForm";
import { cancelCollaboration } from "../../actions";
import { loadAdminCollab } from "../load";
import { AiTextarea } from "@/components/ai/AiTextarea";
import { getAdminMoney } from "@/lib/admin/money";

export default async function CancelCollaborationPage({ params }: { params: Promise<{ id: string }> }) {
  const { fmtAdmin } = await getAdminMoney();
  const { id } = await params;
  const x = await loadAdminCollab(id);
  if (x.closed) notFound();
  return (
    <AdminFormPage
      backHref={x.back}
      backLabel="Collaboration"
      title="Cancel collaboration"
      description="Both parties are notified and the chat is locked."
      icon="close"
      meta={<span>{x.title}</span>}
    >
      <ActionForm
        action={cancelCollaboration.bind(null, id)}
        submitLabel="Cancel collaboration"
        confirmMessage="Cancel this collaboration? Both parties will be notified and the chat will be locked."
        redirectTo={x.back}
        cancelHref={x.back}
      >
        <FormSection title="Reason" hint="Sent to both parties.">
          <div className="field">
            <label htmlFor="reason">Reason</label>
            <AiTextarea id="reason" suggest="admin_collab" name="reason" rows={4} placeholder="e.g. Cancelled at the brand's request after a missed deadline." />
          </div>
        </FormSection>
        {x.escrowHeld && (
          <FormSection title="Secured funds">
            <label className="adm-toggle-row">
              <input type="checkbox" name="refund_escrow" defaultChecked />
              <div>
                <b>Refund {fmtAdmin(x.amount)} of secured funds to the brand</b>
                <span>Untick only if the money is being handled another way.</span>
              </div>
            </label>
          </FormSection>
        )}
      </ActionForm>
    </AdminFormPage>
  );
}
