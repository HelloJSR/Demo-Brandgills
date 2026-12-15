"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/icons/Icon";
import { Modal } from "@/components/ui/Modal";
import { addDefaultWaLabels, deleteWaLabel, deleteWaQuickReply, saveWaAutoReplies, saveWaLabel, saveWaQuickReply } from "@/lib/actions/whatsapp";
import { CHAT_VARIABLES, WA_LABEL_COLORS, type WaAccount, type WaLabel, type WaQuickReply } from "@/lib/whatsapp/types";
import { FieldSuggest } from "@/components/ui/FieldSuggest";

type Result = { error?: string; success?: string } | undefined;

function useRun() {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [error, setError] = useState("");
  const run = (fn: () => Promise<Result>, after?: () => void) => {
    setError("");
    start(async () => {
      const res = await fn();
      if (res?.error) return setError(res.error);
      after?.();
      router.refresh();
    });
  };
  return { busy, error, setError, run };
}

/** Clickable {{variable}} chips under a message box: clicking one adds it. */
function VariableHints({ onPick }: { onPick: (token: string) => void }) {
  return (
    <div className="wa-var-hints">
      <span>Insert:</span>
      {CHAT_VARIABLES.map((v) => (
        <button key={v} type="button" onClick={() => onPick(`{{${v}}}`)} title="Filled in automatically when sent">
          {`{{${v}}}`}
        </button>
      ))}
    </div>
  );
}

export function WaLabelsModal({ labels, onClose }: { labels: WaLabel[]; onClose: () => void }) {
  const { busy, error, run } = useRun();
  const [editing, setEditing] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [color, setColor] = useState(WA_LABEL_COLORS[0]);
  const reset = () => {
    setEditing(null);
    setName("");
    setColor(WA_LABEL_COLORS[0]);
  };

  return (
    <Modal open onClose={onClose} title="Labels">
      <p className="wa-muted">Colour-coded tags to organise chats. Everyone on your team can apply them.</p>
      {labels.length === 0 && (
        <div className="wa-preset">
          <p className="wa-muted">Start with WhatsApp Business&apos;s standard set: New customer, Pending payment, Order complete, Follow-up.</p>
          <button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={() => run(addDefaultWaLabels)}>
            <Icon name="plus" size={12} /> Add defaults
          </button>
        </div>
      )}
      <ul className="wa-manage-list">
        {labels.map((l) => (
          <li key={l.id}>
            <span className="wa-label" style={{ color: l.color }}>
              <i>{l.name}</i>
            </span>
            <span>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => {
                  setEditing(l.id);
                  setName(l.name);
                  setColor(l.color);
                }}
              >
                Edit
              </button>
              <button type="button" className="btn btn-secondary btn-sm wa-danger" disabled={busy} onClick={() => run(() => deleteWaLabel(l.id), reset)}>
                Delete
              </button>
            </span>
          </li>
        ))}
      </ul>
      <div className="field">
        <label htmlFor="wl_name">{editing ? "Edit label" : "New label"}</label>
        <input id="wl_name" value={name} onChange={(e) => setName(e.target.value.slice(0, 30))} placeholder="e.g. VIP customer" />
        <div className="wa-swatches" role="radiogroup" aria-label="Label colour">
          {WA_LABEL_COLORS.map((c) => (
            <button key={c} type="button" role="radio" aria-checked={color === c} aria-label={`Colour ${c}`} className={color === c ? "on" : ""} style={{ background: c }} onClick={() => setColor(c)} />
          ))}
        </div>
      </div>
      {error && <div className="wa-notice err">{error}</div>}
      <div className="wa-form-actions end">
        {editing && (
          <button type="button" className="btn btn-secondary" onClick={reset}>
            Cancel
          </button>
        )}
        <button type="button" className="btn btn-gold" disabled={busy || !name.trim()} onClick={() => run(() => saveWaLabel(editing, name, color), reset)}>
          {busy ? "Saving…" : editing ? "Save" : "Add label"}
        </button>
      </div>
    </Modal>
  );
}

export function WaQuickRepliesModal({ quickReplies, onClose }: { quickReplies: WaQuickReply[]; onClose: () => void }) {
  const { busy, error, run } = useRun();
  const [editing, setEditing] = useState<string | null>(null);
  const [shortcut, setShortcut] = useState("");
  const [message, setMessage] = useState("");
  const reset = () => {
    setEditing(null);
    setShortcut("");
    setMessage("");
  };

  return (
    <Modal open onClose={onClose} title="Quick replies" wide>
      <p className="wa-muted">Type / in the composer to use a saved answer.</p>
      <div className="wa-quick-form">
        <div className="wa-slash">
          <span>/</span>
          <input value={shortcut} onChange={(e) => setShortcut(e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 24))} placeholder="shortcut, e.g. price" aria-label="Shortcut" />
        </div>
        <textarea rows={3} value={message} onChange={(e) => setMessage(e.target.value.slice(0, 1000))} placeholder="The message it inserts…" aria-label="Message" />
        <FieldSuggest kind="wa_reply" />
        <VariableHints onPick={(token) => setMessage((m) => `${m}${token}`.slice(0, 1000))} />
        {error && <div className="wa-notice err">{error}</div>}
        <div className="wa-form-actions end">
          {editing && (
            <button type="button" className="btn btn-secondary" onClick={reset}>
              Cancel edit
            </button>
          )}
          <button type="button" className="btn btn-gold" disabled={busy || !shortcut || !message.trim()} onClick={() => run(() => saveWaQuickReply(editing, shortcut, message), reset)}>
            {busy ? "Saving…" : editing ? "Save" : "Add quick reply"}
          </button>
        </div>
      </div>
      {quickReplies.length === 0 ? (
        <p className="wa-empty-line">No quick replies yet. Add your most-used answers above.</p>
      ) : (
        <ul className="wa-manage-list">
          {quickReplies.map((q) => (
            <li key={q.id}>
              <span className="wa-quick">
                <b>/{q.shortcut}</b>
                <small>{q.message}</small>
              </span>
              <span>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => {
                    setEditing(q.id);
                    setShortcut(q.shortcut);
                    setMessage(q.message);
                  }}
                >
                  Edit
                </button>
                <button type="button" className="btn btn-secondary btn-sm wa-danger" disabled={busy} onClick={() => run(() => deleteWaQuickReply(q.id), reset)}>
                  Delete
                </button>
              </span>
            </li>
          ))}
        </ul>
      )}
    </Modal>
  );
}

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={label} className={`wa-switch${checked ? " on" : ""}`} onClick={() => onChange(!checked)}>
      <i />
    </button>
  );
}

