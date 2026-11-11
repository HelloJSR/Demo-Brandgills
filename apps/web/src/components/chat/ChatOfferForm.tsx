"use client";

import { useActionState, useEffect, useState } from "react";
import { sendChatOffer, type ActionState } from "@/lib/actions/collaboration";
import { Icon } from "@/components/icons/Icon";
import { fmtCurrencyLocalized, inrToLocal } from "@/lib/currency";
import { FOLLOWER_TIERS, EXECUTION_MODES } from "@brandgills/shared";
import type { ChatCampaignBrief } from "@/lib/chat-data";

const FOLLOWER_LABEL = Object.fromEntries(FOLLOWER_TIERS.map((t) => [t.value, t.label]));
const EXECUTION_LABEL = Object.fromEntries(EXECUTION_MODES.map((m) => [m.value, m.label]));

export function ChatOfferForm({
  collaborationId,
  currencySymbol,
  campaignBrief,
  suggestedAmount,
  suggestedDeadline,
  country,
  label = "Make an Offer",
}: {
  collaborationId: string;
  currencySymbol: string;
  campaignBrief: ChatCampaignBrief | null;
  suggestedAmount: number | null;
  suggestedDeadline: string | null;
  country: string | null;
  label?: string;
}) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState<ActionState, FormData>(sendChatOffer, undefined);

  const perCreatorBudget = campaignBrief?.budget ? Math.round(campaignBrief.budget / Math.max(1, campaignBrief.creatorSlots)) : null;
  // Stored in INR; the offer is typed in the viewer's own currency.
  const suggestedInr = suggestedAmount ?? perCreatorBudget ?? null;
  const defaultAmount = suggestedInr ? inrToLocal(suggestedInr, country) : null;
  const defaultDeadline = suggestedDeadline ?? "";
  const defaultDeliverables = campaignBrief?.deliverablesSummary ?? "";

  const [amount, setAmount] = useState(defaultAmount ? String(defaultAmount) : "");
  const [deadline, setDeadline] = useState(defaultDeadline);
  const [deliverables, setDeliverables] = useState(defaultDeliverables);

  useEffect(() => {
    if (state !== undefined && !state.error) setOpen(false);
  }, [state]);

  function resetToCampaignDefaults() {
    setAmount(defaultAmount ? String(defaultAmount) : "");
    setDeadline(defaultDeadline);
    setDeliverables(defaultDeliverables);
  }

  if (!open) {
    return (
      <div className="chat-offer-toggle">
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() => {
            resetToCampaignDefaults();
            setOpen(true);
          }}
        >
          <Icon name="send" size={13} /> {label}
        </button>
      </div>
    );
  }

  return (
    <form action={formAction} className="chat-offer-form">
      <input type="hidden" name="collaboration_id" value={collaborationId} />
      {state?.error && <div className="auth-error">{state.error}</div>}

      {campaignBrief && (
        <div className="offer-campaign-brief">
          <div className="offer-campaign-brief-header">
            <Icon name="campaigns" size={13} />
            <span>From the campaign brief — {campaignBrief.title}</span>
          </div>
          <div className="offer-campaign-brief-tags">
            {campaignBrief.platforms.map((p) => (
              <span className="badge-platform" key={p}>
                {p}
              </span>
            ))}
            {campaignBrief.followerTier && <span className="badge badge-neutral">{FOLLOWER_LABEL[campaignBrief.followerTier] ?? campaignBrief.followerTier}</span>}
            {campaignBrief.executionMode && <span className="badge badge-neutral">{EXECUTION_LABEL[campaignBrief.executionMode] ?? campaignBrief.executionMode}</span>}
          </div>
          <div className="offer-campaign-brief-rows">
            {campaignBrief.budget != null && (
              <div>
                <span>Brief Budget</span>
                <b>{fmtCurrencyLocalized(perCreatorBudget, country)} / creator</b>
              </div>
            )}
            {campaignBrief.location && (
              <div>
                <span>Location</span>
                <b>{campaignBrief.location}</b>
              </div>
            )}
          </div>
        </div>
      )}

      <div className="chat-offer-form-row">
        <div className="field">
          <label htmlFor="offer-amount">Budget ({currencySymbol.trim()})</label>
          <input
            id="offer-amount"
            name="amount"
            type="number"
            min="1"
            required
            placeholder="e.g. 15000"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor="offer-deadline">Deadline</label>
          <input id="offer-deadline" name="deadline" type="date" value={deadline ?? ""} onChange={(e) => setDeadline(e.target.value)} />
        </div>
      </div>
      <div className="field">
        <label htmlFor="offer-deliverables">Deliverables</label>
        <input
          id="offer-deliverables"
          name="deliverables"
          type="text"
          required
          placeholder="e.g. 1 Reel + 3 Story mentions"
          value={deliverables}
          onChange={(e) => setDeliverables(e.target.value)}
        />
        {campaignBrief?.deliverablesSummary && deliverables !== campaignBrief.deliverablesSummary && (
          <div className="hint">
            Brief asks for:{" "}
            <button type="button" className="offer-use-brief-link" onClick={() => setDeliverables(campaignBrief.deliverablesSummary!)}>
              {campaignBrief.deliverablesSummary}
            </button>
          </div>
        )}
      </div>
      <div className="chat-offer-form-actions">
        {campaignBrief && (
          <button type="button" className="btn btn-secondary btn-sm" onClick={resetToCampaignDefaults} title="Reset to the campaign brief's terms">
            <Icon name="refresh" size={12} /> Use Brief Defaults
          </button>
        )}
        <div className="chat-offer-form-actions-end">
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setOpen(false)}>
            Cancel
          </button>
          <button type="submit" className="btn btn-gold btn-sm" disabled={pending}>
            {pending ? "Sending…" : "Send Offer"}
          </button>
        </div>
      </div>
    </form>
  );
}
