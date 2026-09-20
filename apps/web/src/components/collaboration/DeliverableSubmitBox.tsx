"use client";

import { useActionState } from "react";
import { submitDeliverable, type ActionState } from "@/lib/actions/collaboration";
import { fmtRelativeTime } from "@/lib/format";
import { Icon } from "@/components/icons/Icon";

export interface ExistingDeliverable {
  status: string;
  submission_url: string | null;
  feedback: string | null;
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

/** One deliverable's own box — its own form, own submit button, own
 *  status. Submitting one never touches the others: each is independent,
 *  so a creator can turn these in over several days instead of all at
 *  once. */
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
  const isOpenForSubmission = !existing || existing.status === "revision_requested";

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
          {existing.submission_url && (
            <a href={existing.submission_url} target="_blank" rel="noreferrer" className="deliverable-box-link">
              <Icon name="link" size={12} /> {existing.submission_url}
            </a>
          )}
          <span className="text-xs text-muted">
            {existing.status === "revision_requested" ? "Sent back for revision" : "Submitted"} {fmtRelativeTime(existing.updated_at)}
          </span>
          {existing.feedback && existing.status === "revision_requested" && (
            <div className="deliverable-box-feedback">
              <Icon name="chat" size={11} /> {existing.feedback}
            </div>
          )}
        </div>
      )}

      {isOpenForSubmission && (
        <form action={formAction} className="deliverable-box-form">
          <input type="hidden" name="collaboration_id" value={collaborationId} />
          <input type="hidden" name="type" value={type} />
          {state?.error && <div className="auth-error mb-8">{state.error}</div>}
          <input name="submission_url" type="url" placeholder="https://instagram.com/p/…" required disabled={editableType && !type.trim()} />
          <textarea name="notes" placeholder="Notes for the brand (optional)" rows={2} />
          <button className="btn btn-gold btn-sm" type="submit" disabled={pending || (editableType && !type.trim())}>
            {pending ? "Submitting…" : existing?.status === "revision_requested" ? "Resubmit" : "Submit"}
          </button>
        </form>
      )}
    </div>
  );
}
