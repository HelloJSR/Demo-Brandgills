"use client";

import { useCallback, useEffect, useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon } from "@/components/icons/Icon";
import { DatePicker } from "@/components/ui/DatePicker";
import { CustomSelect } from "@/components/ui/CustomSelect";
import {
  getSendRecipients,
  getTemplateAudience,
  getTemplateSends,
  sendTemplateTest,
  sendTemplateToCustomers,
  sendTemplateToList,
  type AudiencePerson,
  type PastedRow,
  type SendRecipient,
  type TemplateAudience,
  type TemplateSend,
} from "@/lib/actions/studio-email-send";
import type { StudioTemplate } from "@/lib/content-studio/email-types";
import { isAgencyPath } from "@/lib/portal-path";
import "@/app/send-dialog.css";

// AI Content Studio → Emails → ⋯ → Send. Choose when it goes (Instant, or Schedule for a date
// and time), who gets the email (everyone, customers
// with some tags, or hand-picked people, minus tags to leave out), send a [Test] copy to a
// few addresses first, check the summary (sender, subject, count, today's limit), then send.
// The send becomes an Email Marketing campaign, with its delivery counts.

type Mode = "all" | "tags" | "people" | "paste";
type When = "now" | "later";
/** Send times every 15 minutes, in the site's own dropdown. */
const TIMES = Array.from({ length: 96 }, (_, i) => {
  const h = Math.floor(i / 4);
  const m = String((i % 4) * 15).padStart(2, "0");
  return { value: `${String(h).padStart(2, "0")}:${m}`, label: `${h % 12 || 12}:${m} ${h < 12 ? "am" : "pm"}` };
});
const whenLabel = (d: Date) => d.toLocaleString("en-IN", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true });
const EMAIL_RE = /[^\s<>,;"']+@[^\s<>,;"']+\.[^\s<>,;"']+/g;

