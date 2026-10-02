"use client";

import { useActionState, useState } from "react";
import { rateCollaboration, type ActionState } from "@/lib/actions/collaboration";
import { Icon } from "@/components/icons/Icon";
import { AiTextarea } from "@/components/ai/AiTextarea";

export function RateForm({ collaborationId, otherPartyName }: { collaborationId: string; otherPartyName: string }) {
  const [state, formAction, pending] = useActionState<ActionState, FormData>(rateCollaboration, undefined);
  const [rating, setRating] = useState(5);

  return (
    <form action={formAction} className="card" style={{ maxWidth: 560 }}>
      <input type="hidden" name="collaboration_id" value={collaborationId} />
      <input type="hidden" name="rating" value={rating} />
      {state?.error && <div className="auth-error">{state.error}</div>}
      <div className="field">
        <label>How was working with {otherPartyName}?</label>
        <div className="flex gap-8">
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              key={n}
              type="button"
              className="icon-btn"
              onClick={() => setRating(n)}
              aria-label={`${n} star${n === 1 ? "" : "s"}`}
              style={{ color: n <= rating ? "var(--color-gold)" : "var(--color-border-strong)", width: 36, height: 36 }}
            >
              <Icon name="star" size={20} />
            </button>
          ))}
        </div>
      </div>
      <div className="field">
        <label htmlFor="comment">Comment (optional)</label>
        <AiTextarea id="comment" name="comment" placeholder="Share how the collaboration went" />
      </div>
      <button className="btn btn-gold" type="submit" disabled={pending}>
        {pending ? "Submitting…" : "Submit Rating"}
      </button>
    </form>
  );
}
