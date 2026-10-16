"use client";

import { useActionState } from "react";
import { Icon } from "@/components/icons/Icon";
import { saveEmailSettings, type EmailActionState } from "@/lib/actions/email-suite";
import type { EmailSettings } from "@/lib/email-suite/types";

const RULES = [
  "Only email people who agreed to hear from you.",
  "Every marketing email carries an unsubscribe link; people who use it are never mailed again.",
  "Emails go out under your sender name, from BrandGills' verified address.",
  "Replies come to your reply-to address, so use an inbox your team reads.",
];

export function EmailSettingsForm({ settings, defaultName, live }: { settings: EmailSettings | null; defaultName: string; live: boolean }) {
  const [state, action, pending] = useActionState<EmailActionState, FormData>(saveEmailSettings, undefined);

  return (
    <div className="wa-page wa-settings">
      <div className="wa-grid-2">
        <section className="wa-card">
          <h3>Sender profile</h3>
          <p className="wa-muted">What people see when your email arrives.</p>
          <form action={action} className="wa-form">
            <div className="field">
              <label htmlFor="es_name">
                Sender name <span className="req">*</span>
              </label>
              <input id="es_name" name="sender_name" defaultValue={settings?.sender_name ?? defaultName} maxLength={60} required />
            </div>
            <div className="field">
              <label htmlFor="es_reply">Reply-to address</label>
              <input id="es_reply" name="reply_to" type="email" defaultValue={settings?.reply_to ?? ""} maxLength={200} placeholder="hello@yourbrand.com" />
              <div className="hint">When someone replies, it lands here.</div>
            </div>
            <div className="field">
              <label htmlFor="es_sig">Signature</label>
              <textarea id="es_sig" name="signature" rows={3} defaultValue={settings?.signature ?? ""} maxLength={400} placeholder={"Warm regards,\nTeam " + defaultName} />
            </div>
            <div className="field">
              <label htmlFor="es_footer">Footer line</label>
              <input id="es_footer" name="footer" defaultValue={settings?.footer ?? ""} maxLength={300} placeholder="Company name, postal address" />
              <div className="hint">Shown under every campaign, next to the unsubscribe link. Many countries require a postal address.</div>
            </div>
            <label className="wa-consent">
              <input type="checkbox" name="paused" defaultChecked={settings?.paused ?? false} />
              <span>Pause Email. Nothing goes out while paused; new emails wait in the queue.</span>
            </label>
            {state?.error && <div className="auth-error">{state.error}</div>}
            {state?.success && <div className="wa-notice ok">{state.success}</div>}
            <div className="wa-form-actions">
              <button type="submit" className="btn btn-gold" disabled={pending}>
                {pending ? "Saving…" : "Save settings"}
              </button>
            </div>
          </form>
        </section>

        <div className="wa-stack">
          <section className="wa-card">
            <h3>Your email line</h3>
            <ul className="wa-facts">
              <li>
                <span>Provider</span>
                <b>
                  <Icon name="shield" size={13} /> BrandGills
                </b>
              </li>
              <li>
                <span>Connection</span>
                <b>{live ? "Live" : "Test mode"}</b>
              </li>
              <li>
                <span>Status</span>
                <b>{settings?.paused ? "Paused" : "Active"}</b>
              </li>
            </ul>
            {!live && <p className="wa-muted wa-small">In test mode emails are saved as queued. They are sent automatically once the connection is live.</p>}
          </section>

          <section className="wa-card">
            <h3>Rules that keep your sending healthy</h3>
            <ul className="wa-rules">
              {RULES.map((r) => (
                <li key={r}>
                  <Icon name="check" size={12} /> {r}
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>
    </div>
  );
}
