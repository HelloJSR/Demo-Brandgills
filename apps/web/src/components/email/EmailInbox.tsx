"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/icons/Icon";
import { Modal } from "@/components/ui/Modal";
import { sendDirectEmail } from "@/lib/actions/email-suite";
import { MESSAGE_STATUS, type EmailMessage } from "@/lib/email-suite/types";
import { fmtWhen } from "@/components/whatsapp/status";
import { tagColor } from "@/components/whatsapp/WaContacts";
import { FieldSuggest } from "@/components/ui/FieldSuggest";

interface Thread {
  email: string;
  name: string | null;
  last: EmailMessage;
  messages: EmailMessage[];
}

const KIND_LABEL: Record<EmailMessage["kind"], string> = { campaign: "Campaign", automation: "Automation", direct: "Direct" };
const initials = (t: { email: string; name: string | null }) =>
  ((t.name || t.email).replace(/@.*/, "").split(/[\s._-]+/).filter(Boolean).map((p) => p[0]).join("").slice(0, 2) || "?").toUpperCase();

/** Every email grouped by person (newest first), with each person's emails oldest to newest. */
function threadsOf(messages: EmailMessage[]): Thread[] {
  const map = new Map<string, Thread>();
  for (const m of messages) {
    const key = m.to_email.toLowerCase();
    const t = map.get(key);
    if (!t) map.set(key, { email: m.to_email, name: m.to_name, last: m, messages: [m] });
    else {
      t.messages.push(m);
      t.name ??= m.to_name;
    }
  }
  for (const t of map.values()) t.messages.reverse();
  return [...map.values()];
}

