"use client";

import { useActionState } from "react";
import { Icon, type IconName } from "@/components/icons/Icon";
import { activateWhatsApp, type WaActionState } from "@/lib/actions/whatsapp";
import { WA_BUSINESS_CATEGORIES } from "@/lib/whatsapp/types";

const HANDLED: { icon: IconName; title: string; text: string }[] = [
  { icon: "shield", title: "Meta business verification", text: "BrandGills is already a verified WhatsApp Business provider. You don't open a Meta business account." },
  { icon: "link", title: "WhatsApp API setup", text: "No developer app, access tokens or webhooks. The connection is ours and you send through it." },
  { icon: "agreement", title: "Template approvals", text: "Write your message here. We submit it to WhatsApp for review and show you the result." },
  { icon: "reports", title: "Delivery and replies", text: "Sent, delivered and read receipts, plus customer replies, land in your inbox automatically." },
];

const STEPS = ["Switch WhatsApp on", "Add your contacts", "Send your first campaign"];

export function WaActivate({ defaultName, live }: { defaultName: string; live: boolean }) {
  const [state, action, pending] = useActionState<WaActionState, FormData>(activateWhatsApp, undefined);

  return (
    <div className="wa wa-activate">
      <section className="wa-hero">
        <span className="wa-chip verified">
          <Icon name="shield" size={12} /> {live ? "Meta-verified via BrandGills" : "No Meta setup needed"}
        </span>
        <h1>Run WhatsApp campaigns without touching Meta</h1>
        <p>
          WhatsApp normally asks every business to verify with Meta, set up an API app and get each message approved. BrandGills has done that once, for everyone. You switch it on here and start messaging your
          customers.
        </p>
        <ol className="wa-steps">
          {STEPS.map((s, i) => (
            <li key={s}>
              <b>{i + 1}</b>
              {s}
            </li>
          ))}
        </ol>
      </section>

      <div className="wa-activate-grid">
        <section className="wa-card">
          <h3>What BrandGills handles for you</h3>
          <ul className="wa-handled">
            {HANDLED.map((h) => (
              <li key={h.title}>
                <span>
                  <Icon name={h.icon} size={15} />
                </span>
                <div>
                  <b>{h.title}</b>
                  <small>{h.text}</small>
                </div>
              </li>
            ))}
          </ul>
        </section>

        <section className="wa-card">
          <h3>Switch WhatsApp on</h3>
          <p className="wa-muted">Takes under a minute. You can change these later in Settings.</p>
          <form action={action} className="wa-form">
            <div className="field">
              <label htmlFor="wa_display_name">
                Business name customers see <span className="req">*</span>
              </label>
              <input id="wa_display_name" name="display_name" type="text" defaultValue={defaultName} maxLength={60} required placeholder="GlowTech Skincare" />
            </div>
            <div className="field">
              <label htmlFor="wa_category">Business category</label>
              <select id="wa_category" name="business_category" defaultValue="">
                <option value="">Select a category</option>
                {WA_BUSINESS_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="wa_about">Short description</label>
              <input id="wa_about" name="about" type="text" maxLength={140} placeholder="Clean skincare, delivered across the UAE" />
            </div>
            <label className="wa-consent">
              <input type="checkbox" name="consent" required />
              <span>I&apos;ll only message people who agreed to hear from my business on WhatsApp, and I&apos;ll honour opt-out requests.</span>
            </label>
            {state?.error && <div className="auth-error">{state.error}</div>}
            <button type="submit" className="btn btn-gold btn-block" disabled={pending}>
              <Icon name="rocket" size={14} /> {pending ? "Switching on…" : "Switch WhatsApp on"}
            </button>
            {!live && <p className="wa-muted wa-small">This server is in test mode: you can set everything up, and messages go out once BrandGills&apos; WhatsApp line is connected.</p>}
          </form>
        </section>
      </div>
    </div>
  );
}
