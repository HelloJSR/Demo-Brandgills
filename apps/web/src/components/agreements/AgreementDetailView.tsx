"use client";

import { useActionState, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import Image from "next/image";
import { signAgreement, rejectAgreement, removeSignature, type ActionState } from "@/lib/actions/collaboration";
import { PrintButton } from "@/components/agreements/PrintButton";
import { AgreementVersions } from "@/components/agreements/AgreementVersions";
import { SignaturePad } from "@/components/agreements/SignaturePad";
import { SendAgreementModal } from "@/components/chat/SendAgreementModal";
import { Icon } from "@/components/icons/Icon";
import { fmtDate, fmtDateTime } from "@/lib/format";
import { fmtCurrencyLocalized } from "@/lib/currency";
import type { AgreementDetail, AgreementDisplayStatus } from "@/lib/agreement-data";

const STATUS_LABEL: Record<AgreementDisplayStatus, string> = {
  draft: "Draft",
  awaiting_signature: "Awaiting Signature",
  active: "Active",
  completed: "Completed",
  rejected: "Rejected",
  cancelled: "Cancelled",
};
const STATUS_TONE: Record<AgreementDisplayStatus, "neutral" | "warning" | "success" | "gold" | "danger"> = {
  draft: "neutral",
  awaiting_signature: "warning",
  active: "success",
  completed: "gold",
  rejected: "danger",
  cancelled: "danger",
};

function SignForm({ collaborationId, signerName }: { collaborationId: string; signerName: string }) {
  const [state, formAction, pending] = useActionState<ActionState, FormData>(signAgreement, undefined);
  const [signature, setSignature] = useState<File | null>(null);

  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    if (signature) fd.set("signature", signature, "signature.png");
    formAction(fd);
  }

  return (
    <form onSubmit={handleSubmit} className="agr-sign-form" style={{ marginTop: 14 }}>
      <input type="hidden" name="collaboration_id" value={collaborationId} />
      {state?.error && <div className="auth-error mb-8">{state.error}</div>}
      <SignaturePad signerName={signerName} onChange={setSignature} />
      <button className="btn btn-gold" type="submit" disabled={pending || !signature} style={{ marginTop: 12 }}>
        {pending ? "Signing…" : "Sign & Finalize"}
      </button>
    </form>
  );
}

function RemoveSignatureForm({ collaborationId }: { collaborationId: string }) {
  const [state, formAction, pending] = useActionState<ActionState, FormData>(removeSignature, undefined);
  return (
    <form action={formAction}>
      <input type="hidden" name="collaboration_id" value={collaborationId} />
      {state?.error && <div className="auth-error mb-8">{state.error}</div>}
      <button type="submit" className="agr-signer-edit-btn" disabled={pending}>
        <Icon name="edit" size={11} /> {pending ? "Removing…" : "Edit Signature"}
      </button>
    </form>
  );
}

function RejectForm({ collaborationId }: { collaborationId: string }) {
  const [state, formAction, pending] = useActionState<ActionState, FormData>(rejectAgreement, undefined);
  const [open, setOpen] = useState(false);

  if (!open) {
    return (
      <button type="button" className="btn btn-secondary" onClick={() => setOpen(true)}>
        Reject
      </button>
    );
  }

  return (
    <form action={formAction} className="agr-reject-box">
      <input type="hidden" name="collaboration_id" value={collaborationId} />
      {state?.error && <div className="auth-error mb-8">{state.error}</div>}
      <label htmlFor="reject_reason" className="text-sm text-muted" style={{ display: "block", marginBottom: 6 }}>
        Let the brand know why (optional)
      </label>
      <textarea id="reject_reason" name="reason" rows={3} placeholder="e.g. The payment terms don't work for me." />
      <div style={{ display: "flex", gap: 8 }}>
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => setOpen(false)}>
          Cancel
        </button>
        <button type="submit" className="btn btn-danger btn-sm" disabled={pending}>
          {pending ? "Declining…" : "Confirm Reject"}
        </button>
      </div>
    </form>
  );
}

