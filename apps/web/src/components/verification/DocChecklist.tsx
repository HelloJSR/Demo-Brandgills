"use client";

import { useActionState, useState } from "react";
import { Icon } from "@/components/icons/Icon";
import { uploadVerificationDoc, type VerificationActionState } from "@/lib/actions/verification";
import type { VerificationAudience, VerificationDocRequirement } from "@brandgills/shared";

export interface ChecklistDoc {
  key: string;
  number: string | null;
  status: "submitted" | "approved" | "rejected";
  reviewNote: string | null;
  uploadedAt: string;
  url: string | null;
}

const STATUS: Record<ChecklistDoc["status"], { label: string; tone: string }> = {
  submitted: { label: "Uploaded", tone: "info" },
  approved: { label: "Approved", tone: "success" },
  rejected: { label: "Rejected — upload again", tone: "danger" },
};

/** Country-wise verification documents as a table: one row per document, each with its own upload. */
export function DocChecklist({ audience, requirements, docs, locked = false }: { audience: VerificationAudience; requirements: VerificationDocRequirement[]; docs: ChecklistDoc[]; locked?: boolean }) {
  if (requirements.length === 0) return <p className="text-sm text-muted">No documents are needed for your country right now.</p>;
  return (
    <div className="table-wrap vd-wrap">
      <table className="dtable vd-table">
        <thead>
          <tr>
            <th>Document</th>
            <th>Status</th>
            <th>Upload</th>
          </tr>
        </thead>
        <tbody>
          {requirements.map((r) => (
            <DocRow key={r.key} audience={audience} req={r} doc={docs.find((d) => d.key === r.key) ?? null} locked={locked} />
          ))}
        </tbody>
      </table>
    </div>
  );
}

function DocRow({ audience, req, doc, locked }: { audience: VerificationAudience; req: VerificationDocRequirement; doc: ChecklistDoc | null; locked: boolean }) {
  const [state, action, pending] = useActionState<VerificationActionState, FormData>(uploadVerificationDoc.bind(null, audience, req.key), undefined);
  const [fileName, setFileName] = useState<string | null>(null);
  const canUpload = !locked && doc?.status !== "approved";

  return (
    <tr>
      <td>
        <div className="vd-doc">
          <b>
            {req.label} {req.required ? <span className="vd-req">Required</span> : <span className="vd-opt">Optional</span>}
          </b>
          {req.note && <small>{req.note}</small>}
          {doc?.number && <small>No. {doc.number}</small>}
        </div>
      </td>
      <td>
        {doc ? (
          <div className="vd-status">
            <span className={`badge badge-${STATUS[doc.status].tone}`}>{STATUS[doc.status].label}</span>
            {doc.url && (
              <a className="link text-xs" href={doc.url} target="_blank" rel="noreferrer noopener">
                View file
              </a>
            )}
            {doc.status === "rejected" && doc.reviewNote && <small className="vd-note">{doc.reviewNote}</small>}
          </div>
        ) : (
          <span className="badge badge-neutral">Not uploaded</span>
        )}
      </td>
      <td>
        {canUpload ? (
          <form action={action} className="vd-form">
            {req.needs_number && <input name="doc_number" placeholder="Document number" defaultValue={doc?.number ?? ""} aria-label={`${req.label} number`} required />}
            <label className="vd-file">
              <input type="file" name="file" accept="application/pdf,image/jpeg,image/png,image/webp" required onChange={(e) => setFileName(e.target.files?.[0]?.name ?? null)} />
              <Icon name="upload" size={13} /> {fileName ? fileName : doc ? "Replace file" : "Choose file"}
            </label>
            <button type="submit" className="btn btn-gold btn-sm" disabled={pending}>
              {pending ? "Uploading…" : doc ? "Replace" : "Upload"}
            </button>
            {state?.error && <span className="vd-msg err">{state.error}</span>}
            {state?.success && <span className="vd-msg">{state.success}</span>}
          </form>
        ) : (
          <span className="text-xs text-muted">{doc?.status === "approved" ? "Locked — approved" : "Locked while under review"}</span>
        )}
      </td>
    </tr>
  );
}
