import { notFound } from "next/navigation";
import { AdminFormPage, FormSection } from "@/components/admin/AdminFormPage";
import { ActionForm } from "@/components/admin/ActionForm";
import { adminReleasePayout } from "../../actions";
import { loadAdminCollab } from "../load";
import { AiTextarea } from "@/components/ai/AiTextarea";
import { getAdminMoney } from "@/lib/admin/money";

export default async function ReleasePayoutPage({ params }: { params: Promise<{ id: string }> }) {
  const { fmtAdmin } = await getAdminMoney();
  const { id } = await params;
  const x = await loadAdminCollab(id);
  if (!x.escrowHeld) notFound();
  return (
    <AdminFormPage
      backHref={x.back}
      backLabel="Collaboration"
      title="Release payout (dispute)"
      description="Pays the creator from the secured funds and marks the collaboration complete. This can't be undone."
      icon="wallet"
      meta={<span>{x.title}</span>}
    >
      <ActionForm
        action={adminReleasePayout.bind(null, id)}
        submitLabel="Release payout"
        confirmMessage="Release this payout to the creator? This can't be undone."
        redirectTo={x.back}
        cancelHref={x.back}
      >
        <FormSection title="Payout">
          <div className="adm-summary-rows">
            <div>
              <span>Funds secured</span>
              <b>{fmtAdmin(x.amount)}</b>
            </div>
            <div>
              <span>Platform fee ({x.pct}%)</span>
              <b>− {fmtAdmin(x.fee)}</b>
            </div>
            <div>
              <span>Paid to the creator</span>
              <b>{fmtAdmin(x.amount - x.fee)}</b>
            </div>
          </div>
        </FormSection>
        <FormSection title="Note" hint="Shown to the brand.">
          <div className="field">
            <label htmlFor="note">Why is BrandGills releasing this?</label>
            <AiTextarea id="note" suggest="admin_collab" name="note" rows={4} placeholder="e.g. Deliverables were posted and the brand didn't respond within 7 days." />
          </div>
        </FormSection>
      </ActionForm>
    </AdminFormPage>
  );
}
