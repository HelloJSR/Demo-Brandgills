"use client";

import { useState, useTransition } from "react";
import { reviewApplication } from "@/lib/actions/applications";
import { initialsOf } from "@/lib/format";
import { APPLICATION_STATUS_LABEL, type ApplicationStatus } from "@brandgills/shared";

export function ApplicationReviewRow({
  applicationId,
  creatorName,
  campaignTitle,
  quote,
  notes,
  status,
  appliedAt,
}: {
  applicationId: string;
  creatorName: string;
  campaignTitle: string;
  quote: string | null;
  notes: string | null;
  status: ApplicationStatus;
  appliedAt: string;
}) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const isPending = status === "applied" || status === "under_review";

  function act(decision: "select" | "reject") {
    setError(null);
    startTransition(async () => {
      const result = await reviewApplication(applicationId, decision);
      if (result?.error) setError(result.error);
    });
  }

  return (
    <div className="application-row">
      <div className="avatar sz-36">{initialsOf(creatorName)}</div>
      <div className="application-row-body">
        <div className="fw-600">{creatorName}</div>
        <div className="cr-meta">
          Applied to <b>{campaignTitle}</b> · {appliedAt}
        </div>
        {notes && <div className="application-notes">{notes}</div>}
        {quote && <div className="application-notes">Requested rate: {quote}</div>}
        {error && <div className="auth-error mb-8">{error}</div>}
      </div>
      <div className="application-row-actions">
        {isPending ? (
          <>
            <button className="btn btn-gold btn-sm" type="button" disabled={pending} onClick={() => act("select")}>
              Approve
            </button>
            <button className="btn btn-secondary btn-sm" type="button" disabled={pending} onClick={() => act("reject")}>
              Reject
            </button>
          </>
        ) : (
          <span className={`badge ${status === "selected" ? "badge-success" : "badge-neutral"}`}>{APPLICATION_STATUS_LABEL[status]}</span>
        )}
      </div>
    </div>
  );
}
