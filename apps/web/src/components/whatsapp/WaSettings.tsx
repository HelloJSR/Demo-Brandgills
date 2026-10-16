"use client";

import { useActionState, useState } from "react";
import { Icon } from "@/components/icons/Icon";
import { requestDedicatedNumber, saveWaSettings, type WaActionState } from "@/lib/actions/whatsapp";
import { WA_BUSINESS_CATEGORIES, formatPhone, type WaAccount, type WaLabel, type WaQuickReply } from "@/lib/whatsapp/types";
import { WaAutoReplyModal, WaLabelsModal, WaQuickRepliesModal } from "@/components/whatsapp/WaInboxSettings";
import { fmtDate } from "@/lib/format";

const RULES = [
  "Message only people who agreed to hear from you on WhatsApp.",
  "Every campaign uses a template WhatsApp has approved.",
  "Free-form replies work for 24 hours after a customer's last message.",
  "Anyone who replies with an opt-out word stops receiving your campaigns automatically.",
];

export function WaSettings({ account, live, labels, quickReplies }: { account: WaAccount; live: boolean; labels: WaLabel[]; quickReplies: WaQuickReply[] }) {
  const [state, action, pending] = useActionState<WaActionState, FormData>(saveWaSettings, undefined);
  const [reqState, reqAction, requesting] = useActionState<WaActionState, FormData>(requestDedicatedNumber, undefined);
  const [modal, setModal] = useState<"labels" | "quick" | "auto" | null>(null);

  return (
    <div className="wa-page wa-settings">
      <div className="wa-grid-2">
        <section className="wa-card">
          <h3>Sender profile</h3>
          <p className="wa-muted">What customers see when your message arrives.</p>
          <form action={action} className="wa-form">
            <div className="field">
              <label htmlFor="ws_name">
                Business name <span className="req">*</span>
              </label>
              <input id="ws_name" name="display_name" defaultValue={account.display_name} maxLength={60} required />
            </div>
            <div className="field">
              <label htmlFor="ws_category">Business category</label>
              <select id="ws_category" name="business_category" defaultValue={account.business_category ?? ""}>
                <option value="">Select a category</option>
                {WA_BUSINESS_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="ws_about">Short description</label>
              <input id="ws_about" name="about" defaultValue={account.about ?? ""} maxLength={140} />
            </div>
            <div className="field">
              <label htmlFor="ws_optout">Opt-out words</label>
              <input id="ws_optout" name="optout_keywords" defaultValue={account.optout_keywords.join(", ")} maxLength={200} />
              <div className="hint">Comma separated. A customer who replies with one of these is unsubscribed.</div>
            </div>
            <label className="wa-consent">
              <input type="checkbox" name="paused" defaultChecked={account.status === "paused"} />
              <span>Pause WhatsApp. No campaigns or replies go out while paused.</span>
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
            <h3>Your WhatsApp line</h3>
            <ul className="wa-facts">
              <li>
                <span>Provider</span>
                <b>
                  <Icon name="shield" size={13} /> {live ? "BrandGills (Meta-verified)" : "BrandGills"}
                </b>
              </li>
              <li>
                <span>Connection</span>
                <b>{live ? "Live" : "Test mode"}</b>
              </li>
              <li>
                <span>Sending from</span>
                <b>{account.sender_mode === "dedicated" && account.dedicated_phone ? formatPhone(account.dedicated_phone) : "BrandGills shared line"}</b>
              </li>
              <li>
                <span>Switched on</span>
                <b>{fmtDate(account.created_at)}</b>
              </li>
            </ul>
          </section>

          <section className="wa-card">
            <h3>Inbox tools</h3>
            <p className="wa-muted">How your team organises chats and answers faster.</p>
            <ul className="wa-manage-list">
              <li>
                <span className="wa-quick">
                  <b>Labels</b>
                  <small>{labels.length ? `${labels.length} label${labels.length === 1 ? "" : "s"}` : "Colour-coded tags for chats"}</small>
                </span>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setModal("labels")}>
                  Manage
                </button>
              </li>
              <li>
                <span className="wa-quick">
                  <b>Quick replies</b>
                  <small>{quickReplies.length ? `${quickReplies.length} saved answer${quickReplies.length === 1 ? "" : "s"}` : "Saved answers you insert with /"}</small>
                </span>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setModal("quick")}>
                  Manage
                </button>
              </li>
              <li>
                <span className="wa-quick">
                  <b>Greeting &amp; away messages</b>
                  <small>
                    Greeting {account.greeting_enabled && account.welcome_reply ? "on" : "off"} · Away {account.away_enabled ? "on" : "off"}
                  </small>
                </span>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setModal("auto")}>
                  Manage
                </button>
              </li>
            </ul>
          </section>

          <section className="wa-card">
            <h3>Want your own number?</h3>
            <p className="wa-muted">
              By default your messages go out from BrandGills&apos; shared verified line, with your business name in the message. If you&apos;d rather send from your own number, we register it on our verified account for you. It
              must be a number that isn&apos;t using WhatsApp already.
            </p>
            {account.dedicated_requested_at && account.sender_mode !== "dedicated" ? (
              <div className="wa-notice ok">
                Requested {fmtDate(account.dedicated_requested_at)} for {account.dedicated_phone ? formatPhone(account.dedicated_phone) : "your number"}. BrandGills will confirm here once it&apos;s registered.
              </div>
            ) : account.sender_mode === "dedicated" ? (
              <div className="wa-notice ok">Your own number is active.</div>
            ) : (
              <form action={reqAction} className="wa-inline-form">
                <input name="dedicated_phone" type="tel" placeholder="+971 50 123 4567" aria-label="Number to register" maxLength={30} required />
                <button type="submit" className="btn btn-secondary" disabled={requesting}>
                  {requesting ? "Sending…" : "Request"}
                </button>
              </form>
            )}
            {reqState?.error && <div className="auth-error">{reqState.error}</div>}
            {reqState?.success && <div className="wa-notice ok">{reqState.success}</div>}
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
      {modal === "labels" && <WaLabelsModal labels={labels} onClose={() => setModal(null)} />}
      {modal === "quick" && <WaQuickRepliesModal quickReplies={quickReplies} onClose={() => setModal(null)} />}
      {modal === "auto" && <WaAutoReplyModal account={account} onClose={() => setModal(null)} />}
    </div>
  );
}
