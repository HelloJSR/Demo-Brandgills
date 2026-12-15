"use client";

import { useActionState, useEffect, useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import Image from "next/image";
import { signAgreement, rejectAgreement, removeSignature, type ActionState } from "@/lib/actions/collaboration";
import { PdfViewer } from "@/components/agreements/PdfViewer";
import { agreementSections, buildAgreementPdf, type AgreementPdfData } from "@/components/agreements/agreement-pdf";
import { AgreementVersions } from "@/components/agreements/AgreementVersions";
import { SignaturePad } from "@/components/agreements/SignaturePad";
import { SendAgreementModal } from "@/components/chat/SendAgreementModal";
import { Icon } from "@/components/icons/Icon";
import { fmtDate, fmtDateTime } from "@/lib/format";
import { fmtCurrencyLocalized } from "@/lib/currency";
import type { AgreementDetail, AgreementDisplayStatus } from "@/lib/agreement-data";
import { AiTextarea } from "@/components/ai/AiTextarea";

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
      <AiTextarea id="reject_reason" suggest="agreement_reject" name="reason" rows={3} placeholder="e.g. The payment terms don't work for me." />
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

  // The document itself is a real PDF built from these fields; it's rebuilt
  // whenever the agreement changes (resent terms, a new signature).
  const pdfData = useMemo<AgreementPdfData>(
    () => ({
      contractId: agr.contractId,
      campaignTitle: agr.campaignTitle || "Custom Collaboration",
      legal: {
        brandName: agr.legal.brandLegalName,
        brandLicense: agr.legal.brandLicense ? `${agr.legal.brandLicense.label}: ${agr.legal.brandLicense.number}` : null,
        creatorName: agr.legal.creatorLegalName,
        creatorPermit: agr.legal.creatorPermit ? `${agr.legal.creatorPermit.label}: ${agr.legal.creatorPermit.number}` : null,
      },
      brandName: agr.brandName,
      creatorName: agr.creatorName,
      createdAt: fmtDate(agr.createdAt),
      effectivePeriod: `${agr.startDate ? fmtDate(agr.startDate) : "TBD"} – ${agr.deadline ? fmtDate(agr.deadline) : "TBD"}`,
      amount: agr.amount > 0 ? fmtCurrencyLocalized(agr.amount, country) : "Barter",
      barter: !(agr.amount > 0),
      statusLabel: STATUS_LABEL[agr.displayStatus],
      scopeOfWork: agr.scopeOfWork,
      campaignDescription: agr.campaignDescription,
      deliverablesText: agr.deliverablesText,
      paymentTerms: agr.paymentTerms,
      usageRights: agr.usageRights,
      additionalTerms: agr.additionalTerms,
      layout: agr.layout,
      deadline: agr.deadline ? fmtDate(agr.deadline) : null,
      signers: [
        {
          label: "For the Brand",
          name: agr.brandName,
          state: agr.signedBrandAt ? "signed" : "pending",
          signedAt: agr.signedBrandAt ? fmtDateTime(agr.signedBrandAt) : null,
          signatureUrl: agr.signatureBrandUrl,
        },
        {
          label: "For the Creator",
          name: agr.creatorName,
          state: agr.signedCreatorAt ? "signed" : isRejected ? "declined" : "pending",
          signedAt: agr.signedCreatorAt ? fmtDateTime(agr.signedCreatorAt) : null,
          signatureUrl: agr.signatureCreatorUrl,
        },
      ],
    }),
    [agr, country, isRejected],
  );
  const [pdf, setPdf] = useState<{ blob: Blob | null; error: string | null }>({ blob: null, error: null });
  useEffect(() => {
    let cancelled = false;
    buildAgreementPdf(pdfData)
      .then((blob) => !cancelled && setPdf({ blob, error: null }))
      .catch(() => !cancelled && setPdf({ blob: null, error: "Couldn't build the agreement PDF. Refresh to try again." }));
    return () => {
      cancelled = true;
    };
  }, [pdfData]);
  const pdfFilename = `Agreement-${agr.contractId}.pdf`;
  // A copy can be saved only once both sides have signed.
  const fullySigned = !!(agr.signedBrandAt && agr.signedCreatorAt);
  const downloadPdf = () => {
    if (!pdf.blob) return;
    const url = URL.createObjectURL(pdf.blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = pdfFilename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  };
  const canRemoveSignature = isBrandViewer && !!agr.signedBrandAt && !agr.sentAt;
  const hasActions = (awaitingCreatorDecision && !creatorAccepted) || canSign || canRemoveSignature;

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
              <Icon name="send" size={13} /> {agr.sentAt ? "Resend" : "Send"}
            </button>
          )}
          {fullySigned && (
            <button type="button" className="btn btn-secondary btn-sm" onClick={downloadPdf} disabled={!pdf.blob}>
              <Icon name="download" size={13} /> {pdf.blob ? "Download PDF" : "Preparing PDF…"}
            </button>
          )}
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
          <b>{agr.amount > 0 ? fmtCurrencyLocalized(agr.amount, country) : "Barter"}</b>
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

      <div className="agr-legal">
        <div>
          <span>Brand · registered name</span>
          <b>{agr.legal.brandLegalName}</b>
          <small>{agr.legal.brandLicense ? `${agr.legal.brandLicense.label}: ${agr.legal.brandLicense.number}` : "Licence number not provided"}</small>
        </div>
        <div>
          <span>Creator · legal name</span>
          <b>{agr.legal.creatorLegalName}</b>
          <small>{agr.legal.creatorPermit ? `${agr.legal.creatorPermit.label}: ${agr.legal.creatorPermit.number}` : "Influencer permit number not provided"}</small>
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

      <div className="agr-layout has-pdf">
        <div className="agr-doc-col">
          <PdfViewer blob={pdf.blob} error={pdf.error} filename={pdfFilename} outline={agreementSections(agr)} canSave={fullySigned} />

          {hasActions && (
            <div className="card agr-sign-card">
              <div className="card-header">
                <h3>{canSign || (awaitingCreatorDecision && !creatorAccepted) ? "Sign this agreement" : "Your signature"}</h3>
              </div>
              {canRemoveSignature && (
                <div className="agr-signer is-signed">
                  <div className="agr-signer-label">For the Brand</div>
                  <div className="agr-signer-name">{agr.brandName}</div>
                  {agr.signatureBrandUrl && (
                    <div className="agr-signature-block">
                      <Image src={agr.signatureBrandUrl} alt={`${agr.brandName}'s signature`} width={190} height={52} className="agr-signature-image" unoptimized />
                    </div>
                  )}
                  <div className="agr-signer-status signed">
                    <Icon name="checkCircle" size={11} /> Signed {fmtDateTime(agr.signedBrandAt!)}
                  </div>
                  <RemoveSignatureForm collaborationId={agr.collaborationId} />
                </div>
              )}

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
          )}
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
            layout: agr.layout,
          }}
          deadline={agr.deadline}
          readOnly
          onClose={() => setShowEditSend(false)}
        />
      )}
    </div>
  );
}
