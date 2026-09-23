"use client";

import { useActionState } from "react";
import { openSupportTicket, replyToSupportTicket, type ActionState } from "@/lib/actions/support";
import { SUPPORT_CATEGORIES } from "@brandgills/shared";

const CATEGORY_LABEL: Record<string, string> = {
  account: "Account & login",
  payment: "Payments & wallet",
  campaign: "Campaigns",
  collaboration: "Collaborations",
  dispute: "Dispute with a brand/creator",
  technical: "Technical problem",
  feedback: "Feedback / suggestion",
  other: "Something else",
};

export function NewTicketForm() {
  const [state, formAction, pending] = useActionState<ActionState, FormData>(openSupportTicket, undefined);
  return (
    <form action={formAction}>
      <div className="field">
        <label>Category</label>
        <select name="category" defaultValue="other">
          {SUPPORT_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {CATEGORY_LABEL[c]}
            </option>
          ))}
        </select>
      </div>
      <div className="field">
        <label>Subject</label>
        <input name="subject" maxLength={150} required />
      </div>
      <div className="field">
        <label>Describe the issue</label>
        <textarea name="body" rows={5} required />
      </div>
      {state?.error && <div className="auth-error mb-8">{state.error}</div>}
      <button type="submit" className="btn btn-gold" disabled={pending}>
        {pending ? "Sending…" : "Open ticket"}
      </button>
    </form>
  );
}

export function TicketReplyForm({ ticketId }: { ticketId: string }) {
  const [state, formAction, pending] = useActionState<ActionState, FormData>(replyToSupportTicket.bind(null, ticketId), undefined);
  return (
    <form action={formAction}>
      <div className="field">
        <textarea name="body" rows={3} placeholder="Write a reply…" required />
      </div>
      {state?.error && <div className="auth-error mb-8">{state.error}</div>}
      <button type="submit" className="btn btn-gold btn-sm" disabled={pending}>
        {pending ? "Sending…" : "Send reply"}
      </button>
    </form>
  );
}