/** Reads pasted text or a CSV: one person per line ("Name <email>", "email, Name", or just emails). */
function parsePasted(text: string): { rows: PastedRow[]; invalid: number; dupes: number } {
  const seen = new Set<string>();
  const rows: PastedRow[] = [];
  let invalid = 0;
  let dupes = 0;
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const found = line.match(EMAIL_RE) ?? [];
    if (!found.length) {
      // A CSV header such as "name,email" is not a mistake.
      if (!/^\s*["']?(name|email|e-mail)/i.test(line)) invalid++;
      continue;
    }
    const name = found.length === 1 ? line.replace(found[0], "").replace(/[<>"',;]/g, " ").replace(/\s+/g, " ").trim().slice(0, 80) : "";
    for (const raw of found) {
      const email = raw.toLowerCase();
      if (seen.has(email)) {
        dupes++;
        continue;
      }
      seen.add(email);
      rows.push(name ? { email, name } : { email });
    }
  }
  return { rows, invalid, dupes };
}
const MAX_TESTS = 5;
const isEmail = (s: string) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(s);
const fmt = (n: number) => n.toLocaleString("en-IN");
const initials = (p: AudiencePerson) =>
  (p.name || p.email)
    .split(/[\s@._-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join("");

export function SendTemplateDialog({ t, onClose, onSent, onAddCustomer }: { t: StudioTemplate; onClose: () => void; onSent: (msg: string) => void; onAddCustomer: () => void }) {
  const [aud, setAud] = useState<TemplateAudience | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [mode, setMode] = useState<Mode>("all");
  const [tags, setTags] = useState<string[]>([]);
  const [exclude, setExclude] = useState<string[]>([]);
  const [showExclude, setShowExclude] = useState(false);
  const [ids, setIds] = useState<Set<string>>(new Set());
  const [tagQ, setTagQ] = useState("");
  const [peopleQ, setPeopleQ] = useState("");
  const [tests, setTests] = useState<string[]>([]);
  const [testDraft, setTestDraft] = useState("");
  const [testNote, setTestNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sure, setSure] = useState(false);
  const [done, setDone] = useState<{ text: string; id?: string } | null>(null);
  const [tab, setTab] = useState<"send" | "history">("send");
  const [pasteText, setPasteText] = useState("");
  const [consent, setConsent] = useState(false);
  const [when, setWhen] = useState<When>("now");
  const [date, setDate] = useState("");
  const [time, setTime] = useState("10:00");
  const [today] = useState(() => new Date().toLocaleDateString("en-CA"));
  const scheduledAt = useMemo(() => (when === "later" && date && time ? new Date(`${date}T${time}`) : null), [when, date, time]);
  const later = when === "later";
  const pasted = useMemo(() => parsePasted(pasteText), [pasteText]);
  const [sending, startSend] = useTransition();
  const [testing, startTest] = useTransition();
  const agency = isAgencyPath(usePathname() ?? "");
  const campaignsBase = `/${agency ? "agency" : "brand"}/marketing/email/campaigns`;

  const load = useCallback(() => {
    let live = true;
    getTemplateAudience(t.id)
      .then((res) => {
        if (!live) return;
        if ("error" in res) return setLoadError(res.error);
        setAud(res);
        if (res.total === 0) setMode("paste");
        setTests((cur) => (cur.length || !res.testEmail ? cur : [res.testEmail]));
      })
      .catch(() => live && setLoadError("Couldn't load your customers. Check your connection and try again."));
    return () => {
      live = false;
    };
  }, [t.id]);
  useEffect(() => load(), [load]);
  const retry = () => {
    setLoadError(null);
    setAud(null);
    load();
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !sending && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose, sending]);

  // Who gets it, counted exactly from the customer list (deduplicated, excluded tags left out).
  const recipients = useMemo(() => {
    if (!aud) return { count: 0, exact: true };
    const skip = new Set(exclude.map((x) => x.toLowerCase()));
    const kept = (p: AudiencePerson) => !p.tags.some((g) => skip.has(g.toLowerCase()));
    const exact = aud.people.length >= aud.total;
    if (mode === "paste") return { count: pasted.rows.length, exact: false };
    if (mode === "people") return { count: aud.people.filter((p) => ids.has(p.id) && kept(p)).length, exact: true };
    if (mode === "tags") {
      if (!tags.length) return { count: 0, exact: true };
      const want = new Set(tags.map((x) => x.toLowerCase()));
      return { count: aud.people.filter((p) => p.tags.some((g) => want.has(g.toLowerCase())) && kept(p)).length, exact };
    }
    return { count: exact ? aud.people.filter(kept).length : aud.total, exact: exact || !skip.size };
  }, [aud, mode, tags, exclude, ids, pasted]);

  const reset = () => (setSure(false), setError(null));
  const toggle = (list: string[], set: (v: string[]) => void, v: string) => (set(list.includes(v) ? list.filter((x) => x !== v) : [...list, v]), reset());

  const shownTags = useMemo(() => {
    const q = tagQ.trim().toLowerCase();
    return (aud?.tags ?? []).filter((g) => !q || g.tag.toLowerCase().includes(q));
  }, [aud, tagQ]);

  const shownPeople = useMemo(() => {
    const q = peopleQ.trim().toLowerCase();
    const list = aud?.people ?? [];
    return (q ? list.filter((p) => `${p.name ?? ""} ${p.email} ${p.tags.join(" ")}`.toLowerCase().includes(q)) : list).slice(0, 300);
  }, [aud, peopleQ]);
  const allShownPicked = shownPeople.length > 0 && shownPeople.every((p) => ids.has(p.id));

  const addTest = (raw: string) => {
    const parts = raw
      .split(/[\s,;]+/)
      .map((x) => x.trim().toLowerCase())
      .filter(Boolean);
    if (!parts.length) return;
    const bad = parts.find((x) => !isEmail(x));
    if (bad) return setTestNote({ ok: false, text: `“${bad}” isn't a valid email address.` });
    setTests((cur) => [...new Set([...cur, ...parts])].slice(0, MAX_TESTS));
    setTestDraft("");
    setTestNote(null);
  };

  const sendTest = () =>
    startTest(async () => {
      const list = testDraft.trim() ? [...new Set([...tests, ...testDraft.split(/[\s,;]+/).filter(Boolean)])].slice(0, MAX_TESTS) : tests;
      setTestNote(null);
      const res = await sendTemplateTest(t.id, list);
      if (res?.error) return setTestNote({ ok: false, text: res.error });
      setTests(list);
      setTestDraft("");
      setTestNote({ ok: true, text: res?.success ?? "Test sent." });
    });

  const blocked = !aud ? "Loading…" : !aud.live ? "BrandGills' email provider isn't connected yet." : aud.suspended ? "Sending is on hold for your account." : recipients.count === 0 ? (mode === "paste" ? "Paste at least one email address." : mode === "tags" && !tags.length ? "Choose at least one tag." : mode === "people" && !ids.size ? "Pick at least one person." : "Nobody matches this audience.") : mode === "paste" && !consent ? "Tick the consent box first." : later && !scheduledAt ? "Pick a date and time to send." : null;
  const overLimit = !!aud && recipients.count > aud.remainingToday;
  const usedPct = aud && aud.dailyLimit > 0 ? Math.min(100, Math.round(((aud.dailyLimit - aud.remainingToday) / aud.dailyLimit) * 100)) : 0;

  const send = () => {
    if (later && scheduledAt && scheduledAt.getTime() < Date.now() + 60_000) return setError("Pick a time at least a minute from now.");
    if (!sure) return setSure(true);
    const at = later && scheduledAt ? scheduledAt.toISOString() : null;
    startSend(async () => {
      setError(null);
      const audience = mode === "people" ? { all: false, ids: [...ids], exclude } : mode === "tags" ? { all: false, tags, exclude } : { all: true, exclude };
      const res = mode === "paste" ? await sendTemplateToList(t.id, pasted.rows, consent, at) : await sendTemplateToCustomers(t.id, audience, at);
      if (res?.error) {
        setSure(false);
        return setError(res.error);
      }
      setDone({ text: res?.success ?? "Sent.", id: res?.id });
    });
  };

  return (
    <div className="overlay sdx-overlay" onClick={(e) => e.target === e.currentTarget && !sending && onClose()}>
      <div className="sdx" role="dialog" aria-modal="true" aria-labelledby="sdx-title">
        <header className="sdx-head">
          <span className="sdx-head-ic">
            <Icon name="send" size={18} />
          </span>
          <div className="sdx-head-t">
            <h3 id="sdx-title">Send email</h3>
            <p>{t.name}</p>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close" disabled={sending}>
            <Icon name="close" size={16} />
          </button>
        </header>

        {!done && (
          <nav className="sdx-tabs" role="tablist">
            <button type="button" role="tab" aria-selected={tab === "send"} className={tab === "send" ? "on" : ""} onClick={() => setTab("send")}>
              <Icon name="send" size={14} />
              Send
            </button>
            <button type="button" role="tab" aria-selected={tab === "history"} className={tab === "history" ? "on" : ""} onClick={() => setTab("history")}>
              <Icon name="clock" size={14} />
              Sent history
            </button>
          </nav>
        )}
        {!done && tab === "history" ? (
          <SendHistory templateId={t.id} campaignsBase={campaignsBase} />
        ) : done ? (
          <div className="sdx-done">
            <span className="sdx-done-ic">
              <Icon name={later ? "clock" : "checkCircle"} size={34} />
            </span>
            <h4>{later ? "Scheduled" : "On its way"}</h4>
            <p>{done.text}</p>
            <div className="sdx-done-acts">
              {done.id && (
                <Link className="btn btn-secondary" href={`${campaignsBase}/${done.id}`}>
                  <Icon name="reports" size={14} />
                  View campaign &amp; delivery
                </Link>
              )}
              <button type="button" className="btn btn-primary" onClick={() => onSent(done.text)}>
                Done
              </button>
            </div>
          </div>
        ) : loadError ? (
          <div className="sdx-state">
            <Icon name="warning" size={22} />
            <p>{loadError}</p>
            <button type="button" className="btn btn-secondary btn-sm" onClick={retry}>
              <Icon name="refresh" size={14} />
              Try again
            </button>
          </div>
        ) : !aud ? (
          <div className="sdx-body">
            <div className="sdx-main">
              {[0, 1, 2].map((i) => (
                <div key={i} className="sdx-skel" style={{ height: i === 0 ? 92 : 150 }} />
              ))}
            </div>
            <aside className="sdx-side">
              <div className="sdx-skel" style={{ height: 300 }} />
            </aside>
          </div>
        ) : (
          <>
            <div className="sdx-body">
              <div className="sdx-main">
                {/* ---------------- 1. When ---------------- */}
                <section className="sdx-sec">
                  <h4>
                    <span className="sdx-step">1</span>
                    When to send
                  </h4>
                  <div className="sdx-modes sdx-when" role="radiogroup" aria-label="When to send">
                    {(
                      [
                        ["now", "send", "Instant", "Goes out as soon as you send it"],
                        ["later", "clock", "Schedule", "Goes out on a date and time you pick"],
                      ] as const
                    ).map(([w, icon, label, sub]) => (
                      <button key={w} type="button" role="radio" aria-checked={when === w} className={`sdx-mode${when === w ? " on" : ""}`} onClick={() => (setWhen(w), reset())}>
                        <Icon name={icon} size={18} />
                        <b>{label}</b>
                        <span>{sub}</span>
                      </button>
                    ))}
                  </div>
                  {later && (
                    <div className="sdx-panel sdx-when-pick">
                      <div className="field">
                        <label htmlFor="sdx-date">Date</label>
                        <DatePicker id="sdx-date" name="send_date" value={date} onChange={(v) => (setDate(v), reset())} min={today} placeholder="Pick a date" />
                      </div>
                      <div className="field">
                        <label>Time</label>
                        <CustomSelect value={time} onChange={(v) => (setTime(v), reset())} options={TIMES} ariaLabel="Send time" icon="clock" />
                      </div>
                      <p className="sdx-hint">
                        {scheduledAt ? <>Goes out on <b>{whenLabel(scheduledAt)}</b>, your time. </> : null}
                        Credits are used when you schedule. You can cancel it from the campaign list before it goes out.
                      </p>
                    </div>
                  )}
                </section>

                {/* ---------------- 2. Audience ---------------- */}
                <section className="sdx-sec">
                  <h4>
                    <span className="sdx-step">2</span>
                    Who gets it
                  </h4>
                  {aud.total === 0 && mode !== "paste" ? (
                    <div className="sdx-empty">
                      <Icon name="users" size={22} />
                      <div>
                        <b>No subscribed customers yet</b>
                        <p>Add people who agreed to get emails from you. You can still send yourself a test below.</p>
                      </div>
                      <button type="button" className="btn btn-secondary btn-sm" onClick={onAddCustomer}>
                        <Icon name="plus" size={14} />
                        Add customer
                      </button>
                      <button type="button" className="btn btn-primary btn-sm" onClick={() => (setMode("paste"), reset())}>
                        <Icon name="upload" size={14} />
                        Paste a list
                      </button>
                    </div>
                  ) : (
                    <>
                      <div className="sdx-modes" role="radiogroup" aria-label="Audience">
                        {(
                          [
                            ["all", "users", "All customers", `${fmt(aud.total)} subscribed`],
                            ["tags", "flag", "By tags", aud.tags.length ? `${aud.tags.length} tag${aud.tags.length === 1 ? "" : "s"}` : "No tags yet"],
                            ["people", "check", "Pick people", "Choose one by one"],
                            ["paste", "upload", "Bulk send", "Paste or upload a list"],
                          ] as const
                        ).map(([m, icon, label, sub]) => (
                          <button key={m} type="button" role="radio" aria-checked={mode === m} className={`sdx-mode${mode === m ? " on" : ""}`} disabled={(m === "tags" && !aud.tags.length) || ((m === "all" || m === "people") && !aud.total)} onClick={() => (setMode(m), reset())}>
                            <Icon name={icon} size={18} />
                            <b>{label}</b>
                            <span>{sub}</span>
                          </button>
                        ))}
                      </div>

                      {mode === "tags" && (
                        <div className="sdx-panel">
                          <div className="sdx-panel-top">
                            <span>Customers with <b>any</b> of these tags</span>
                            {tags.length > 0 && (
                              <button type="button" className="sdx-link" onClick={() => (setTags([]), reset())}>
                                Clear
                              </button>
                            )}
                          </div>
                          {aud.tags.length > 8 && (
                            <label className="sdx-search">
                              <Icon name="search" size={14} />
                              <input value={tagQ} onChange={(e) => setTagQ(e.target.value)} placeholder="Find a tag" aria-label="Find a tag" />
                            </label>
                          )}
                          <div className="sdx-chips">
                            {shownTags.map((g) => {
                              const on = tags.includes(g.tag);
                              return (
                                <button key={g.tag} type="button" className={`sdx-chip${on ? " on" : ""}`} aria-pressed={on} onClick={() => toggle(tags, setTags, g.tag)}>
                                  {on && <Icon name="check" size={12} />}
                                  {g.tag}
                                  <em>{fmt(g.count)}</em>
                                </button>
                              );
                            })}
                            {!shownTags.length && <span className="sdx-muted">No tag matches “{tagQ}”.</span>}
                          </div>
                        </div>
                      )}

                      {mode === "people" && (
                        <div className="sdx-panel">
                          <div className="sdx-panel-top">
                            <span>
                              <b>{fmt(ids.size)}</b> selected
                            </span>
                            <span className="sdx-sp" />
                            <button
                              type="button"
                              className="sdx-link"
                              disabled={!shownPeople.length}
                              onClick={() => {
                                setIds((cur) => {
                                  const next = new Set(cur);
                                  for (const p of shownPeople) {
                                    if (allShownPicked) next.delete(p.id);
                                    else next.add(p.id);
                                  }
                                  return next;
                                });
                                reset();
                              }}
                            >
                              {allShownPicked ? "Unselect shown" : `Select ${peopleQ.trim() ? "shown" : "all"} (${fmt(shownPeople.length)})`}
                            </button>
                            {ids.size > 0 && (
                              <button type="button" className="sdx-link" onClick={() => (setIds(new Set()), reset())}>
                                Clear
                              </button>
                            )}
                          </div>
                          <label className="sdx-search">
                            <Icon name="search" size={14} />
                            <input value={peopleQ} onChange={(e) => setPeopleQ(e.target.value)} placeholder="Search name, email or tag" aria-label="Search customers" />
                          </label>
                          <ul className="sdx-people">
                            {shownPeople.map((p) => {
                              const on = ids.has(p.id);
                              return (
                                <li key={p.id}>
                                  <label className={on ? "on" : ""}>
                                    <input
                                      type="checkbox"
                                      checked={on}
                                      onChange={() => {
                                        setIds((cur) => {
                                          const next = new Set(cur);
                                          if (next.has(p.id)) next.delete(p.id);
                                          else next.add(p.id);
                                          return next;
                                        });
                                        reset();
                                      }}
                                    />
                                    <span className="sdx-av">{initials(p)}</span>
                                    <span className="sdx-who">
                                      <b>{p.name || p.email.split("@")[0]}</b>
                                      <span>{p.email}</span>
                                    </span>
                                    <span className="sdx-ptags">
                                      {p.tags.slice(0, 2).map((g) => (
                                        <em key={g}>{g}</em>
                                      ))}
                                      {p.tags.length > 2 && <em>+{p.tags.length - 2}</em>}
                                    </span>
                                  </label>
                                </li>
                              );
                            })}
                            {!shownPeople.length && <li className="sdx-muted sdx-pad">Nobody matches “{peopleQ}”.</li>}
                          </ul>
                          {(aud.people.length < aud.total || shownPeople.length === 300) && <p className="sdx-hint">Showing the first {fmt(shownPeople.length)}. Search to find others.</p>}
                        </div>
                      )}

                      {mode === "paste" && (
                        <div className="sdx-panel">
                          <div className="sdx-panel-top">
                            <span>One person per line: <code>Aditi Sharma &lt;aditi@mail.com&gt;</code>, <code>aditi@mail.com, Aditi</code> or just emails.</span>
                          </div>
                          <textarea
                            className="sdx-paste"
                            value={pasteText}
                            onChange={(e) => (setPasteText(e.target.value), reset())}
                            placeholder={"aditi@mail.com\nRahul Verma <rahul@mail.com>\nneha@mail.com, Neha"}
                            rows={6}
                            aria-label="Email addresses"
                          />
                          <div className="sdx-paste-bar">
                            <label className="btn btn-secondary btn-sm sdx-file">
                              <Icon name="upload" size={14} />
                              Upload CSV / TXT
                              <input
                                type="file"
                                accept=".csv,.txt,text/csv,text/plain"
                                onChange={(e) => {
                                  const f = e.target.files?.[0];
                                  if (!f) return;
                                  if (f.size > 2_000_000) return setError("That file is too large (2 MB max).");
                                  f.text().then((txt) => (setPasteText((cur) => (cur.trim() ? `${cur.trim()}\n${txt}` : txt)), reset()));
                                  e.target.value = "";
                                }}
                              />
                            </label>
                            <span className="sdx-stat ok">{fmt(pasted.rows.length)} valid</span>
                            {pasted.dupes > 0 && <span className="sdx-stat">{fmt(pasted.dupes)} duplicate{pasted.dupes === 1 ? "" : "s"} removed</span>}
                            {pasted.invalid > 0 && <span className="sdx-stat bad">{fmt(pasted.invalid)} line{pasted.invalid === 1 ? "" : "s"} without an email</span>}
                            {pasteText && (
                              <button type="button" className="sdx-link" onClick={() => (setPasteText(""), reset())}>
                                Clear
                              </button>
                            )}
                          </div>
                          <label className="sdx-consent">
                            <input type="checkbox" checked={consent} onChange={(e) => (setConsent(e.target.checked), reset())} />
                            <span>
                              These people agreed to get emails from <b>{aud.senderName}</b>. No bought or scraped lists.
                            </span>
                          </label>
                          <p className="sdx-hint">They&apos;re saved to your customers with the tag “Bulk · today&apos;s date”. Anyone who unsubscribed before is left out. Max 5,000 at a time.</p>
                        </div>
                      )}

                      {aud.tags.length > 0 && mode !== "paste" && (
                        <div className="sdx-excl">
                          <button type="button" className="sdx-toggle" aria-expanded={showExclude || exclude.length > 0} onClick={() => setShowExclude((v) => !v)}>
                            <Icon name={showExclude || exclude.length ? "chevronDown" : "chevronRight"} size={14} />
                            Leave out customers tagged…
                            {exclude.length > 0 && <span className="sdx-count">{exclude.length}</span>}
                          </button>
                          {(showExclude || exclude.length > 0) && (
                            <div className="sdx-chips">
                              {aud.tags.map((g) => {
                                const on = exclude.includes(g.tag);
                                return (
                                  <button key={g.tag} type="button" className={`sdx-chip out${on ? " on" : ""}`} aria-pressed={on} onClick={() => toggle(exclude, setExclude, g.tag)}>
                                    {on && <Icon name="minus" size={12} />}
                                    {g.tag}
                                    <em>{fmt(g.count)}</em>
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      )}
                    </>
                  )}
                </section>

                {/* ---------------- 3. Test ---------------- */}
                <section className="sdx-sec">
                  <h4>
                    <span className="sdx-step">3</span>
                    Send a test first <span className="sdx-opt">recommended</span>
                  </h4>
                  <div className="sdx-testbox">
                    <div className="sdx-emails" onClick={() => document.getElementById("sdx-test-in")?.focus()}>
                      {tests.map((e) => (
                        <span key={e} className="sdx-email">
                          {e}
                          <button type="button" aria-label={`Remove ${e}`} onClick={() => setTests((cur) => cur.filter((x) => x !== e))}>
                            <Icon name="close" size={11} />
                          </button>
                        </span>
                      ))}
                      {tests.length < MAX_TESTS && (
                        <input
                          id="sdx-test-in"
                          type="email"
                          value={testDraft}
                          placeholder={tests.length ? "Add another…" : "you@example.com"}
                          onChange={(e) => setTestDraft(e.target.value)}
                          onBlur={() => testDraft.trim() && addTest(testDraft)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === "," || e.key === " ") {
                              e.preventDefault();
                              addTest(testDraft);
                            } else if (e.key === "Backspace" && !testDraft && tests.length) setTests((cur) => cur.slice(0, -1));
                          }}
                          aria-label="Test email addresses"
                        />
                      )}
                    </div>
                    <button type="button" className="btn btn-secondary" disabled={testing || !aud.live || (!tests.length && !testDraft.trim())} onClick={sendTest}>
                      {testing ? <span className="sdx-spin" /> : <Icon name="send" size={14} />}
                      {testing ? "Sending…" : "Send test"}
                    </button>
                  </div>
                  {testNote ? (
                    <p className={`sdx-note ${testNote.ok ? "ok" : "bad"}`} role="status">
                      <Icon name={testNote.ok ? "checkCircle" : "warning"} size={14} />
                      {testNote.text}
                    </p>
                  ) : (
                    <p className="sdx-hint">Up to {MAX_TESTS} addresses. The subject starts with [Test]; {"{{name}}"} shows a sample name. Tests don&apos;t count toward your daily limit.</p>
                  )}
                </section>
              </div>

              {/* ---------------- Summary ---------------- */}
              <aside className="sdx-side">
                <div className="sdx-preview">
                  <div className="sdx-pv-row">
                    <span>From</span>
                    <b>
                      {aud.senderName} <i>&lt;{aud.fromAddress}&gt;</i>
                    </b>
                  </div>
                  {aud.replyTo && (
                    <div className="sdx-pv-row">
                      <span>Replies</span>
                      <b>{aud.replyTo}</b>
                    </div>
                  )}
                  <div className="sdx-pv-row">
                    <span>When</span>
                    <b>{later ? (scheduledAt ? whenLabel(scheduledAt) : "Pick a date and time") : "Right away"}</b>
                  </div>
                  <div className="sdx-pv-row">
                    <span>Subject</span>
                    <b>{aud.template?.subject || t.subject}</b>
                  </div>
                  {aud.template?.preview && <p className="sdx-pv-text">{aud.template.preview}…</p>}
                  {aud.template?.designed && (
                    <span className="sdx-badge">
                      <Icon name="image" size={12} />
                      Designed email
                    </span>
                  )}
                </div>

                <div className="sdx-total">
                  <span>Recipients</span>
                  <strong>{recipients.exact ? "" : "≈ "}{fmt(recipients.count)}</strong>
                  <small>
                    {mode === "paste" ? "Pasted list (unsubscribed left out)" : mode === "all" ? "All subscribed customers" : mode === "tags" ? (tags.length ? `Tagged ${tags.join(", ")}` : "No tag chosen") : `${fmt(ids.size)} picked`}
                    {exclude.length && mode !== "paste" ? `, except ${exclude.join(", ")}` : ""}
                  </small>
                  {aud.unsubscribed > 0 && <small className="sdx-muted">{fmt(aud.unsubscribed)} unsubscribed customer{aud.unsubscribed === 1 ? "" : "s"} won&apos;t get it.</small>}
                </div>

                <div className="sdx-limit">
                  <div className="sdx-limit-top">
                    <span>Today&apos;s sending</span>
                    <b>
                      {fmt(aud.remainingToday)} of {fmt(aud.dailyLimit)} left
                    </b>
                  </div>
                  <div className="sdx-bar">
                    <i style={{ width: `${usedPct}%` }} />
                  </div>
                  {overLimit && <p className="sdx-warn">{fmt(recipients.count - aud.remainingToday)} will wait in the queue. Press “Send remaining” on the campaign tomorrow.</p>}
                </div>

                {!aud.live && <p className="sdx-warn">BrandGills&apos; email provider isn&apos;t connected yet, so nothing can be sent.</p>}
                {aud.suspended && <p className="sdx-warn">Sending is on hold: {aud.suspendedReason || "too many bounces or spam reports"}. Contact BrandGills support.</p>}
                {aud.missingFooter && (
                  <p className="sdx-tip">
                    <Icon name="info" size={13} />
                    Add your business address in{" "}
                    <Link href={`/${agency ? "agency" : "brand"}/marketing/email/settings`}>Email settings</Link>. It appears under every email and keeps you clear of spam rules.
                  </p>
                )}
              </aside>
            </div>

            {error && (
              <p className="sdx-error" role="alert">
                <Icon name="warning" size={14} />
                {error}
              </p>
            )}
            <footer className="sdx-foot">
              <span className="sdx-foot-note">{sure ? (later ? "You can cancel it before it goes out." : "Emails can't be recalled once sent.") : blocked ?? `Unsubscribe link added automatically.`}</span>
              <button type="button" className="btn btn-secondary" onClick={() => (sure ? setSure(false) : onClose())} disabled={sending}>
                {sure ? "Back" : "Cancel"}
              </button>
              <button type="button" className={`btn btn-primary sdx-go${sure ? " sure" : ""}`} disabled={sending || !!blocked} onClick={send}>
                {sending ? <span className="sdx-spin" /> : <Icon name={later ? "clock" : "send"} size={14} />}
                {later
                  ? sending
                    ? "Scheduling…"
                    : sure
                      ? `Yes, schedule for ${fmt(recipients.count)}`
                      : `Schedule for ${fmt(recipients.count)} ${recipients.count === 1 ? "person" : "people"}`
                  : sending
                    ? "Sending…"
                    : sure
                      ? `Yes, send to ${fmt(recipients.count)}`
                      : `Send to ${fmt(recipients.count)} ${recipients.count === 1 ? "person" : "people"}`}
              </button>
            </footer>
          </>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Sent history: each send of this template, and who it went to with what happened.
// ---------------------------------------------------------------------------

type Filter = "all" | "delivered" | "opened" | "clicked" | "bounced" | "failed" | "queued";

const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : "");

function stateOf(r: SendRecipient): { key: Exclude<Filter, "all">; label: string } {
  if (r.complainedAt) return { key: "bounced", label: "Marked spam" };
  if (r.bouncedAt) return { key: "bounced", label: "Bounced" };
  if (r.status === "failed") return { key: "failed", label: "Failed" };
  if (r.status === "queued") return { key: "queued", label: "Queued" };
  if (r.status === "skipped") return { key: "failed", label: "Skipped" };
  if (r.clickedAt) return { key: "clicked", label: "Clicked" };
  if (r.openedAt) return { key: "opened", label: "Opened" };
  if (r.deliveredAt) return { key: "delivered", label: "Delivered" };
  return { key: "delivered", label: "Sent" };
}

function SendHistory({ templateId, campaignsBase }: { templateId: string; campaignsBase: string }) {
  const [sends, setSends] = useState<TemplateSend[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    getTemplateSends(templateId)
      .then((res) => {
        if (!live) return;
        if ("error" in res) return setError(res.error);
        setSends(res);
        if (res[0]) setOpen(res[0].id);
      })
      .catch(() => live && setError("Couldn't load the send history."));
    return () => {
      live = false;
    };
  }, [templateId]);

  if (error)
    return (
      <div className="sdx-state">
        <Icon name="warning" size={22} />
        <p>{error}</p>
      </div>
    );
  if (!sends)
    return (
      <div className="sdx-hist">
        {[0, 1, 2].map((i) => (
          <div key={i} className="sdx-skel" style={{ height: 64 }} />
        ))}
      </div>
    );
  if (!sends.length)
    return (
      <div className="sdx-state">
        <Icon name="mail" size={22} />
        <p>This template hasn&apos;t been sent yet. Sends from here and from Email Marketing → Campaigns show up in this list.</p>
      </div>
    );
  return (
    <div className="sdx-hist">
      {sends.map((c) => {
        const pct = c.total ? Math.round((c.sent / c.total) * 100) : 0;
        return (
          <div key={c.id} className={`sdx-send${open === c.id ? " open" : ""}`}>
            <button type="button" className="sdx-send-head" aria-expanded={open === c.id} onClick={() => setOpen(open === c.id ? null : c.id)}>
              <Icon name={open === c.id ? "chevronDown" : "chevronRight"} size={14} />
              <span className="sdx-send-t">
                <b>{when(c.sentAt ?? c.createdAt)}</b>
                <span>{c.audience}</span>
              </span>
              <span className="sdx-send-n">
                <b>{fmt(c.sent)}</b>/{fmt(c.total)} sent
                {c.failed > 0 && <em className="bad">{fmt(c.failed)} failed</em>}
              </span>
              <span className={`sdx-pill ${c.status}`}>{c.status}</span>
              <span className="sdx-mini">
                <i style={{ width: `${pct}%` }} />
              </span>
            </button>
            {open === c.id && <Recipients campaignId={c.id} href={`${campaignsBase}/${c.id}`} />}
          </div>
        );
      })}
    </div>
  );
}

function Recipients({ campaignId, href }: { campaignId: string; href: string }) {
  const [rows, setRows] = useState<SendRecipient[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [q, setQ] = useState("");

  useEffect(() => {
    let live = true;
    getSendRecipients(campaignId)
      .then((res) => {
        if (!live) return;
        if ("error" in res) return setError(res.error);
        setRows(res);
      })
      .catch(() => live && setError("Couldn't load the recipients."));
    return () => {
      live = false;
    };
  }, [campaignId]);

  const counts = useMemo(() => {
    const m: Record<Filter, number> = { all: 0, delivered: 0, opened: 0, clicked: 0, bounced: 0, failed: 0, queued: 0 };
    for (const r of rows ?? []) {
      m.all++;
      const k = stateOf(r).key;
      m[k]++;
      // Opened and clicked mails were delivered too.
      if (k === "opened" || k === "clicked") m.delivered++;
      if (k === "clicked") m.opened++;
    }
    return m;
  }, [rows]);

  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return (rows ?? []).filter((r) => {
      const k = stateOf(r).key;
      const okFilter = filter === "all" || k === filter || (filter === "delivered" && (k === "opened" || k === "clicked")) || (filter === "opened" && k === "clicked");
      return okFilter && (!needle || `${r.name ?? ""} ${r.email}`.toLowerCase().includes(needle));
    });
  }, [rows, filter, q]);

  const exportCsv = () => {
    const head = "name,email,status,sent,delivered,opened,clicked,bounced,error";
    const esc = (v: string | null) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const body = (rows ?? []).map((r) => [r.name, r.email, stateOf(r).label, r.sentAt, r.deliveredAt, r.openedAt, r.clickedAt, r.bouncedAt, r.error].map(esc).join(","));
    const url = URL.createObjectURL(new Blob([[head, ...body].join("\n")], { type: "text/csv" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "recipients.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  if (error) return <p className="sdx-error sdx-pad">{error}</p>;
  if (!rows) return <div className="sdx-skel" style={{ height: 120, margin: 12 }} />;
  return (
    <div className="sdx-rcp">
      <div className="sdx-rcp-bar">
        {(["all", "delivered", "opened", "clicked", "bounced", "failed", "queued"] as Filter[])
          .filter((f) => f === "all" || counts[f] > 0)
          .map((f) => (
            <button key={f} type="button" className={`sdx-chip${filter === f ? " on" : ""}`} onClick={() => setFilter(f)}>
              {f === "all" ? "Everyone" : f[0].toUpperCase() + f.slice(1)}
              <em>{fmt(counts[f])}</em>
            </button>
          ))}
        <span className="sdx-sp" />
        <label className="sdx-search sm">
          <Icon name="search" size={13} />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a person" aria-label="Find a recipient" />
        </label>
        <button type="button" className="sdx-link" onClick={exportCsv}>
          <Icon name="download" size={13} />
          CSV
        </button>
        <Link className="sdx-link" href={href}>
          Open campaign
        </Link>
      </div>
      <div className="sdx-rcp-list">
        {shown.slice(0, 500).map((r) => {
          const st = stateOf(r);
          return (
            <div key={r.email} className="sdx-rcp-row">
              <span className="sdx-who">
                <b>{r.name || r.email.split("@")[0]}</b>
                <span>{r.email}</span>
              </span>
              <span className={`sdx-pill ${st.key}`} title={r.error ?? undefined}>
                {st.label}
              </span>
              <span className="sdx-muted sdx-time">{when(r.clickedAt ?? r.openedAt ?? r.deliveredAt ?? r.bouncedAt ?? r.sentAt)}</span>
            </div>
          );
        })}
        {!shown.length && <p className="sdx-muted sdx-pad">Nobody here.</p>}
        {shown.length > 500 && <p className="sdx-hint sdx-pad">Showing 500 of {fmt(shown.length)}. Download the CSV for everyone.</p>}
      </div>
    </div>
  );
}
