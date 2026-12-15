"use client";

import { useActionState, useRef, useState, useTransition } from "react";
import { submitDeliverable, type ActionState } from "@/lib/actions/collaboration";
import { createClient } from "@/lib/supabase/client";
import { fmtRelativeTime } from "@/lib/format";
import { Icon } from "@/components/icons/Icon";
import { SubmissionLinkButton } from "./SubmissionLinkButton";
import { DeliverableAttachments } from "./DeliverableAttachments";
import { DELIVERABLE_BUCKET, MAX_DELIVERABLE_FILES, MAX_DELIVERABLE_FILE_BYTES, type DeliverableAttachment } from "@/lib/deliverables";
import { AiTextarea } from "@/components/ai/AiTextarea";
import { setupPending } from "@/lib/setup-pending";

export interface ExistingDeliverable {
  status: string;
  submission_url: string | null;
  feedback: string | null;
  creator_notes?: string | null;
  attachments?: DeliverableAttachment[];
  updated_at: string;
}

const STATUS_LABEL: Record<string, string> = {
  submitted: "Submitted",
  under_review: "Under Review",
  revision_requested: "Revision Requested",
  approved: "Approved",
  rejected: "Rejected",
};
const STATUS_TONE: Record<string, string> = {
  submitted: "warning",
  under_review: "warning",
  revision_requested: "danger",
  approved: "success",
  rejected: "danger",
};
const ACCEPT = "image/*,video/*,application/pdf";

