"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { reviewDeliverable } from "@/lib/actions/collaboration";

interface Deliverable {
  id: string;
  type: string;
  submission_url: string | null;
}

export function ReviewDeliverableForm({ deliverable, collaborationId }: { deliverable: Deliverable; collaborationId: string }) {
  const [feedback, setFeedback] = useState("");
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  return (
    <div className="card" style={{ maxWidth: 640 }}>
      <div className="field">
        <label>Submission</label>
        <div className="text-sm">
          <b>{deliverable.type}</b>
          {deliverable.submission_url && (
            <>
              {" — "}
              <a href={deliverable.submission_url} target="_blank" rel="noreferrer" style={{ color: "var(--color-gold-light)" }}>
                {deliverable.submission_url}
              </a>
            </>
          )}
        </div>
      </div>
      <div className="field">
        <label htmlFor="feedback">Feedback (required if requesting revisions)</label>
        <textarea id="feedback" value={feedback} onChange={(e) => setFeedback(e.target.value)} placeholder="What needs to change?" />
      </div>
      <div className="flex gap-10">
        <button
          type="button"
          className="btn btn-gold"
          disabled={pending}
          onClick={() =>
            startTransition(async () => {
              await reviewDeliverable(deliverable.id, "approve");
              router.push(`/brand/collaborations/${collaborationId}`);
            })
          }
        >
          Approve
        </button>
        <button
          type="button"
          className="btn btn-secondary"
          disabled={pending || !feedback.trim()}
          onClick={() =>
            startTransition(async () => {
              await reviewDeliverable(deliverable.id, "revise", feedback.trim());
              router.push(`/brand/collaborations/${collaborationId}`);
            })
          }
        >
          Request Revision
        </button>
      </div>
    </div>
  );
}
