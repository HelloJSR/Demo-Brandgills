"use client";

import { useActionState, useCallback, useState } from "react";
import { openSupportTicket, replyToSupportTicket, type ActionState } from "@/lib/actions/support";
import { Icon } from "@/components/icons/Icon";
import { Modal } from "@/components/ui/Modal";
import { SUPPORT_CATEGORIES, type SupportCategory } from "@brandgills/shared";
import { AiTextarea } from "@/components/ai/AiTextarea";

import { SUPPORT_CATEGORY_LABEL as CATEGORY_LABEL } from "@/lib/support-meta";

export interface TicketPreset {
  category?: SupportCategory;
  subject?: string;
  collaborationId?: string;
  /** Shown as context, e.g. "Collaboration with Luxeva Cosmetics". */
  collaborationLabel?: string;
}

/** "Add ticket" button + popup with the new-ticket form. Opens on its own
 *  when the page was reached with a preset (quick-help tile, "Report a
 *  problem" on a collaboration), so the pre-filled form is right there. */
export function NewTicketButton({ preset }: { preset?: TicketPreset }) {
  const [open, setOpen] = useState(!!preset);
  const close = useCallback(() => setOpen(false), []);
  return (
    <>
      <button type="button" className="btn btn-gold btn-sm" onClick={() => setOpen(true)}>
        <Icon name="plus" size={14} /> Add ticket
      </button>
      <Modal open={open} onClose={close} title="Open a new ticket">
        <p className="text-sm text-muted mb-16">Tell us what happened — include links or amounts if it&apos;s about a payment.</p>
        <NewTicketForm key={preset?.collaborationId ?? preset?.category ?? "new"} preset={preset} />
      </Modal>
    </>
  );
}

export function NewTicketForm({ preset }: { preset?: TicketPreset }) {
  const [state, formAction, pending] = useActionState<ActionState, FormData>(openSupportTicket, undefined);
  return (
    <form action={formAction}>
      {preset?.collaborationId && (
        <>
          <input type="hidden" name="collaboration_id" value={preset.collaborationId} />
          <div className="ticket-context">
            <Icon name="collab" size={14} /> Linked to: <b>{preset.collaborationLabel ?? "your collaboration"}</b>
          </div>
        </>
      )}
      <div className="field">
        <label>Category</label>
        <select name="category" defaultValue={preset?.category ?? "other"}>
          {SUPPORT_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {CATEGORY_LABEL[c]}
            </option>
          ))}
        </select>
      </div>
      <div className="field">
        <label>Subject</label>
        <input name="subject" maxLength={150} required defaultValue={preset?.subject} />
      </div>
      <div className="field">
        <label>Describe the issue</label>
        <AiTextarea
          name="body"
          rows={5}
          required
          placeholder={preset?.category === "dispute" ? "What went wrong, what you expected, and what you'd like BrandGills to do (e.g. release payment, refund, extend deadline)." : undefined}
        />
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
        <AiTextarea name="body" rows={3} placeholder="Write a reply…" required />
      </div>
      {state?.error && <div className="auth-error mb-8">{state.error}</div>}
      <button type="submit" className="btn btn-gold btn-sm" disabled={pending}>
        {pending ? "Sending…" : "Send reply"}
      </button>
    </form>
  );
}