export function AgreementDetailView({
  agr,
  viewerId,
  basePath,
  country,
}: {
  agr: AgreementDetail;
  viewerId: string;
  basePath: string;
  country: string | null;
}) {
  const [showEditSend, setShowEditSend] = useState(false);
  const docRef = useRef<HTMLDivElement>(null);
  const isBrandViewer = agr.brandId === viewerId;
  const iSigned = isBrandViewer ? !!agr.signedBrandAt : !!agr.signedCreatorAt;
  const theySigned = isBrandViewer ? !!agr.signedCreatorAt : !!agr.signedBrandAt;
  const isRejected = agr.status === "rejected";
  // The creator only reaches "sign" after clicking Accept; before that, they
  // get the Accept/Reject choice instead of a bare sign form.
  const [creatorAccepted, setCreatorAccepted] = useState(false);
  const awaitingCreatorDecision = !isBrandViewer && agr.status === "pending_signature" && !agr.signedCreatorAt && !isRejected;
  const canSign = !iSigned && !isRejected && agr.displayStatus !== "cancelled" && (isBrandViewer || creatorAccepted || !awaitingCreatorDecision);

  const auditItems = [
    { title: "Agreement generated", time: agr.createdAt },
    ...agr.termsUpdatedAt.map((time) => ({ title: "Terms updated (offer accepted)", time })),
    ...agr.versions.map((v) => ({ title: v.version === 1 ? "Sent for signature (v1)" : `Revised & resent (v${v.version})`, time: v.createdAt })),
    ...(agr.signedBrandAt ? [{ title: `${agr.brandName} signed`, time: agr.signedBrandAt }] : []),
    ...(agr.signedCreatorAt ? [{ title: `${agr.creatorName} signed`, time: agr.signedCreatorAt }] : []),
  ].sort((a, b) => a.time.localeCompare(b.time));

  return (
    <div>
      <div className="breadcrumb">
        <Link className="bc-link" href={`${basePath}/agreements`}>
          Agreements
        </Link>
        <Icon name="chevronRight" size={11} />
        <span>{agr.contractId}</span>
      </div>

      <div className="agr-header">
        <div>
          <div className="agr-eyebrow">Content Collaboration Agreement</div>
          <h1>{agr.campaignTitle || `Collaboration with ${isBrandViewer ? agr.creatorName : agr.brandName}`}</h1>
          <div className="agr-header-meta">
            Agreement {agr.contractId} · Created {fmtDate(agr.createdAt)}
          </div>
        </div>
        <div className="agr-header-actions">
          <span className={`badge badge-${STATUS_TONE[agr.displayStatus]}`}>{STATUS_LABEL[agr.displayStatus]}</span>
          {isBrandViewer && agr.status !== "signed" && agr.status !== "cancelled" && (
            <button type="button" className="btn btn-gold btn-sm" onClick={() => setShowEditSend(true)}>
              <Icon name="edit" size={13} /> {agr.sentAt ? "Edit & Resend" : "Edit & Send"}
            </button>
          )}
          <PrintButton docRef={docRef} filename={`Agreement-${agr.contractId}.pdf`} />
        </div>
      </div>

      <div className="agr-statrow">
        <div>
          <span>Parties</span>
          <b>
            {agr.brandName} × {agr.creatorName}
          </b>
        </div>
        <div>
          <span>Contract Value</span>
          <b>{fmtCurrencyLocalized(agr.amount, country)}</b>
        </div>
        <div>
          <span>Effective Period</span>
          <b>
            {agr.startDate ? fmtDate(agr.startDate) : "TBD"} – {agr.deadline ? fmtDate(agr.deadline) : "TBD"}
          </b>
        </div>
        <div>
          <span>Legal Status</span>
          <b>{iSigned && theySigned ? "Fully executed" : "Pending execution"}</b>
        </div>
      </div>

      {isRejected && (
        <div className="alert-banner danger mb-16 agr-pending-banner">
          <Icon name="close" size={16} />
          <div>
            <div className="ab-title">This agreement was declined</div>
            {agr.rejectionReason ? `Reason given: "${agr.rejectionReason}"` : "No reason was given."}
            {isBrandViewer && " Revise the terms and resend it below."}
          </div>
        </div>
      )}

      {!isRejected && (agr.displayStatus === "draft" || agr.displayStatus === "awaiting_signature") && (
        <div className="alert-banner warning mb-16 agr-pending-banner">
          <Icon name="warning" size={16} />
          <div>
            <div className="ab-title">Both parties must sign for this agreement to take effect</div>
            {awaitingCreatorDecision
              ? "Review the terms below, then accept and sign — or reject it if the terms don't work for you."
              : theySigned
                ? `${isBrandViewer ? agr.creatorName : agr.brandName} has already signed — your signature finalizes it.`
                : "Review the terms below, then sign to move this collaboration forward."}
          </div>
        </div>
      )}

      <div className="agr-layout">
        <nav className="agr-nav">
          <a href="#scope">01 · Scope of Work</a>
          <a href="#deliverables">02 · Deliverables</a>
          <a href="#payment">03 · Payment Terms</a>
          <a href="#usage">04 · Usage Rights</a>
          {agr.additionalTerms && <a href="#additional">05 · Additional Terms</a>}
          <a href="#compliance">{agr.additionalTerms ? "06" : "05"} · Compliance</a>
          <a href="#signatures">{agr.additionalTerms ? "07" : "06"} · Signatures</a>
          <div className="agr-nav-note">
            <b>Securely executed</b>
            Signatures and timestamps are recorded on this agreement&apos;s audit trail.
          </div>
        </nav>

        <div className="card agr-doc" ref={docRef}>
          <div className="agr-doc-brand">BrandGills · Creator Commerce</div>
          <div className="agr-doc-title">
            <div>
              <h2>Content Collaboration Agreement</h2>
              <div className="text-sm text-muted">{agr.campaignTitle || "Custom Collaboration"}</div>
            </div>
            <div className="agr-doc-ref">
              Agreement Reference
              <b>{agr.contractId}</b>
            </div>
          </div>

          <div className="agr-section" id="scope">
            <div className="agr-section-num">01</div>
            <div className="agr-section-body">
              <h3>Scope of Work</h3>
              <p style={{ whiteSpace: "pre-wrap" }}>{agr.scopeOfWork}</p>
              {agr.campaignDescription && <p>{agr.campaignDescription}</p>}
            </div>
          </div>

          <div className="agr-section" id="deliverables">
            <div className="agr-section-num">02</div>
            <div className="agr-section-body">
              <h3>Deliverables</h3>
              <p>{agr.deliverablesText || "Deliverables to be confirmed between both parties."}</p>
            </div>
          </div>

          <div className="agr-section" id="payment">
            <div className="agr-section-num">03</div>
            <div className="agr-section-body">
              <h3>Payment Terms</h3>
              <p>
                Total fee: <b>{fmtCurrencyLocalized(agr.amount, country)}</b>, held in BrandGills escrow and released through the platform&apos;s secure
                payout on approval.
              </p>
              {agr.paymentTerms && <p>{agr.paymentTerms}</p>}
            </div>
          </div>

          <div className="agr-section" id="usage">
            <div className="agr-section-num">04</div>
            <div className="agr-section-body">
              <h3>Content Usage Rights</h3>
              <p>{agr.usageRights || "Usage rights to be confirmed between both parties before content goes live."}</p>
            </div>
          </div>

          {agr.additionalTerms && (
            <div className="agr-section" id="additional">
              <div className="agr-section-num">05</div>
              <div className="agr-section-body">
                <h3>Additional Terms &amp; Conditions</h3>
                <div className="agr-section-tag">Added by {agr.brandName}</div>
                <p style={{ whiteSpace: "pre-wrap" }}>{agr.additionalTerms}</p>
              </div>
            </div>
          )}

          <div className="agr-section" id="compliance">
            <div className="agr-section-num">{agr.additionalTerms ? "06" : "05"}</div>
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
                the Brand only if no approved deliverable has been submitted. Either party may raise a dispute through BrandGills support if the
                agreed terms are not met, and BrandGills&apos; determination on escrow release is final.
              </p>
              <p>This agreement is governed by the BrandGills Platform Terms of Service, which take precedence over any conflicting term above.</p>
            </div>
          </div>

          <div className="agr-section" id="signatures">
            <div className="agr-section-num">{agr.additionalTerms ? "07" : "06"}</div>
            <div className="agr-section-body">
              <h3>Electronic Signatures</h3>
              <div className="agr-signers">
                <div className={`agr-signer${agr.signedBrandAt ? " is-signed" : " is-pending"}`}>
                  <div className="agr-signer-label">For the Brand</div>
                  <div className="agr-signer-name">{agr.brandName}</div>
                  {agr.signedBrandAt ? (
                    <>
                      {agr.signatureBrandUrl && (
                        <div className="agr-signature-block">
                          <Image src={agr.signatureBrandUrl} alt={`${agr.brandName}'s signature`} width={190} height={52} className="agr-signature-image" unoptimized />
                        </div>
                      )}
                      <div className="agr-signer-status signed">
                        <Icon name="checkCircle" size={11} /> Signed {fmtDateTime(agr.signedBrandAt)}
                      </div>
                      {isBrandViewer && !agr.sentAt && <RemoveSignatureForm collaborationId={agr.collaborationId} />}
                    </>
                  ) : (
                    <div className="agr-signer-status pending">
                      <Icon name="clock" size={12} /> Awaiting signature
                    </div>
                  )}
                </div>
                <div className={`agr-signer${agr.signedCreatorAt ? " is-signed" : isRejected ? " is-declined" : " is-pending"}`}>
                  <div className="agr-signer-label">For the Creator</div>
                  <div className="agr-signer-name">{agr.creatorName}</div>
                  {agr.signedCreatorAt ? (
                    <>
                      {agr.signatureCreatorUrl && (
                        <div className="agr-signature-block">
                          <Image src={agr.signatureCreatorUrl} alt={`${agr.creatorName}'s signature`} width={190} height={52} className="agr-signature-image" unoptimized />
                        </div>
                      )}
                      <div className="agr-signer-status signed">
                        <Icon name="checkCircle" size={11} /> Signed {fmtDateTime(agr.signedCreatorAt)}
                      </div>
                    </>
                  ) : isRejected ? (
                    <div className="agr-signer-status pending">
                      <Icon name="close" size={12} /> Declined
                    </div>
                  ) : (
                    <div className="agr-signer-status pending">
                      <Icon name="clock" size={12} /> Awaiting signature
                    </div>
                  )}
                </div>
              </div>

              {awaitingCreatorDecision && !creatorAccepted && (
                <div className="agr-decision-actions">
                  <RejectForm collaborationId={agr.collaborationId} />
                  <button type="button" className="btn btn-gold" onClick={() => setCreatorAccepted(true)}>
                    Accept &amp; Sign
                  </button>
                </div>
              )}

              {canSign && <SignForm collaborationId={agr.collaborationId} signerName={isBrandViewer ? agr.brandName : agr.creatorName} />}
            </div>
          </div>
        </div>

        <div className="agr-sidebar">
          <div className="card">
            <div className="card-header">
              <h3>Acceptance Status</h3>
            </div>
            <div className="agr-accept-row">
              <div className="avatar sz-28">{agr.brandName.slice(0, 1)}</div>
              <div className="agr-accept-text">
                <div className="agr-accept-name">{agr.brandName}</div>
                <div className="agr-accept-role">Brand representative</div>
              </div>
              <div className="agr-accept-status" style={{ color: agr.signedBrandAt ? "var(--color-success)" : "var(--color-muted)" }}>
                {agr.signedBrandAt ? "Accepted" : "Pending"}
              </div>
            </div>
            <div className="agr-accept-row">
              <div className="avatar sz-28">{agr.creatorName.slice(0, 1)}</div>
              <div className="agr-accept-text">
                <div className="agr-accept-name">{agr.creatorName}</div>
                <div className="agr-accept-role">Creator</div>
              </div>
              <div className="agr-accept-status" style={{ color: agr.signedCreatorAt ? "var(--color-success)" : "var(--color-muted)" }}>
                {agr.signedCreatorAt ? "Accepted" : "Pending"}
              </div>
            </div>
          </div>

          <div className="card">
            <div className="card-header">
              <h3>Audit Trail</h3>
            </div>
            {auditItems.map((item, i) => (
              <div className="agr-audit-item" key={i}>
                <div className="agr-audit-title">{item.title}</div>
                <div className="agr-audit-time">{fmtDateTime(item.time)}</div>
              </div>
            ))}
          </div>

          <AgreementVersions versions={agr.versions} country={country} />

          <Link href={`${basePath}/collaborations/${agr.collaborationId}`} className="btn btn-secondary btn-block">
            View Linked Collaboration
          </Link>
        </div>
      </div>

      {showEditSend && (
        <SendAgreementModal
          collaborationId={agr.collaborationId}
          brandName={agr.brandName}
          creatorName={agr.creatorName}
          campaignTitle={agr.campaignTitle}
          campaignBrief={null}
          country={country}
          agreement={{
            id: agr.id,
            amount: agr.amount,
            scopeOfWork: agr.scopeOfWork,
            deliverablesText: agr.deliverablesText,
            paymentTerms: agr.paymentTerms,
            usageRights: agr.usageRights,
            additionalTerms: agr.additionalTerms,
            sentAt: agr.sentAt,
            signedBrandAt: agr.signedBrandAt,
            signedCreatorAt: agr.signedCreatorAt,
          }}
          onClose={() => setShowEditSend(false)}
        />
      )}
    </div>
  );
}