export function EmailInbox({ messages, people, base, sender, live }: { messages: EmailMessage[]; people: { email: string; name: string | null }[]; base: string; sender: string; live: boolean }) {
  const router = useRouter();
  const threads = threadsOf(messages);
  const [search, setSearch] = useState("");
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const [compose, setCompose] = useState<{ email: string; subject: string; body: string } | null>(null);
  const [reply, setReply] = useState({ subject: "", body: "" });
  const [error, setError] = useState("");
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, startBusy] = useTransition();

  const needle = search.trim().toLowerCase();
  const shown = threads.filter((t) => !needle || t.email.toLowerCase().includes(needle) || (t.name ?? "").toLowerCase().includes(needle) || t.messages.some((m) => m.subject.toLowerCase().includes(needle)));
  const active = threads.find((t) => t.email.toLowerCase() === activeKey) ?? shown[0] ?? null;

  function send(email: string, name: string | null, subject: string, body: string, done: () => void) {
    setError("");
    startBusy(async () => {
      const res = await sendDirectEmail({ email, name, subject, body });
      if (res?.error) return setError(res.error);
      done();
      setNotice({ ok: true, text: res?.success ?? "Done." });
      setActiveKey(email.toLowerCase());
      router.refresh();
    });
  }

  if (messages.length === 0 && !compose) {
    return (
      <div className="wa-page">
        <div className="wa-card wa-need">
          <Icon name="archive" size={32} />
          <b>Your email inbox is empty</b>
          <p className="wa-muted">Every email you send, from campaigns, automations or here, is listed by person. Replies go to the reply-to address in Email Settings.</p>
          <span className="wa-toolbar-actions">
            <button type="button" className="btn btn-gold" onClick={() => { setError(""); setCompose({ email: "", subject: "", body: "" }); }}>
              <Icon name="plus" size={13} /> New Email
            </button>
            <Link href={`${base}/campaigns/new`} className="btn btn-secondary">
              New Campaign
            </Link>
          </span>
        </div>
      </div>
    );
  }

  return (
    <div className="wa-page">
      {notice && <div className={`wa-notice ${notice.ok ? "ok" : "err"}`}>{notice.text}</div>}
      <section className="wa-card em-inbox">
        <aside className="em-inbox-list">
          <div className="em-inbox-tools">
            <label className="wa-search">
              <Icon name="search" size={14} />
              <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search people or subjects" aria-label="Search the email inbox" />
            </label>
            <button type="button" className="btn btn-gold btn-sm" onClick={() => { setError(""); setCompose({ email: "", subject: "", body: "" }); }}>
              <Icon name="plus" size={12} /> New
            </button>
          </div>
          <ul>
            {shown.map((t) => {
              const on = active?.email.toLowerCase() === t.email.toLowerCase();
              const st = MESSAGE_STATUS[t.last.status];
              return (
                <li key={t.email}>
                  <button type="button" className={on ? "on" : ""} onClick={() => { setActiveKey(t.email.toLowerCase()); setReply({ subject: "", body: "" }); setError(""); }}>
                    <span className="wa-cl-av" style={{ color: tagColor(t.name || t.email) }} aria-hidden>
                      {initials(t)}
                    </span>
                    <span className="em-inbox-txt">
                      <b>{t.name || t.email}</b>
                      <small>{t.last.subject}</small>
                    </span>
                    <span className="em-inbox-meta">
                      <small>{fmtWhen(t.last.created_at).split(",")[0]}</small>
                      <span className={`badge badge-${st.tone}`}>{st.label}</span>
                    </span>
                  </button>
                </li>
              );
            })}
            {shown.length === 0 && <li className="wa-empty-line">No one matches “{search}”.</li>}
          </ul>
        </aside>

        <div className="em-inbox-thread">
          {active ? (
            <>
              <header>
                <span className="wa-cl-av" style={{ color: tagColor(active.name || active.email) }} aria-hidden>
                  {initials(active)}
                </span>
                <span>
                  <b>{active.name || active.email}</b>
                  {active.name && <small>{active.email}</small>}
                </span>
                <span className="em-inbox-count">{active.messages.length} email{active.messages.length === 1 ? "" : "s"}</span>
              </header>
              <div className="em-thread-msgs">
                {active.messages.map((m) => {
                  const st = MESSAGE_STATUS[m.status];
                  return (
                    <article key={m.id} className={`em-msg ${m.direction === "in" ? "in" : "out"}`}>
                      <div className="em-msg-head">
                        <b>{m.direction === "in" ? active.name || active.email : sender}</b>
                        <span>
                          {KIND_LABEL[m.kind]} · {fmtWhen(m.created_at)}
                        </span>
                        <span className={`badge badge-${st.tone}`} title={m.error ?? undefined}>
                          {st.label}
                        </span>
                      </div>
                      <p className="em-msg-subject">{m.subject}</p>
                      <p className="em-msg-body">{m.body}</p>
                    </article>
                  );
                })}
              </div>
              <footer className="em-reply">
                <input value={reply.subject} onChange={(e) => setReply((r) => ({ ...r, subject: e.target.value }))} placeholder={`Subject (e.g. Re: ${active.last.subject.replace(/^Re:\s*/i, "")})`} aria-label="Subject" maxLength={200} />
                <textarea value={reply.body} onChange={(e) => setReply((r) => ({ ...r, body: e.target.value }))} rows={3} placeholder={`Write to ${active.name || active.email}…`} aria-label="Message" maxLength={5000} />
                <FieldSuggest kind="email_reply" />
                {error && <div className="wa-notice err">{error}</div>}
                <div className="wa-form-actions end">
                  {!live && <span className="wa-muted wa-small">Test mode: it is saved as queued.</span>}
                  <button
                    type="button"
                    className="btn btn-gold"
                    disabled={busy || !reply.body.trim()}
                    onClick={() => send(active.email, active.name, reply.subject.trim() || `Re: ${active.last.subject.replace(/^Re:\s*/i, "")}`, reply.body, () => setReply({ subject: "", body: "" }))}
                  >
                    <Icon name="send" size={13} /> {busy ? "Sending…" : "Send"}
                  </button>
                </div>
              </footer>
            </>
          ) : (
            <div className="wa-need">
              <Icon name="archive" size={32} />
              <b>Select a person</b>
            </div>
          )}
        </div>
      </section>

      <Modal open={!!compose} onClose={() => setCompose(null)} title="New Email">
        {compose && (
          <>
            <div className="field">
              <label htmlFor="ei_to">
                To <span className="req">*</span>
              </label>
              <input id="ei_to" type="email" list="ei_people" value={compose.email} onChange={(e) => setCompose({ ...compose, email: e.target.value })} placeholder="name@example.com" autoFocus />
              <datalist id="ei_people">
                {people.map((p) => (
                  <option key={p.email} value={p.email}>
                    {p.name ?? ""}
                  </option>
                ))}
              </datalist>
            </div>
            <div className="field">
              <label htmlFor="ei_subject">
                Subject <span className="req">*</span>
              </label>
              <input id="ei_subject" value={compose.subject} maxLength={200} onChange={(e) => setCompose({ ...compose, subject: e.target.value })} />
            </div>
            <div className="field">
              <label htmlFor="ei_body">
                Message <span className="req">*</span>
              </label>
              <textarea id="ei_body" rows={7} value={compose.body} maxLength={5000} onChange={(e) => setCompose({ ...compose, body: e.target.value })} />
              <FieldSuggest kind="email_body" />
            </div>
            {error && <div className="wa-notice err">{error}</div>}
            <div className="wa-form-actions end">
              <button type="button" className="btn btn-secondary" onClick={() => setCompose(null)} disabled={busy}>
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-gold"
                disabled={busy}
                onClick={() => send(compose.email, people.find((p) => p.email.toLowerCase() === compose.email.trim().toLowerCase())?.name ?? null, compose.subject, compose.body, () => setCompose(null))}
              >
                <Icon name="send" size={13} /> {busy ? "Sending…" : "Send Email"}
              </button>
            </div>
          </>
        )}
      </Modal>
    </div>
  );
}
