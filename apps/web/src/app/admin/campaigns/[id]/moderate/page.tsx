import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { AdminFormPage, FormSection } from "@/components/admin/AdminFormPage";
import { ActionForm } from "@/components/admin/ActionForm";
import { StatusBadge } from "@/components/admin/AdminUi";
import { humanize, isUuid } from "@/lib/admin/data";
import { CAMPAIGN_STATUS_TONE } from "@/lib/admin/status";
import { fmtAdmin, ADMIN_CURRENCY_CODE } from "@/lib/format";
import { adminDeleteCampaign, setCampaignStatus } from "../../actions";
import { AiTextarea } from "@/components/ai/AiTextarea";

export default async function ModerateCampaignPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const supabase = await createClient();
  const { data: campaign } = await supabase.from("campaigns").select("id, title, status, budget").eq("id", id).maybeSingle();
  if (!campaign) notFound();
  const back = `/admin/campaigns/${id}`;

  return (
    <AdminFormPage
      backHref={back}
      backLabel="Campaign"
      title="Moderate campaign"
      description={campaign.title}
      icon="flag"
      meta={
        <>
          <StatusBadge tone={CAMPAIGN_STATUS_TONE[campaign.status] ?? "neutral"}>{humanize(campaign.status)}</StatusBadge>
          <span>Budget {fmtAdmin(Number(campaign.budget ?? 0))}</span>
        </>
      }
    >
      <ActionForm
        action={setCampaignStatus.bind(null, id)}
        submitLabel="Apply"
        confirmMessage="Change this campaign's status? The brand will be notified."
        redirectTo={back}
        cancelHref={back}
      >
        <FormSection title="New status">
          <div className="field">
            <label htmlFor="status">Set status</label>
            <select id="status" name="status" defaultValue="" required>
              <option value="" disabled>
                Choose…
              </option>
              <option value="published">Re-publish</option>
              <option value="paused">Pause (hide from creators)</option>
              <option value="draft">Unpublish (back to draft)</option>
              <option value="cancelled">Cancel campaign</option>
              <option value="archived">Archive</option>
            </select>
          </div>
        </FormSection>
        <FormSection title="Reason" hint="Sent to the brand. Required when cancelling or unpublishing.">
          <div className="field">
            <label htmlFor="reason">Reason</label>
            <AiTextarea id="reason" suggest="moderate_reason" name="reason" rows={4} placeholder="e.g. The brief breaks the content guidelines (§3)." />
          </div>
        </FormSection>
        <FormSection title="Refund" hint={`Optional — up to the campaign budget (${fmtAdmin(Number(campaign.budget ?? 0))}).`}>
          <div className="field" style={{ maxWidth: 280 }}>
            <label htmlFor="refund_amount">Refund to brand wallet ({ADMIN_CURRENCY_CODE})</label>
            <input id="refund_amount" name="refund_amount" type="number" min="0" step="0.01" placeholder="0" />
          </div>
        </FormSection>
      </ActionForm>
      <div style={{ height: 16 }} />
      <ActionForm
        action={adminDeleteCampaign.bind(null, id)}
        submitLabel="Delete campaign"
        submitClassName="btn btn-secondary"
        confirmMessage="Delete this campaign for good? Its applications are removed and any unused secured budget goes back to the brand's wallet. The brand is notified."
      >
        <FormSection title="Delete campaign" hint="Only for a campaign with no collaborations. Otherwise cancel or archive it above.">
          <div className="field">
            <label htmlFor="del_reason">Reason (sent to the brand)</label>
            <AiTextarea id="del_reason" suggest="moderate_reason" name="reason" rows={3} placeholder="e.g. Duplicate brief posted by mistake." />
          </div>
        </FormSection>
      </ActionForm>
    </AdminFormPage>
  );
}