function fmtSize(bytes: number): string {
  return bytes >= 1024 * 1024 ? `${(bytes / (1024 * 1024)).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

/** One deliverable's own box — its own form, own submit button, own
 *  status. Submitting one never touches the others: each is independent,
 *  so a creator can turn these in over several days instead of all at
 *  once. Files go straight from the browser to storage (so large videos
 *  work), then the action records them. */
export function DeliverableSubmitBox({
  collaborationId,
  type,
  editableType,
  onTypeChange,
  existing,
  onRemove,
}: {
  collaborationId: string;
  type: string;
  editableType: boolean;
  onTypeChange?: (value: string) => void;
  existing: ExistingDeliverable | null;
  onRemove?: () => void;
}) {
  const [state, formAction, pending] = useActionState<ActionState, FormData>(submitDeliverable, undefined);
  const [, startTransition] = useTransition();
  const [files, setFiles] = useState<File[]>([]);
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState<string | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const isOpenForSubmission = !existing || existing.status === "revision_requested";
  const busy = pending || uploading !== null;
  const typeMissing = editableType && !type.trim();

  function addFiles(list: FileList | null) {
    if (!list) return;
    setLocalError(null);
    const next = [...files];
    for (const f of Array.from(list)) {
      if (!/^(image|video)\//.test(f.type) && f.type !== "application/pdf") {
        setLocalError(`"${f.name}" isn't an image, video or PDF.`);
        continue;
      }
      if (f.size > MAX_DELIVERABLE_FILE_BYTES) {
        setLocalError(`"${f.name}" is over ${MAX_DELIVERABLE_FILE_BYTES / (1024 * 1024)} MB.`);
        continue;
      }
      if (next.length >= MAX_DELIVERABLE_FILES) {
        setLocalError(`Attach up to ${MAX_DELIVERABLE_FILES} files.`);
        break;
      }
      if (!next.some((x) => x.name === f.name && x.size === f.size)) next.push(f);
    }
    setFiles(next);
  }

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const fd = new FormData(form);
    const link = String(fd.get("submission_url") ?? "").trim();
    if (!link && files.length === 0) {
      setLocalError("Add a link to the live post, or upload the content files.");
      return;
    }
    setLocalError(null);

    const uploaded: DeliverableAttachment[] = [];
    if (files.length) {
      const supabase = createClient();
      for (let i = 0; i < files.length; i++) {
        const f = files[i];
        setUploading(`Uploading ${i + 1} of ${files.length} — ${f.name}`);
        const safe = f.name.replace(/[^\w.-]+/g, "_").slice(-80);
        const path = `${collaborationId}/${crypto.randomUUID()}-${safe}`;
        const { error } = await supabase.storage.from(DELIVERABLE_BUCKET).upload(path, f, { contentType: f.type, upsert: false });
        if (error) {
          setUploading(null);
          setLocalError(
            /bucket|not found/i.test(error.message)
              ? setupPending("File uploads aren't set up yet (run migration 0039).")
              : `Couldn't upload "${f.name}": ${error.message}`,
          );
          return;
        }
        uploaded.push({ url: supabase.storage.from(DELIVERABLE_BUCKET).getPublicUrl(path).data.publicUrl, name: f.name, type: f.type, size: f.size });
      }
      setUploading(null);
    }
    fd.set("attachments", JSON.stringify(uploaded));
    startTransition(() => formAction(fd));
    setFiles([]);
  }

  return (
    <div className="deliverable-box">
      <div className="deliverable-box-header">
        {editableType ? (
          <input
            className="deliverable-box-type-input"
            type="text"
            placeholder="e.g. Instagram Story"
            value={type}
            onChange={(e) => onTypeChange?.(e.target.value)}
          />
        ) : (
          <span className="deliverable-box-type">{type}</span>
        )}
        <div className="deliverable-box-header-right">
          {existing && <span className={`badge badge-${STATUS_TONE[existing.status] ?? "neutral"}`}>{STATUS_LABEL[existing.status] ?? existing.status}</span>}
          {editableType && !existing && onRemove && (
            <button type="button" className="deliverable-row-remove" onClick={onRemove} aria-label="Remove deliverable">
              <Icon name="close" size={13} />
            </button>
          )}
        </div>
      </div>

      {existing && (
        <div className="deliverable-box-submitted">
          <div className="flex gap-8" style={{ alignItems: "center", flexWrap: "wrap" }}>
            {existing.submission_url && <SubmissionLinkButton url={existing.submission_url} />}
            <span className="text-xs text-muted">
              {existing.status === "revision_requested" ? "Sent back for revision" : "Submitted"} {fmtRelativeTime(existing.updated_at)}
            </span>
          </div>
          <DeliverableAttachments files={existing.attachments ?? []} />
          {existing.creator_notes && (
            <div className="dl-note">
              <small>Your note</small>
              {existing.creator_notes}
            </div>
          )}
          {existing.feedback && existing.status === "revision_requested" && (
            <div className="deliverable-box-feedback">
              <Icon name="chat" size={11} /> <b>Brand feedback:</b> {existing.feedback}
            </div>
          )}
        </div>
      )}

      {isOpenForSubmission && (
        <form onSubmit={onSubmit} className="deliverable-box-form">
          <input type="hidden" name="collaboration_id" value={collaborationId} />
          <input type="hidden" name="type" value={type} />
          {(localError || state?.error) && <div className="auth-error mb-8">{localError ?? state?.error}</div>}
          {state?.success && !localError && <div className="dl-success">{state.success}</div>}

          <label className="dl-label" htmlFor={`link-${collaborationId}-${type}`}>
            Link to the live post <span>(optional if you upload files)</span>
          </label>
          <input id={`link-${collaborationId}-${type}`} name="submission_url" type="url" placeholder="https://instagram.com/p/…" disabled={typeMissing || busy} />

          <div
            className={`dl-drop${dragging ? " over" : ""}`}
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              addFiles(e.dataTransfer.files);
            }}
            onClick={() => inputRef.current?.click()}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && inputRef.current?.click()}
          >
            <Icon name="upload" size={18} />
            <b>Drop your content here or click to browse</b>
            <span>Videos, photos, screenshots of the post or its insights, PDFs · up to {MAX_DELIVERABLE_FILES} files, {MAX_DELIVERABLE_FILE_BYTES / (1024 * 1024)} MB each</span>
            <input
              ref={inputRef}
              type="file"
              accept={ACCEPT}
              multiple
              hidden
              onChange={(e) => {
                addFiles(e.target.files);
                e.target.value = "";
              }}
            />
          </div>

          {files.length > 0 && (
            <ul className="dl-picked">
              {files.map((f, i) => (
                <li key={`${f.name}-${f.size}`}>
                  <Icon name={f.type.startsWith("video/") ? "video" : f.type.startsWith("image/") ? "image" : "paperclip"} size={14} />
                  <span>{f.name}</span>
                  <small>{fmtSize(f.size)}</small>
                  <button type="button" onClick={() => setFiles(files.filter((_, j) => j !== i))} aria-label={`Remove ${f.name}`} disabled={busy}>
                    <Icon name="close" size={12} />
                  </button>
                </li>
              ))}
            </ul>
          )}

          <AiTextarea name="notes" suggest="deliverable_submit_note" placeholder="Note for the brand — caption used, posting time, anything they should know (optional)" rows={2} disabled={busy} />
          <div className="dl-actions">
            {uploading && (
              <span className="dl-progress">
                <span className="spinner" /> {uploading}
              </span>
            )}
            <button className="btn btn-gold btn-sm" type="submit" disabled={busy || typeMissing}>
              <Icon name="send" size={13} />
              {uploading ? "Uploading…" : pending ? "Submitting…" : existing?.status === "revision_requested" ? "Resubmit" : "Submit for review"}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
