"use client";

import { useActionState, useState, useTransition } from "react";
import { uploadBrandDocument, deleteBrandDocument, getBrandDocumentUrl, type ActionState } from "@/app/brand/profile/actions";
import { Icon } from "@/components/icons/Icon";
import { fmtDate } from "@/lib/format";
import type { BrandDocument } from "@brandgills/shared";

function fmtFileSize(bytes: number | null): string {
  if (!bytes) return "";
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function DocumentsPanel({ documents }: { documents: BrandDocument[] }) {
  const [state, formAction, pending] = useActionState<ActionState, FormData>(uploadBrandDocument, undefined);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  function handleDownload(id: string, filePath: string) {
    setBusyId(id);
    startTransition(async () => {
      const url = await getBrandDocumentUrl(filePath);
      setBusyId(null);
      if (url) window.open(url, "_blank", "noopener,noreferrer");
    });
  }

  function handleDelete(id: string) {
    setBusyId(id);
    startTransition(async () => {
      await deleteBrandDocument(id);
      setBusyId(null);
    });
  }

  return (
    <div className="card">
      <div className="card-header">
        <div className="brand-card-header-title">
          <span className="brand-card-header-icon">
            <Icon name="paperclip" size={15} />
          </span>
          <h3>Documents</h3>
        </div>
      </div>
      {state?.error && <div className="auth-error mb-8">{state.error}</div>}
      {documents.length === 0 ? (
        <div className="hint mb-16">No documents uploaded yet.</div>
      ) : (
        <div className="mb-16">
          {documents.map((d) => (
            <div className="brand-doc-row" key={d.id}>
              <Icon name="paperclip" size={16} />
              <div className="brand-doc-meta">
                <div className="fw-600 text-sm">{d.name}</div>
                <div className="text-xs text-muted">
                  {fmtFileSize(d.file_size)} · {fmtDate(d.uploaded_at)}
                </div>
              </div>
              <button type="button" className="btn btn-secondary btn-sm" disabled={busyId === d.id} onClick={() => handleDownload(d.id, d.file_path)}>
                <Icon name="download" size={13} />
              </button>
              <button type="button" className="btn btn-secondary btn-sm" disabled={busyId === d.id} onClick={() => handleDelete(d.id)}>
                <Icon name="trash" size={13} />
              </button>
            </div>
          ))}
        </div>
      )}
      <form action={formAction} className="input-row" style={{ alignItems: "flex-end" }}>
        <div className="field" style={{ flex: 1, marginBottom: 0 }}>
          <label htmlFor="document_file">Upload Document</label>
          <input id="document_file" name="document_file" type="file" accept=".pdf,.doc,.docx,.jpg,.jpeg,.png" required />
        </div>
        <button className="btn btn-gold" type="submit" disabled={pending}>
          {pending ? "Uploading…" : "Upload"}
        </button>
      </form>
      <div className="hint mt-8">PDF, Word, JPG or PNG · up to 10MB. Only visible to you and BrandGills admins.</div>
    </div>
  );
}
