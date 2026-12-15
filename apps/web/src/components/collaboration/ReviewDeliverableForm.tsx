"use client";

import { useState, useTransition } from "react";
import { reviewDeliverable } from "@/lib/actions/collaboration";
import { fmtRelativeTime } from "@/lib/format";
import { Icon } from "@/components/icons/Icon";
import { SubmissionLinkButton } from "./SubmissionLinkButton";
import { DeliverableAttachments } from "./DeliverableAttachments";
import type { DeliverableAttachment } from "@/lib/deliverables";
import { AiTextarea } from "@/components/ai/AiTextarea";

interface Deliverable {
  id: string;
  type: string;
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

/** One deliverable's own review box — approving or requesting a revision
 *  here never touches the other deliverables in the list, so a brand can
 *  work through submissions as they come in instead of all at once. */
export function ReviewDeliverableForm({ deliverable }: { deliverable: Deliverable }) {
  const [feedback, setFeedback] = useState("");
  const [pending, startTransition] = useTransition();
  const canReview = deliverable.status === "submitted" || deliverable.status === "under_review";

  return (
    <div className="deliverable-box">
      <div className="deliverable-box-header">
        <span className="deliverable-box-type">{deliverable.type}</span>
        <span className={`badge badge-${STATUS_TONE[deliverable.status] ?? "neutral"}`}>{STATUS_LABEL[deliverable.status] ?? deliverable.status}</span>
      </div>

      <div className="deliverable-box-submitted">
        {deliverable.submission_url && <SubmissionLinkButton url={deliverable.submission_url} />}
        <span className="text-xs text-muted">
          {deliverable.status === "revision_requested" ? "Sent back" : deliverable.status === "approved" ? "Approved" : "Submitted"}{" "}
          {fmtRelativeTime(deliverable.updated_at)}
        </span>
        <DeliverableAttachments files={deliverable.attachments ?? []} />
        {deliverable.creator_notes && (
          <div className="dl-note">
            <small>Creator&apos;s note</small>
            {deliverable.creator_notes}
          </div>
        )}
        {deliverable.feedback && (
          <div className="deliverable-box-feedback">
            <Icon name="chat" size={11} /> <b>Your feedback:</b> {deliverable.feedback}
          </div>
        )}
      </div>

      {canReview && (
        <div className="deliverable-box-form">
          <AiTextarea
            value={feedback} suggest="deliverable_feedback"
            onChange={(e) => setFeedback(e.target.value)}
            placeholder="Feedback (required if requesting revisions)"
            rows={2}
          />
          <div className="flex gap-8">
            <button
              type="button"
              className="btn btn-gold btn-sm"
              disabled={pending}
              onClick={() => startTransition(() => reviewDeliverable(deliverable.id, "approve"))}
            >
              Approve
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={pending || !feedback.trim()}
              onClick={() => startTransition(() => reviewDeliverable(deliverable.id, "revise", feedback.trim()))}
            >
              Request Revision
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
