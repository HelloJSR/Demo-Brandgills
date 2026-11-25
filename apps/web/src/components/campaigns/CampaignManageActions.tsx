"use client";

import { useActionState, useState, useTransition } from "react";
import Link from "next/link";
import { Icon } from "@/components/icons/Icon";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { closeCampaign, deleteCampaign, setCampaignArchived, setCampaignPaused, startCampaignDuplicate, type ActionState } from "@/lib/actions/campaigns";

const PAUSABLE = ["published", "applications_open", "creator_selection"];
const ENDED = ["completed", "cancelled", "archived"];

/** Brand campaign detail header: report, duplicate, pause / resume, close, archive / restore, delete. */
export function CampaignManageActions({ campaignId, status, archived, canArchive }: { campaignId: string; status: string; archived: boolean; canArchive: boolean }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(() => setCampaignArchived(campaignId, !archived), undefined);
  const [dupState, dupAction, dupPending] = useActionState<ActionState, FormData>(startCampaignDuplicate.bind(null, campaignId), undefined);
  const [msg, setMsg] = useState<ActionState>(undefined);
  const [busy, start] = useTransition();
  const [confirm, confirmEl] = useConfirm();

  const run = (fn: () => Promise<ActionState>) =>
    start(async () => {
      setMsg(undefined);
      setMsg(await fn());
    });

  const pause = async () => {
    if (await confirm({ title: "Pause this campaign?", message: "Creators won't see it and can't apply until you resume it. Running collaborations carry on as normal.", confirmLabel: "Pause campaign", icon: "pause" })) run(() => setCampaignPaused(campaignId, true));
  };
  const close = async () => {
    if (
      await confirm({
        title: "Close this campaign?",
        message: "The brief ends and no one can apply any more. Collaborations already running carry on as normal. Any secured budget not used by a collaboration goes back to your wallet. This can't be undone.",
        confirmLabel: "Close campaign",
        tone: "danger",
        icon: "stopCircle",
      })
    )
      run(() => closeCampaign(campaignId));
  };
  const remove = async () => {
    if (
      await confirm({
        title: "Delete this campaign?",
        message: "The campaign and its applications are removed for good. Any secured budget goes back to your wallet. A campaign that already has collaborations can't be deleted: close it instead.",
        confirmLabel: "Delete campaign",
        tone: "danger",
        icon: "trash",
      })
    )
      run(() => deleteCampaign(campaignId));
  };

  const shown = msg ?? state;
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
      {PAUSABLE.includes(status) && (
        <button type="button" className="btn btn-secondary" disabled={busy} onClick={pause}>
          <Icon name="pause" size={15} /> Pause
        </button>
      )}
      {status === "paused" && (
        <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => run(() => setCampaignPaused(campaignId, false))}>
          <Icon name="play" size={15} /> Resume
        </button>
      )}
      {!ENDED.includes(status) && status !== "draft" && (
        <button type="button" className="btn btn-secondary" disabled={busy} onClick={close}>
          <Icon name="stopCircle" size={15} /> Close campaign
        </button>
      )}
      {(archived || canArchive) && (
        <form action={action}>
          <button type="submit" className="btn btn-secondary" disabled={pending}>
            <Icon name={archived ? "refresh" : "archive"} size={15} /> {pending ? "…" : archived ? "Restore" : "Archive"}
          </button>
        </form>
      )}
      <button type="button" className="btn btn-secondary cm-danger" disabled={busy} onClick={remove}>
        <Icon name="trash" size={15} /> Delete
      </button>
      {dupState?.error && <span className="cm-msg err">{dupState.error}</span>}
      {shown?.error && <span className="cm-msg err">{shown.error}</span>}
      {shown?.success && <span className="cm-msg">{shown.success}</span>}
      {confirmEl}
    </div>
  );
}
