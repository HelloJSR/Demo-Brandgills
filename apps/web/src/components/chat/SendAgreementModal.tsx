"use client";

import { useActionState, useEffect, useState } from "react";
import { sendAgreement, type ActionState } from "@/lib/actions/collaboration";
import { Icon } from "@/components/icons/Icon";
import { fmtCurrencyLocalized } from "@/lib/currency";
import { FOLLOWER_TIERS, EXECUTION_MODES } from "@brandgills/shared";
import type { ChatCampaignBrief, ChatAgreementSummary } from "@/lib/chat-data";

const FOLLOWER_LABEL = Object.fromEntries(FOLLOWER_TIERS.map((t) => [t.value, t.label]));
const EXECUTION_LABEL = Object.fromEntries(EXECUTION_MODES.map((m) => [m.value, m.label]));

export function SendAgreementModal({
  collaborationId,
  brandName,
  creatorName,
  campaignTitle,
  campaignBrief,
  agreement,
  country,
  onClose,
}: {
  collaborationId: string;
  brandName: string;
  creatorName: string;
  campaignTitle: string | null;
  campaignBrief: ChatCampaignBrief | null;
  agreement: ChatAgreementSummary | null;
  country: string | null;
  onClose: () => void;
}) {
  const [state, formAction, pending] = useActionState<ActionState, FormData>(sendAgreement, undefined);
  const [additionalTerms, setAdditionalTerms] = useState(agreement?.additionalTerms ?? "");

  useEffect(() => {
    if (state !== undefined && !state.error) onClose();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  const amount = agreement?.amount ?? null;
  const deliverables = agreement?.deliverablesText || campaignBrief?.deliverablesSummary;
  const wasSentBefore = !!agreement?.sentAt;

  return (
    <div className="agr-modal-backdrop" onClick={onClose}>
      <div className="agr-modal" onClick={(e) => e.stopPropagation()}>
        <button type="button" className="agr-modal-close" onClick={onClose} aria-label="Close">
          <Icon name="close" size={16} />
        </button>

        <div className="agr-modal-body">
          <div className="agr-doc-brand">BrandGills · Creator Commerce</div>
          <div className="agr-doc-title">
            <div>
              <h2>Content Collaboration Agreement</h2>
              <div className="text-sm text-muted">{campaignTitle || "Custom Collaboration"}</div>
            </div>
            <div className="agr-doc-ref">
              Parties
              <b>
                {brandName} × {creatorName}
              </b>
            </div>
          </div>

          {state?.error && <div className="auth-error mb-16">{state.error}</div>}

          <div className="agr-section">
            <div className="agr-section-num">01</div>
            <div className="agr-section-body">
              <h3>Scope of Work</h3>
              <div className="agr-section-tag">Locked · from the campaign brief</div>
              <p>
                This agreement is entered into between {brandName} (&ldquo;Brand&rdquo;) and {creatorName} (&ldquo;Creator&rdquo;) for the creation and
                publication of sponsored content{campaignTitle ? ` for the ${campaignTitle} campaign` : ""}
                {campaignBrief?.platforms.length ? ` on ${campaignBrief.platforms.join(", ")}` : ""}.
              </p>
              {campaignBrief && (
                <div className="agr-modal-facts">
                  {campaignBrief.followerTier && (
                    <span>
                      <Icon name="users" size={11} /> {FOLLOWER_LABEL[campaignBrief.followerTier] ?? campaignBrief.followerTier}
                    </span>
                  )}
                  {campaignBrief.executionMode && (
                    <span>
                      <Icon name="target" size={11} /> {EXECUTION_LABEL[campaignBrief.executionMode] ?? campaignBrief.executionMode}
                    </span>
                  )}
                  {campaignBrief.location && (
                    <span>
                      <Icon name="globe" size={11} /> {campaignBrief.location}
                    </span>
                  )}
                </div>
              )}
            </div>
          </div>

          <div className="agr-section">
            <div className="agr-section-num">02</div>
            <div className="agr-section-body">
              <h3>Deliverables</h3>
              <div className="agr-section-tag">Locked · from the campaign brief</div>
              <p>{deliverables || "Deliverables to be confirmed between both parties."}</p>
            </div>
          </div>

          <div className="agr-section">
            <div className="agr-section-num">03</div>
            <div className="agr-section-body">
              <h3>Payment Terms</h3>
              <div className="agr-section-tag">Locked</div>
              <p>
                Total fee: <b>{amount != null ? fmtCurrencyLocalized(amount, country) : "TBD"}</b>, held in BrandGills escrow and released through the
                platform&apos;s secure payout on approval.
                {agreement?.paymentTerms ? ` ${agreement.paymentTerms}` : ""}
              </p>
            </div>
          </div>

          <div className="agr-section">
            <div className="agr-section-num">04</div>
            <div className="agr-section-body">
              <h3>Content Usage Rights</h3>
              <div className="agr-section-tag">Locked</div>
              <p>{agreement?.usageRights || "Usage rights to be confirmed between both parties before content goes live."}</p>
            </div>
          </div>

          <div className="agr-section">
            <div className="agr-section-num">05</div>
            <div className="agr-section-body">
              <h3>Additional Terms &amp; Conditions</h3>
              <div className="agr-section-tag editable">Editable · your own clauses, added on top</div>
              <p style={{ marginBottom: 8 }}>
                Add anything specific to this collaboration — usage restrictions, exclusivity, revision rounds, etc. This is appended to the agreement;
                it never replaces the scope or terms above.
              </p>
              <textarea
                name="additional_terms"
                form="send-agreement-form"
                rows={4}
                placeholder="e.g. Two rounds of revisions included. Content must not mention competitor brands."
                value={additionalTerms}
                onChange={(e) => setAdditionalTerms(e.target.value)}
              />
            </div>
          </div>

          <div className="agr-section" style={{ borderBottom: 0, marginBottom: 0, paddingBottom: 0 }}>
            <div className="agr-section-num">06</div>
            <div className="agr-section-body">
              <h3>Compliance &amp; Cancellation</h3>
              <div className="agr-section-tag">BrandGills standard terms · fixed for every agreement</div>
              <p>
                All sponsored content must carry clear disclosure (e.g. #Ad or Paid Partnership) in line with applicable advertising standards. The
                Creator retains ownership of the underlying account and content; the Brand receives the usage rights defined above and no broader
                license.
              </p>
              <p>
                Either party may cancel before content is delivered with written notice through the platform; funds already escrowed are refunded to
                the Brand only if no approved deliverable has been submitted. Either party may raise a dispute through BrandGills support if the agreed
                terms are not met, and BrandGills&apos; determination on escrow release is final.
              </p>
              <p style={{ marginBottom: 0 }}>
                This agreement is governed by the BrandGills Platform Terms of Service, which take precedence over any conflicting term above.
              </p>
            </div>
          </div>
        </div>

        <form id="send-agreement-form" action={formAction} className="agr-modal-footer">
          <input type="hidden" name="collaboration_id" value={collaborationId} />
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn-gold" disabled={pending}>
            <Icon name="send" size={14} /> {pending ? "Sending…" : wasSentBefore ? "Resend Agreement" : "Send Agreement"}
          </button>
        </form>
      </div>
    </div>
  );
}
