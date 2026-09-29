"use client";

import { useActionState } from "react";
import Link from "next/link";
import { Icon } from "@/components/icons/Icon";
import { setCampaignArchived, startCampaignDuplicate, type ActionState } from "@/lib/actions/campaigns";

/** Brand campaign detail header: report, duplicate, archive / restore. */
export function CampaignManageActions({ campaignId, archived, canArchive }: { campaignId: string; archived: boolean; canArchive: boolean }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(() => setCampaignArchived(campaignId, !archived), undefined);
  const [dupState, dupAction, dupPending] = useActionState<ActionState, FormData>(startCampaignDuplicate.bind(null, campaignId), undefined);
  return (
    <div className="cm-actions">
      <Link href={`/brand/campaigns/${campaignId}/report`} className="btn btn-secondary">
        <Icon name="reports" size={15} /> Performance report
      </Link>
      <form action={dupAction}>
        <button type="submit" className="btn btn-secondary" disabled={dupPending}>
          <Icon name="copy" size={15} /> {dupPending ? "Opening…" : "Duplicate"}
        </button>
      </form>
      {(archived || canArchive) && (
        <form action={action}>
          <button type="submit" className="btn btn-secondary" disabled={pending}>
            <Icon name={archived ? "refresh" : "archive"} size={15} /> {pending ? "…" : archived ? "Restore" : "Archive"}
          </button>
        </form>
      )}
      {dupState?.error && <span className="cm-msg err">{dupState.error}</span>}
      {state?.error && <span className="cm-msg err">{state.error}</span>}
      {state?.success && <span className="cm-msg">{state.success}</span>}
    </div>
  );
}
