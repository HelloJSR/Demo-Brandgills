"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { Icon } from "@/components/icons/Icon";
import { inviteCreatorToCampaign } from "@/lib/actions/campaigns";
import type { InviteCampaignOption } from "@/lib/campaign-invite-data";

/** Brand, in a chat: invite the same creator to another of its campaigns. */
export function ChatCampaignInvite({ creatorId, creatorName, campaigns }: { creatorId: string; creatorName: string; campaigns: InviteCampaignOption[] }) {
  const [open, setOpen] = useState(false);
  const [campaignId, setCampaignId] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<{ title: string; collaborationId: string } | null>(null);
  const [pending, startTransition] = useTransition();
  const options = campaigns.filter((c) => c.id !== sentTo?.collaborationId);

  if (!open) {
    return (
      <div className="chat-offer-toggle">
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() => {
            setOpen(true);
            setError(null);
          }}
        >
          <Icon name="campaigns" size={13} /> Invite to Another Campaign
        </button>
      </div>
    );
  }

  const send = () => {
    if (!campaignId) return setError("Choose a campaign first.");
    const picked = campaigns.find((c) => c.id === campaignId);
    setError(null);
    startTransition(async () => {
      try {
        const result = await inviteCreatorToCampaign(campaignId, creatorId);
        if ("error" in result) return setError(result.error);
        setSentTo({ title: picked?.title ?? "the campaign", collaborationId: result.collaborationId });
        setCampaignId("");
      } catch {
        setError("Couldn't send the invitation. Check your connection and try again.");
      }
    });
  };

  return (
    <div className="chat-offer-form">
      <div className="fw-600 text-sm">Invite {creatorName} to another campaign</div>
      {sentTo && (
        <div className="alert-banner success">
          Invitation for &ldquo;{sentTo.title}&rdquo; sent. {creatorName} can accept, decline or send a counter offer.{" "}
          <Link href={`/brand/chat/${sentTo.collaborationId}`}>Open its chat</Link>
        </div>
      )}
      {error && <div className="auth-error">{error}</div>}
      {options.length === 0 ? (
        <p className="text-sm text-muted" style={{ margin: 0 }}>
          {creatorName} is already part of all your live campaigns. Post a new campaign to invite them again.
        </p>
      ) : (
        <div className="field" style={{ margin: 0 }}>
          <label htmlFor="invite_campaign">Campaign</label>
          <select id="invite_campaign" value={campaignId} onChange={(e) => setCampaignId(e.target.value)}>
            <option value="">Choose one of your campaigns</option>
            {options.map((c) => (
              <option key={c.id} value={c.id}>
                {c.title} · {c.typeLabel}
              </option>
            ))}
          </select>
          <div className="hint">The creator gets this campaign&apos;s offer, deliverables and deadline, and a new chat opens for it.</div>
        </div>
      )}
      <div className="chat-offer-form-actions">
        <div className="chat-offer-form-actions-end">
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setOpen(false)}>
            {sentTo ? "Close" : "Cancel"}
          </button>
          {options.length > 0 && (
            <button type="button" className="btn btn-gold btn-sm" onClick={send} disabled={pending}>
              <Icon name="send" size={13} /> {pending ? "Sending…" : "Send Invite"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
