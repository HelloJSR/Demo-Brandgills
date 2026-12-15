"use client";

import { useActionState, useState } from "react";
import { Icon } from "@/components/icons/Icon";
import { contactSupportFromStatus, type ContactState } from "./actions";
import { FieldSuggest } from "@/components/ui/FieldSuggest";

// Account-status page: a message to the support team, plus their email / phone.
export function ContactSupport({ email, phone, hasThread }: { email: string; phone: string; hasThread: boolean }) {
  const [state, action, pending] = useActionState<ContactState, FormData>(contactSupportFromStatus, undefined);
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const show = open || !!state?.error;

  return (
    <div className="acs-support">
      {state?.success ? (
        <div className="acs-ok" role="status">
          <Icon name="checkCircle" size={16} /> {state.success}
        </div>
      ) : show ? (
        <form action={action} className="acs-form">
          <label htmlFor="acs-body">{hasThread ? "Write to support again" : "Message to support"}</label>
          <textarea id="acs-body" name="body" rows={4} maxLength={4000} value={text} onChange={(e) => setText(e.target.value)} placeholder="Tell us what happened and how we can reach you." required autoFocus />
          <FieldSuggest kind="support_message" />
          {state?.error && (
            <div className="auth-error" role="alert">
              {state.error}
            </div>
          )}
          <div className="acs-form-acts">
            <button type="button" className="btn btn-secondary" onClick={() => setOpen(false)} disabled={pending}>
              Cancel
            </button>
            <button type="submit" className="btn btn-gold" disabled={pending || text.trim().length < 10}>
              {pending ? "Sending…" : "Send message"}
            </button>
          </div>
        </form>
      ) : (
        <button type="button" className="btn btn-gold btn-block" onClick={() => setOpen(true)}>
          <Icon name="chat" size={15} /> Contact support
        </button>
      )}
      {(email || phone) && (
        <div className="acs-ways">
          {email && (
            <a href={`mailto:${email}`}>
              <Icon name="mail" size={14} /> {email}
            </a>
          )}
          {phone && (
            <a href={`tel:${phone.replace(/[^+\d]/g, "")}`}>
              <Icon name="phone" size={14} /> {phone}
            </a>
          )}
        </div>
      )}
    </div>
  );
}
