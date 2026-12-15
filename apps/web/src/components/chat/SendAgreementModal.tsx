"use client";

import { useActionState, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { sendAgreement, type ActionState } from "@/lib/actions/collaboration";
import { SignaturePad } from "@/components/agreements/SignaturePad";
import { Icon } from "@/components/icons/Icon";
import { FOLLOWER_TIERS, EXECUTION_MODES, STANDARD_AGREEMENT } from "@brandgills/shared";
import { fillAgreementText } from "@/lib/agreement-template";
import { fmtDate } from "@/lib/format";
import type { ChatCampaignBrief, ChatAgreementSummary } from "@/lib/chat-data";
import { currencyForCountry, fmtCurrencyLocalized, inrToLocal } from "@/lib/currency";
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
  deadline,
  country,
  readOnly = false,
  onClose,
}: {
  collaborationId: string;
  brandName: string;
  creatorName: string;
  campaignTitle: string | null;
  campaignBrief: ChatCampaignBrief | null;
  agreement: ChatAgreementSummary | null;
  /** For the {deadline} auto-fill word. */
  deadline?: string | null;
  /** Agreement page: send the agreement as it stands (sign and send, nothing to edit). */
  readOnly?: boolean;
  /** Viewer country — the fee is typed in their currency (stored in INR). */
  country: string | null;
  onClose: () => void;
}) {
  const [state, formAction, pending] = useActionState<ActionState, FormData>(sendAgreement, undefined);
  // Admin → Agreement Templates: which sections there are, and which ones the brand may change.
  const layout = agreement?.layout ?? STANDARD_AGREEMENT;
  const sec = (key: string) => layout.sections.find((x) => x.key === key);
  const isBarter = campaignBrief?.campaignType === "barter";
  const [amount, setAmount] = useState(agreement?.amount ? String(inrToLocal(agreement.amount, country)) : "");
  const cur = currencyForCountry(country);
  const fill = (text: string) =>
    fillAgreementText(text, {
      brand: brandName,
      creator: creatorName,
      campaign: campaignTitle,
      amount: isBarter ? "Barter" : Number(amount) > 0 ? `${cur.symbol}${Number(amount).toLocaleString(cur.locale, { maximumFractionDigits: cur.decimals })}` : "the agreed fee",
      deadline: deadline ? fmtDate(deadline) : null,
    });
  const [scopeOfWork, setScopeOfWork] = useState(() => agreement?.scopeOfWork || fill(sec("scope")?.text ?? ""));
  // What the brand offered and the creator accepted; it isn't typed again here.
  const deliverablesText = hideIdentity(agreement?.deliverablesText || campaignBrief?.deliverablesSummary || "", []) ?? "";
  const [paymentTerms, setPaymentTerms] = useState(agreement?.paymentTerms ?? "");
  const [usageRights, setUsageRights] = useState(() => agreement?.usageRights ?? fill(sec("usage")?.text ?? ""));
  const [additionalTerms, setAdditionalTerms] = useState(() => agreement?.additionalTerms ?? fill(sec("additional")?.text ?? ""));
  // The admin's own sections a brand may change, by section id.
  const [custom, setCustom] = useState<Record<string, string>>(() =>
    Object.fromEntries(layout.sections.filter((x) => x.key === "custom" && x.brand_edit).map((x) => [x.id, fill(x.text)])),
  );
  const [signatureFile, setSignatureFile] = useState<File | null>(null);
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (state !== undefined && !state.error) onClose();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  const wasSentBefore = !!agreement?.sentAt;
  const needsSignature = !agreement?.signedBrandAt;
  const edited = layout.sections.flatMap((x) =>
    !x.brand_edit ? [] : x.key === "scope" ? [scopeOfWork] : x.key === "payment" ? [paymentTerms] : x.key === "usage" ? [usageRights] : x.key === "additional" ? [additionalTerms] : x.key === "custom" ? [custom[x.id] ?? ""] : [],
  );
  const hasContactDetails = !readOnly && edited.some((t) => findContactDetails(t).length > 0);
  // Read-only: the brand's own parts are shown as fixed text with what they already say.
  const ownText = (key: string, id: string) =>
    key === "scope" ? scopeOfWork : key === "usage" ? usageRights : key === "additional" ? additionalTerms : key === "custom" ? custom[id] ?? "" : "";
  const shown = (
    readOnly
      ? layout.sections.map((s) =>
          !s.brand_edit ? s : s.key === "payment" ? { ...s, brand_edit: false, text: [s.text, paymentTerms].filter((x) => x.trim()).join("\n\n") } : { ...s, brand_edit: false, text: ownText(s.key, s.id) },
        )
      : layout.sections
  ).filter((s) => s.key !== "additional" || s.brand_edit || s.text.trim()); // an empty, fixed "Additional terms" isn't shown or numbered
  // Read-only: the fee line only when the payment text doesn't already name the fee.
  const feeInText = /\{amount\}/i.test(sec("payment")?.text ?? "");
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
              <h2>{layout.title}</h2>
              <div className="text-sm text-muted">{campaignTitle || "Custom Collaboration"}</div>
            </div>
            <div className="agr-doc-ref">
              Parties
              <b>
                {brandName} × {creatorName}
              </b>
            </div>
          </div>

          {shown.map((sec, i) => {
            const num = String(i + 1).padStart(2, "0");
            const tag = (editable: boolean, fixedNote = "Set by BrandGills · can't be edited") =>
              readOnly ? null : <div className={`agr-section-tag${editable ? " editable" : ""}`}>{editable ? "Editable" : fixedNote}</div>;
            let body: ReactNode = null;
            if (sec.key === "scope") {
              body = (
                <>
                  {tag(sec.brand_edit)}
                  {sec.brand_edit ? (
                    <>
                      <AiTextarea name="scope_of_work" suggest="deliverable_notes" form="send-agreement-form" className="agr-edit-field" rows={3} value={scopeOfWork} onChange={(e) => setScopeOfWork(e.target.value)} />
                      <ContactWarning text={scopeOfWork} />
                    </>
                  ) : (
                    <p className="agr-fixed-text">{fill(sec.text)}</p>
                  )}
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
                </>
              );
            } else if (sec.key === "deliverables") {
              body = (
                <>
                  <div className="agr-section-tag">From the accepted offer · can&apos;t be edited here</div>
                  <p className="agr-fixed-text">{deliverablesText || "Not specified in the offer."}</p>
                </>
              );
            } else if (sec.key === "payment") {
              body = (
                <>
                  {tag(sec.brand_edit)}
                  {isBarter ? (
                    <p className="agr-fixed-text" style={{ marginBottom: 8 }}>
                      Barter: no money changes hands.{campaignBrief?.barterOffer ? ` In exchange: ${campaignBrief.barterOffer}` : ""}
                    </p>
                  ) : (
                    <>
                      {sec.text && <p style={{ marginBottom: 0, whiteSpace: "pre-line" }}>{fill(sec.text)}</p>}
                      {readOnly ? (
                        !feeInText && <p className="agr-fixed-text" style={{ marginTop: 8 }}>
                          Total fee: <b>{agreement ? fmtCurrencyLocalized(agreement.amount, country) : "—"}</b>
                        </p>
                      ) : (
                        <div className="agr-edit-amount-row">
                          <span>Total fee ({currencyForCountry(country).code})</span>
                          <input type="number" name="amount" form="send-agreement-form" min="1" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} required />
                        </div>
                      )}
                    </>
                  )}
                  {sec.brand_edit && (
                    <>
                      <AiTextarea
                        name="payment_terms" suggest="agreement_terms"
                        form="send-agreement-form"
                        className="agr-edit-field"
                        rows={2}
                        placeholder="Any additional payment terms (e.g. milestone split, currency notes)."
                        value={paymentTerms}
                        onChange={(e) => setPaymentTerms(e.target.value)}
                      />
                      <ContactWarning text={paymentTerms} />
                    </>
                  )}
                </>
              );
            } else if (sec.key === "usage") {
              body = (
                <>
                  {tag(sec.brand_edit)}
                  {sec.brand_edit ? (
                    <>
                      <AiTextarea
                        name="usage_rights" suggest="agreement_terms"
                        form="send-agreement-form"
                        className="agr-edit-field"
                        rows={3}
                        placeholder="Usage rights to be confirmed between both parties before content goes live."
                        value={usageRights}
                        onChange={(e) => setUsageRights(e.target.value)}
                      />
                      <ContactWarning text={usageRights} />
                    </>
                  ) : (
                    <p className="agr-fixed-text">{fill(sec.text) || "Usage rights to be confirmed between both parties before content goes live."}</p>
                  )}
                </>
              );
            } else if (sec.key === "additional") {
              body = sec.brand_edit ? (
                <>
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
                </>
              ) : (
                <>
                  {tag(false)}
                  <p className="agr-fixed-text">{fill(sec.text)}</p>
                </>
              );
            } else {
              body = sec.brand_edit ? (
                <>
                  {tag(true)}
                  <AiTextarea
                    name={`custom_${sec.id}`}
                    form="send-agreement-form"
                    className="agr-edit-field"
                    rows={4}
                    value={custom[sec.id] ?? ""}
                    onChange={(e) => setCustom((c) => ({ ...c, [sec.id]: e.target.value }))}
                  />
                  <ContactWarning text={custom[sec.id] ?? ""} />
                </>
              ) : (
                <>
                  {tag(false, "BrandGills standard terms · fixed for every agreement")}
                  {fill(sec.text)
                    .split(/\n{2,}/)
                    .filter((p) => p.trim())
                    .map((p, n, all) => (
                      <p key={n} style={{ whiteSpace: "pre-line", ...(n === all.length - 1 ? { marginBottom: 0 } : {}) }}>
                        {p}
                      </p>
                    ))}
                </>
              );
            }
            const last = i === shown.length - 1;
            return (
              <div key={sec.id} className="agr-section" style={last ? { borderBottom: 0, marginBottom: needsSignature ? 24 : 0, paddingBottom: needsSignature ? 20 : 0 } : undefined}>
                <div className="agr-section-num">{num}</div>
                <div className="agr-section-body">
                  <h3>{sec.title}</h3>
                  {body}
                </div>
              </div>
            );
          })}

          {needsSignature && (
            <div className="agr-section" style={{ borderBottom: 0, marginBottom: 0, paddingBottom: 0 }}>
              <div className="agr-section-num">{String(shown.length + 1).padStart(2, "0")}</div>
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
          {/* Read-only: send the brand's own parts unchanged (the fee isn't sent, so it stays as stored). */}
          {readOnly &&
            layout.sections
              .filter((s) => s.brand_edit)
              .map((s) =>
                s.key === "custom" ? (
                  <input key={s.id} type="hidden" name={`custom_${s.id}`} value={custom[s.id] ?? ""} />
                ) : s.key === "payment" ? (
                  <input key={s.id} type="hidden" name="payment_terms" value={paymentTerms} />
                ) : (
                  <input key={s.id} type="hidden" name={s.key === "scope" ? "scope_of_work" : s.key === "usage" ? "usage_rights" : "additional_terms"} value={ownText(s.key, s.id)} />
                ),
              )}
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
