"use client";

import { useRef } from "react";
import { EMAIL_PLACEHOLDERS, EMAIL_SAMPLES, fillEmail } from "@/lib/email-suite/types";
import { FieldSuggest } from "@/components/ui/FieldSuggest";

// The subject + message fields shared by templates, campaigns and automations:
// placeholder chips that insert at the cursor, starter messages, and a live
// preview of how the email reads for one person.

export function EmailPreview({ subject, body, brandName, sender }: { subject: string; body: string; brandName: string; sender: string }) {
  const vars = { name: "Aditi Sharma", brandName };
  const text = fillEmail(body, vars).trim();
  return (
    <div className="em-preview" aria-label="Email preview">
      <div className="em-preview-bar">
        <span>
          <b>{sender || brandName}</b>
          <small>to aditi@example.com</small>
        </span>
      </div>
      <div className="em-preview-subject">{fillEmail(subject, vars).trim() || <i>Subject line</i>}</div>
      <div className="em-preview-body">
        {text ? (
          text.split(/\n{2,}/).map((p, i) => <p key={i}>{p}</p>)
        ) : (
          <p>
            <i>Your message will appear here.</i>
          </p>
        )}
      </div>
    </div>
  );
}

export function EmailMessageFields({
  subject,
  body,
  onSubject,
  onBody,
  brandName,
  sender,
  samples = true,
  idPrefix = "em",
}: {
  subject: string;
  body: string;
  onSubject: (v: string) => void;
  onBody: (v: string) => void;
  brandName: string;
  sender: string;
  samples?: boolean;
  idPrefix?: string;
}) {
  const bodyRef = useRef<HTMLTextAreaElement>(null);

  function insert(token: string) {
    const el = bodyRef.current;
    if (!el) return onBody((body + token).slice(0, 5000));
    const start = el.selectionStart ?? body.length;
    const end = el.selectionEnd ?? body.length;
    const next = (body.slice(0, start) + token + body.slice(end)).slice(0, 5000);
    onBody(next);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + token.length, start + token.length);
    });
  }

  return (
    <div className="em-fields">
      <div className="em-fields-edit">
        {samples && (
          <div className="field">
            <label>Start from a sample</label>
            <div className="em-chips">
              {EMAIL_SAMPLES.map((s) => (
                <button
                  type="button"
                  key={s.name}
                  className="em-chip"
                  title={s.hint}
                  onClick={() => {
                    onSubject(s.subject);
                    onBody(s.body);
                  }}
                >
                  {s.name}
                </button>
              ))}
            </div>
          </div>
        )}
        <div className="field">
          <label htmlFor={`${idPrefix}_subject`}>
            Subject <span className="req">*</span>
          </label>
          <input id={`${idPrefix}_subject`} value={subject} maxLength={200} onChange={(e) => onSubject(e.target.value)} placeholder="e.g. Welcome to {{brand_name}}, {{first_name}}!" />
          <FieldSuggest kind="email_subject" starters />
        </div>
        <div className="field">
          <label htmlFor={`${idPrefix}_body`}>
            Message <span className="req">*</span>
          </label>
          <textarea id={`${idPrefix}_body`} ref={bodyRef} rows={9} value={body} maxLength={5000} onChange={(e) => onBody(e.target.value)} placeholder={"Hi {{first_name}},\n\nWrite your message here."} />
          <FieldSuggest kind="email_body" />
          <div className="em-chips em-insert">
            <span className="wa-muted">Insert</span>
            {EMAIL_PLACEHOLDERS.map((p) => (
              <button type="button" key={p.token} className="em-chip" onClick={() => insert(p.token)}>
                {p.label}
              </button>
            ))}
          </div>
        </div>
      </div>
      <EmailPreview subject={subject} body={body} brandName={brandName} sender={sender} />
    </div>
  );
}
