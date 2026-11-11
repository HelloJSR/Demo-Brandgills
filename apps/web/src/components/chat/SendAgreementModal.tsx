"use client";

import { useActionState, useEffect, useRef, useState, type FormEvent } from "react";
import { sendAgreement, type ActionState } from "@/lib/actions/collaboration";
import { SignaturePad } from "@/components/agreements/SignaturePad";
import { Icon } from "@/components/icons/Icon";
import { FOLLOWER_TIERS, EXECUTION_MODES } from "@brandgills/shared";
import type { ChatCampaignBrief, ChatAgreementSummary } from "@/lib/chat-data";
import { currencyForCountry, inrToLocal } from "@/lib/currency";
import { AiTextarea } from "@/components/ai/AiTextarea";
import { findContactDetails, hideIdentity } from "@/lib/creator-privacy";

const FOLLOWER_LABEL = Object.fromEntries(FOLLOWER_TIERS.map((t) => [t.value, t.label]));
const EXECUTION_LABEL = Object.fromEntries(EXECUTION_MODES.map((m) => [m.value, m.label]));

/** Shows as soon as a phone number, e-mail, link or @handle is typed into a term. */
function ContactWarning({ text }: { text: string }) {
  const [first] = findContactDetails(text);
  if (!first) return null;
  return (
    <div className="agr-contact-warn">
      <Icon name="shield" size={13} /> Remove &quot;{first}&quot;. Contact details aren&apos;t allowed in an agreement.
    </div>
  );
}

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
  /** Viewer country — the fee is typed in their currency (stored in INR). */
  country: string | null;
  onClose: () => void;
}) {
  const [state, formAction, pending] = useActionState<ActionState, FormData>(sendAgreement, undefined);
  const defaultScopeOfWork = `This agreement is entered into between ${brandName} ("Brand") and ${creatorName} ("Creator") for the creation and publication of sponsored content${campaignTitle ? ` for the ${campaignTitle} campaign` : ""}${campaignBrief?.platforms.length ? ` on ${campaignBrief.platforms.join(", ")}` : ""}.`;
  const [scopeOfWork, setScopeOfWork] = useState(agreement?.scopeOfWork || defaultScopeOfWork);
  const [amount, setAmount] = useState(agreement?.amount ? String(inrToLocal(agreement.amount, country)) : "");
  // What the brand offered and the creator accepted; it isn't typed again here.
  const deliverablesText = hideIdentity(agreement?.deliverablesText || campaignBrief?.deliverablesSummary || "", []) ?? "";
  const [paymentTerms, setPaymentTerms] = useState(agreement?.paymentTerms ?? "");
  const [usageRights, setUsageRights] = useState(agreement?.usageRights ?? "");
  const [additionalTerms, setAdditionalTerms] = useState(agreement?.additionalTerms ?? "");
  const [signatureFile, setSignatureFile] = useState<File | null>(null);
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (state !== undefined && !state.error) onClose();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  const wasSentBefore = !!agreement?.sentAt;
  const needsSignature = !agreement?.signedBrandAt;
  const hasContactDetails = [scopeOfWork, paymentTerms, usageRights, additionalTerms].some((t) => findContactDetails(t).length > 0);
  const canSubmit = (!needsSignature || !!signatureFile) && !hasContactDetails;

  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!formRef.current) return;
    const fd = new FormData(formRef.current);
    if (signatureFile) fd.set("signature", signatureFile, "signature.png");
    formAction(fd);
  }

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

          <div className="agr-section">
            <div className="agr-section-num">01</div>
            <div className="agr-section-body">
              <h3>Scope of Work</h3>
              <div className="agr-section-tag editable">Editable</div>
              <AiTextarea
                name="scope_of_work"
                form="send-agreement-form"
                className="agr-edit-field"
                rows={3}
                value={scopeOfWork}
                onChange={(e) => setScopeOfWork(e.target.value)}
              />
              <ContactWarning text={scopeOfWork} />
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
              <div className="agr-section-tag">From the accepted offer · can&apos;t be edited here</div>
              <p className="agr-fixed-text">{deliverablesText || "Not specified in the offer."}</p>
            </div>
          </div>

          <div className="agr-section">
            <div className="agr-section-num">03</div>
            <div className="agr-section-body">
              <h3>Payment Terms</h3>
              <div className="agr-section-tag editable">Editable</div>
              {campaignBrief?.campaignType === "barter" ? (
                <p className="agr-fixed-text" style={{ marginBottom: 8 }}>
                  Barter: no money changes hands.{campaignBrief.barterOffer ? ` In exchange: ${campaignBrief.barterOffer}` : ""}
                </p>
              ) : (
              <>
              <p style={{ marginBottom: 0 }}>Secured by BrandGills and released through the platform&apos;s secure payout on approval.</p>
              <div className="agr-edit-amount-row">
                <span>Total fee ({currencyForCountry(country).code})</span>
                <input
                  type="number"
                  name="amount"
                  form="send-agreement-form"
                  min="1"
                  step="0.01"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  required
                />
              </div>
              </>
              )}
              <AiTextarea
                name="payment_terms"
                form="send-agreement-form"
                className="agr-edit-field"
                rows={2}
                placeholder="Any additional payment terms (e.g. milestone split, currency notes)."
                value={paymentTerms}
                onChange={(e) => setPaymentTerms(e.target.value)}
              />
              <ContactWarning text={paymentTerms} />
            </div>
          </div>

          <div className="agr-section">
            <div className="agr-section-num">04</div>
            <div className="agr-section-body">
              <h3>Content Usage Rights</h3>
              <div className="agr-section-tag editable">Editable</div>
              <AiTextarea
                name="usage_rights"
                form="send-agreement-form"
                className="agr-edit-field"
                rows={3}
                placeholder="Usage rights to be confirmed between both parties before content goes live."
                value={usageRights}
                onChange={(e) => setUsageRights(e.target.value)}
              />
              <ContactWarning text={usageRights} />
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
              <AiTextarea
                name="additional_terms"
                form="send-agreement-form"
                rows={4}
                placeholder="e.g. Two rounds of revisions included. Content must not mention competitor brands."
                value={additionalTerms}
                onChange={(e) => setAdditionalTerms(e.target.value)}
              />
              <ContactWarning text={additionalTerms} />
            </div>
          </div>

          <div className="agr-section" style={{ borderBottom: 0, marginBottom: needsSignature ? 24 : 0, paddingBottom: needsSignature ? 20 : 0 }}>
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
                Either party may cancel before content is delivered with written notice through the platform; funds already secured are refunded to
                the Brand only if no approved deliverable has been submitted. Either party may raise a dispute through BrandGills support if the agreed
                terms are not met, and BrandGills&apos; determination on the release of secured funds is final.
              </p>
              <p style={{ marginBottom: 0 }}>
                This agreement is governed by the BrandGills Platform Terms of Service, which take precedence over any conflicting term above.
              </p>
            </div>
          </div>

          {needsSignature && (
            <div className="agr-section" style={{ borderBottom: 0, marginBottom: 0, paddingBottom: 0 }}>
              <div className="agr-section-num">07</div>
              <div className="agr-section-body">
                <h3>Your Signature</h3>
                <div className="agr-section-tag">Required · sign to enable sending</div>
                <p style={{ marginBottom: 10 }}>You must sign this agreement before it can be sent to {creatorName}.</p>
                <SignaturePad signerName={brandName} onChange={setSignatureFile} />
              </div>
            </div>
          )}
        </div>

        <form id="send-agreement-form" ref={formRef} onSubmit={handleSubmit} className="agr-modal-footer">
          <input type="hidden" name="collaboration_id" value={collaborationId} />
          {state?.error && <div className="auth-error agr-footer-error">{state.error}</div>}
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn-gold" disabled={pending || !canSubmit} title={hasContactDetails ? "Remove the contact details first" : !canSubmit ? "Sign the agreement first" : undefined}>
            <Icon name="send" size={14} /> {pending ? "Sending…" : wasSentBefore ? "Resend Agreement" : "Send Agreement"}
          </button>
        </form>
      </div>
    </div>
  );
}