export function WaAutoReplyModal({ account, onClose }: { account: WaAccount; onClose: () => void }) {
  const { busy, error, run } = useRun();
  const hours = account.business_hours;
  const [greetingOn, setGreetingOn] = useState(account.greeting_enabled && !!account.welcome_reply);
  const [greeting, setGreeting] = useState(account.welcome_reply ?? "");
  const [awayOn, setAwayOn] = useState(account.away_enabled);
  const [away, setAway] = useState(account.away_message ?? "");
  const [days, setDays] = useState<number[]>(hours?.days ?? [1, 2, 3, 4, 5]);
  const [open, setOpen] = useState(hours?.open ?? "09:00");
  const [close, setClose] = useState(hours?.close ?? "18:00");
  const times = Array.from({ length: 48 }, (_, i) => `${String(Math.floor(i / 2)).padStart(2, "0")}:${i % 2 ? "30" : "00"}`);
  const label = (t: string) => {
    const h = Number(t.slice(0, 2));
    return `${h % 12 || 12}:${t.slice(3)} ${h < 12 ? "am" : "pm"}`;
  };

  return (
    <Modal open onClose={onClose} title="Greeting & away messages" wide>
      <p className="wa-muted">Sent automatically, like WhatsApp Business.</p>

      <section className="wa-auto">
        <div className="wa-card-head">
          <span>
            <b>Greeting message</b>
            <small className="wa-muted">Sent once, the first time a customer messages you.</small>
          </span>
          <Toggle checked={greetingOn} onChange={setGreetingOn} label="Greeting message" />
        </div>
        {greetingOn && (
          <>
            <textarea rows={3} value={greeting} onChange={(e) => setGreeting(e.target.value.slice(0, 600))} placeholder="Hi {{customer name}}, thanks for messaging us! Our team will reply shortly." aria-label="Greeting message" />
            <FieldSuggest kind="wa_greeting" />
            <VariableHints onPick={(token) => setGreeting((m) => `${m}${token}`.slice(0, 600))} />
          </>
        )}
      </section>

      <section className="wa-auto">
        <div className="wa-card-head">
          <span>
            <b>Away message</b>
            <small className="wa-muted">Sent when a customer messages outside your business hours (at most once every 12 hours each).</small>
          </span>
          <Toggle checked={awayOn} onChange={setAwayOn} label="Away message" />
        </div>
        {awayOn && (
          <>
            <textarea rows={3} value={away} onChange={(e) => setAway(e.target.value.slice(0, 600))} placeholder="Thanks for your message. We're closed right now and will reply when we're back." aria-label="Away message" />
            <FieldSuggest kind="wa_away" />
            <VariableHints onPick={(token) => setAway((m) => `${m}${token}`.slice(0, 600))} />
            <div className="field">
              <label>Business hours</label>
              <div className="wa-days-pick">
                {DAYS.map((d, i) => (
                  <button key={d} type="button" className={`wa-pill-btn${days.includes(i) ? " on" : ""}`} onClick={() => setDays((list) => (list.includes(i) ? list.filter((x) => x !== i) : [...list, i]))}>
                    {d}
                  </button>
                ))}
              </div>
              <div className="wa-row-2">
                <div className="field">
                  <label htmlFor="wa_open">Opens at</label>
                  <select id="wa_open" value={open} onChange={(e) => setOpen(e.target.value)}>
                    {times.map((t) => (
                      <option key={t} value={t}>
                        {label(t)}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="wa_close">Closes at</label>
                  <select id="wa_close" value={close} onChange={(e) => setClose(e.target.value)}>
                    {times.map((t) => (
                      <option key={t} value={t}>
                        {label(t)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>
          </>
        )}
      </section>

      {error && <div className="wa-notice err">{error}</div>}
      <div className="wa-form-actions end">
        <button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy}>
          Cancel
        </button>
        <button
          type="button"
          className="btn btn-gold"
          disabled={busy}
          onClick={() =>
            run(
              () => saveWaAutoReplies({ greetingEnabled: greetingOn, greeting, awayEnabled: awayOn, away, days, open, close, tz: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC" }),
              onClose,
            )
          }
        >
          {busy ? "Saving…" : "Save"}
        </button>
      </div>
    </Modal>
  );
}
