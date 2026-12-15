"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState, useTransition, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { useRouter } from "next/navigation";
import { Icon, type IconName } from "@/components/icons/Icon";
import { createWaLead, markWaRead, markWaUnread, retryWaMessage, sendWaReply, sendWaTemplate, setWaAi, updateWaConversation, type WaActionState, type WaTemplateChoice } from "@/lib/actions/whatsapp";
import { WA_CONVERSATION_STATUSES, formatPhone, replyWindowOpen, type WaAccount, type WaConversation, type WaConversationStatus, type WaLabel, type WaMessage, type WaTemplate } from "@/lib/whatsapp/types";
import { WaBubble, WaMedia } from "@/components/whatsapp/WaBubble";
import { fmtTime } from "@/components/whatsapp/status";
import { InfoPanel, LabelChip, LabelPicker, LeadModal, TemplatePickerBar, WindowTimer } from "@/components/whatsapp/WaInboxParts";
import { WaAutoReplyModal, WaLabelsModal } from "@/components/whatsapp/WaInboxSettings";
import { setupPending } from "@/lib/setup-pending";
import { FieldSuggest } from "@/components/ui/FieldSuggest";

// Inbox: every chat on the left (search, All / Unread / Mine / Unassigned,
// Active / Resolved, labels), the open chat on the right with its header
// actions, and, once the 24-hour window has closed, "Send template".

const BASE = "/brand/marketing/whatsapp/inbox";
type Filter = "all" | "unread" | "mine" | "unassigned";

const dayOf = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });

/** The separator above a day's messages: Today, Yesterday, or the date. */
function dayLabel(iso: string, now: number): string {
  const startOf = (t: number) => {
    const d = new Date(t);
    return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  };
  const diff = Math.round((startOf(now) - startOf(new Date(iso).getTime())) / 86_400_000);
  return diff === 0 ? "Today" : diff === 1 ? "Yesterday" : dayOf(iso);
}

function fmtRelative(iso: string, now: number): string {
  const mins = Math.floor(Math.max(0, now - new Date(iso).getTime()) / 60_000);
  if (mins < 1) return "now";
  if (mins < 60) return `${mins}m`;
  if (mins < 60 * 24) return `${Math.floor(mins / 60)}h`;
  if (mins < 60 * 24 * 7) return `${Math.floor(mins / 60 / 24)}d`;
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

export function WaInbox({
  conversations,
  activeId,
  messages: allMessages,
  templates,
  labels,
  account,
  aiSupported,
  meId,
  now,
}: {
  conversations: WaConversation[];
  activeId: string | null;
  messages: WaMessage[];
  /** Approved templates only. */
  templates: WaTemplate[];
  labels: WaLabel[];
  account: WaAccount;
  /** False until the database has the AI column (migration 0067). */
  aiSupported: boolean;
  meId: string;
  /** Server time when the page was rendered. */
  now: number;
}) {
  const router = useRouter();
  const [busy, startBusy] = useTransition();
  const [toast, setToast] = useState<{ ok: boolean; text: string } | null>(null);

  const [filter, setFilter] = useState<Filter>("all");
  const [resolvedTab, setResolvedTab] = useState(false);
  const [labelFilter, setLabelFilter] = useState("");
  const [search, setSearch] = useState("");

  const [draft, setDraft] = useState("");
  const [templateOpen, setTemplateOpen] = useState(false);
  const [infoOpen, setInfoOpen] = useState(false);
  const [settings, setSettings] = useState<"labels" | "auto" | null>(null);
  const [lead, setLead] = useState<{ error: string } | null>(null);

  // One popover at a time: "labels", "more", "settings".
  const [pop, setPop] = useState<string | null>(null);
  const [chatSearch, setChatSearch] = useState<string | null>(null);

  const logRef = useRef<HTMLDivElement>(null);

  // Internal notes from before are not part of the inbox any more.
  const messages = useMemo(() => allMessages.filter((m) => m.kind !== "note"), [allMessages]);
  const active = conversations.find((c) => c.id === activeId) ?? null;
  const windowOpen = active ? replyWindowOpen(active.last_inbound_at, now) : false;
  const canReply = !!active && windowOpen && active.contact.opted_in && account.status === "active";
  const isLead = !!active?.contact.tags.some((t) => t.toLowerCase() === "lead");

  // Newest message in view when the thread opens or grows.
  const lastId = messages[messages.length - 1]?.id;
  useEffect(() => {
    const el = logRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [activeId, lastId]);

  // Opening a chat reads it.
  const unreadActive = active?.unread_count ?? 0;
  useEffect(() => {
    if (activeId && unreadActive > 0) void markWaRead(activeId).then(() => router.refresh());
  }, [activeId, unreadActive, router]);

  // New customer messages and delivery ticks arrive by webhook: keep the view fresh.
  useEffect(() => {
    const t = window.setInterval(() => document.visibilityState === "visible" && router.refresh(), 10_000);
    return () => window.clearInterval(t);
  }, [router]);

  // Close the open popover on any click outside, or Esc.
  useEffect(() => {
    if (!pop) return;
    const close = () => setPop(null);
    const onDown = (e: MouseEvent) => !(e.target as HTMLElement).closest?.(".wa-menu-wrap") && close();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [pop]);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 3500);
    return () => window.clearTimeout(t);
  }, [toast]);

  const say = (res: WaActionState, quiet = false) => {
    if (res?.error) setToast({ ok: false, text: res.error });
    else if (res?.success && !quiet) setToast({ ok: true, text: res.success });
    router.refresh();
  };
  const run = (fn: () => Promise<WaActionState>, quiet = false) => startBusy(async () => say(await fn(), quiet));

  const open = (id: string) => {
    setChatSearch(null);
    setTemplateOpen(false);
    setDraft("");
    router.push(`${BASE}?c=${id}`, { scroll: false });
  };

  const needle = search.trim().toLowerCase();
  const digits = needle.replace(/\D/g, "");
  const shown = conversations.filter((c) => {
    if (resolvedTab ? c.status !== "resolved" : c.status === "resolved") return false;
    if (filter === "unread" && c.unread_count === 0) return false;
    if (filter === "mine" && c.assigned_to !== meId) return false;
    if (filter === "unassigned" && c.assigned_to) return false;
    if (labelFilter && !c.labels.includes(labelFilter)) return false;
    if (!needle) return true;
    return (c.contact.name ?? "").toLowerCase().includes(needle) || (digits.length > 2 && c.contact.phone.includes(digits)) || (c.last_message_preview ?? "").toLowerCase().includes(needle);
  });
  const unreadTotal = conversations.filter((c) => c.unread_count > 0).length;

  function markAllRead() {
    const ids = conversations.filter((c) => c.unread_count > 0).map((c) => c.id);
    if (!ids.length) return;
    startBusy(async () => {
      await Promise.all(ids.map((id) => markWaRead(id)));
      setToast({ ok: true, text: "All chats marked as read" });
      router.refresh();
    });
  }

  function send() {
    const text = draft.trim();
    if (!active || !text) return;
    setDraft("");
    run(() => sendWaReply(active.id, text, null), true);
  }

  function onKeyDown(e: ReactKeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      send();
    }
  }

  function sendTemplate(choice: WaTemplateChoice) {
    if (!active) return;
    startBusy(async () => {
      const res = await sendWaTemplate(active.id, choice);
      if (!res?.error) setTemplateOpen(false);
      say(res);
    });
  }

  function saveLead(name: string) {
    if (!active) return;
    startBusy(async () => {
      const res = await createWaLead(active.id, name);
      if (res?.error) return setLead({ error: res.error });
      setLead(null);
      say(res);
    });
  }

  const copy = (text: string, done: string) =>
    navigator.clipboard.writeText(text).then(
      () => setToast({ ok: true, text: done }),
      () => setToast({ ok: false, text: "Could not copy" }),
    );

  const toggleLabel = (c: WaConversation, name: string) => run(() => updateWaConversation(c.id, { labels: c.labels.includes(name) ? c.labels.filter((l) => l !== name) : [...c.labels, name] }), true);
  const assign = (c: WaConversation, to: "me" | "none") => run(() => updateWaConversation(c.id, { assign: to }));
  const setStatus = (c: WaConversation, status: WaConversationStatus) => run(() => updateWaConversation(c.id, { status }));

  function jumpTo(id: string) {
    const el = document.getElementById(`wa-m-${id}`);
    if (!el) return;
    el.scrollIntoView({ block: "center", behavior: "smooth" });
    el.classList.add("flash");
    window.setTimeout(() => el.classList.remove("flash"), 1600);
  }

  // In-chat search, newest match first.
  const chatNeedle = (chatSearch ?? "").trim().toLowerCase();
  const matches = chatNeedle ? messages.filter((m) => m.body.toLowerCase().includes(chatNeedle)).reverse() : [];

  // The ⋮ menu of the open chat.
  function conversationMenu(c: WaConversation, close: () => void) {
    const items: { label: string; icon: IconName; fn: () => void }[] = [];
    items.push({ label: c.assigned_to === meId ? "Unassign me" : "Assign to me", icon: "creators", fn: () => assign(c, c.assigned_to === meId ? "none" : "me") });
    for (const s of WA_CONVERSATION_STATUSES) {
      if (s.key !== c.status) items.push({ label: `Mark ${s.label}`, icon: s.key === "resolved" ? "checkCircle" : s.key === "pending" ? "clock" : "refresh", fn: () => setStatus(c, s.key) });
    }
    if (c.unread_count === 0) items.push({ label: "Mark unread", icon: "mail", fn: () => run(() => markWaUnread(c.id), true) });
    items.push({ label: "Contact info & labels", icon: "info", fn: () => setInfoOpen(true) });
    items.push({ label: "Copy Phone Number", icon: "copy", fn: () => void copy(formatPhone(c.contact.phone), "Number copied") });
    return items.map((item) => (
      <button
        key={item.label}
        type="button"
        role="menuitem"
        onClick={() => {
          close();
          item.fn();
        }}
      >
        <Icon name={item.icon} size={13} /> {item.label}
      </button>
    ));
  }

  const senderLine = account.sender_mode === "dedicated" && account.dedicated_phone ? formatPhone(account.dedicated_phone) : "BrandGills shared line";

  return (
    <div className={`wa-inbox${active ? " has-active" : ""}${infoOpen && active ? " has-info" : ""}`}>
      {toast && <div className={`wa-toast ${toast.ok ? "ok" : "err"}`}>{toast.text}</div>}

      <aside className="wa-list">
        <div className="wa-list-head">
          <div>
            <b>
              Inbox <span>{conversations.length}</span>
            </b>
            <small>
              <i className="wa-dot live" /> {senderLine}
            </small>
          </div>
          <span className="wa-list-tools">
            <button type="button" className="icon-btn" onClick={markAllRead} disabled={busy || unreadTotal === 0} aria-label="Mark all chats as read" title={unreadTotal ? "Mark all as read" : "Everything is read"}>
              <Icon name="mail" size={15} />
            </button>
            <span className="wa-menu-wrap">
              <button type="button" className="icon-btn" onClick={() => setPop(pop === "settings" ? null : "settings")} aria-label="Inbox settings" title="Inbox settings" aria-expanded={pop === "settings"}>
                <Icon name="settings" size={15} />
              </button>
              {pop === "settings" && (
                <span className="wa-menu" role="menu">
                  {(
                    [
                      ["labels", "Labels", "flag"],
                      ["auto", "Greeting & away messages", "clock"],
                    ] as const
                  ).map(([key, label, icon]) => (
                    <button
                      key={key}
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setPop(null);
                        setSettings(key);
                      }}
                    >
                      <Icon name={icon} size={13} /> {label}
                    </button>
                  ))}
                </span>
              )}
            </span>
          </span>
        </div>
        <label className="wa-search">
          <Icon name="search" size={14} />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search conversations…" aria-label="Search conversations" />
        </label>
        <div className="wa-pills-row">
          {(
            [
              ["all", "All"],
              ["unread", `Unread${unreadTotal ? ` ${unreadTotal}` : ""}`],
              ["mine", "Mine"],
              ["unassigned", "Unassigned"],
            ] as const
          ).map(([key, label]) => (
            <button key={key} type="button" className={`wa-pill-btn${filter === key ? " on" : ""}`} onClick={() => setFilter(key)}>
              {label}
            </button>
          ))}
        </div>
        <div className="wa-list-row">
          <div className="wa-seg">
            <button type="button" className={!resolvedTab ? "on" : ""} onClick={() => setResolvedTab(false)}>
              Active
            </button>
            <button type="button" className={resolvedTab ? "on" : ""} onClick={() => setResolvedTab(true)}>
              Resolved
            </button>
          </div>
          <select value={labelFilter} onChange={(e) => setLabelFilter(e.target.value)} aria-label="Filter by label">
            <option value="">All labels</option>
            {labels.map((l) => (
              <option key={l.id} value={l.name}>
                {l.name}
              </option>
            ))}
          </select>
        </div>

        <div className="wa-convs">
          {shown.length === 0 && (
            <p className="wa-empty-line">
              {conversations.length === 0 ? (
                <>
                  No conversations yet. They appear here when you send <Link href="/brand/marketing/whatsapp/campaigns/new">a campaign</Link> or a customer messages you.
                </>
              ) : (
                "No conversations match these filters."
              )}
            </p>
          )}
          {shown.map((c) => (
            <button key={c.id} type="button" className={`wa-conv${c.id === activeId ? " active" : ""}${c.unread_count > 0 ? " unread" : ""}`} onClick={() => open(c.id)}>
              <span className="wa-av">
                <Icon name="creators" size={18} />
              </span>
              <span className="wa-conv-txt">
                <span className="wa-conv-top">
                  <b>{c.contact.name || "Unknown"}</b>
                  <small>{fmtRelative(c.last_message_at, now)}</small>
                </span>
                <span className="wa-conv-prev">
                  {c.last_message_direction === "out" && <Icon name="check" size={11} />}
                  <span>{c.last_message_preview || formatPhone(c.contact.phone)}</span>
                </span>
              </span>
            </button>
          ))}
        </div>
      </aside>

      <section className="wa-thread">
        {!active ? (
          <div className="wa-thread-empty">
            <Icon name="chatDouble" size={34} />
            <b>Pick a conversation</b>
            <p>Choose a chat on the left to read and reply to it.</p>
          </div>
        ) : (
          <>
            <header className="wa-thread-head">
              <button type="button" className="icon-btn wa-back" onClick={() => router.push(BASE, { scroll: false })} aria-label="Back to conversations">
                <Icon name="chevronLeft" size={16} />
              </button>
              <button type="button" className="wa-thread-id" onClick={() => setInfoOpen((v) => !v)} title="Contact info">
                <span className="wa-av">
                  <Icon name="creators" size={18} />
                </span>
                <span className="wa-thread-who">
                  <b>
                    {active.contact.name || "Unknown"}
                    {active.labels.map((l) => (
                      <LabelChip key={l} name={l} labels={labels} />
                    ))}
                  </b>
                  <small>
                    {formatPhone(active.contact.phone)}
                    {!active.contact.opted_in ? " · opted out" : ""}
                  </small>
                </span>
              </button>
              <span className="wa-menu-wrap">
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setPop(pop === "labels" ? null : "labels")} aria-expanded={pop === "labels"}>
                  <Icon name="flag" size={12} /> Label
                </button>
                {pop === "labels" && (
                  <LabelPicker
                    labels={labels}
                    active={active.labels}
                    onToggle={(name) => toggleLabel(active, name)}
                    onManage={() => {
                      setPop(null);
                      setSettings("labels");
                    }}
                  />
                )}
              </span>
              <div className="wa-thread-actions">
                <WindowTimer lastInboundAt={active.last_inbound_at} serverNow={now} />
                <button
                  type="button"
                  className={`wa-chip ai${active.ai_enabled ? " on" : ""}`}
                  disabled={busy}
                  aria-pressed={!!active.ai_enabled}
                  title={active.ai_enabled ? "AI answers this chat's new messages. Click to turn it off." : "Click to let the AI answer this chat's new messages."}
                  onClick={() => (aiSupported ? run(() => setWaAi(active.id, !active.ai_enabled)) : setToast({ ok: false, text: setupPending("AI replies need the database update 0067_wa_ai_replies.sql. Run it in Supabase first.") }))}
                >
                  <i /> {active.ai_enabled ? "AI active" : "AI off"}
                </button>
                <button type="button" className="icon-btn" onClick={() => setChatSearch(chatSearch === null ? "" : null)} aria-label="Search in chat" title="Search in chat">
                  <Icon name="search" size={15} />
                </button>
                <button type="button" className="icon-btn" onClick={() => setInfoOpen((v) => !v)} aria-label="Contact info" title="Contact info" aria-pressed={infoOpen}>
                  <Icon name="info" size={15} />
                </button>
                <a className="icon-btn" href={`tel:+${active.contact.phone}`} aria-label="Call this number" title="Call">
                  <Icon name="phone" size={15} />
                </a>
                <span className="wa-menu-wrap">
                  <button type="button" className="icon-btn" onClick={() => setPop(pop === "more" ? null : "more")} aria-label="More options" title="More" aria-expanded={pop === "more"}>
                    <Icon name="moreHoriz" size={15} />
                  </button>
                  {pop === "more" && (
                    <span className="wa-menu" role="menu">
                      {conversationMenu(active, () => setPop(null))}
                    </span>
                  )}
                </span>
                {isLead ? (
                  <span className="wa-chip live">
                    <Icon name="checkCircle" size={12} /> Lead
                  </span>
                ) : (
                  <button type="button" className="btn btn-gold btn-sm" onClick={() => setLead({ error: "" })}>
                    <Icon name="plus" size={13} /> Create Lead
                  </button>
                )}
              </div>
            </header>

            {chatSearch !== null && (
              <div className="wa-chat-search">
                <label className="wa-search">
                  <Icon name="search" size={14} />
                  <input value={chatSearch} onChange={(e) => setChatSearch(e.target.value)} placeholder="Search in this chat…" aria-label="Search in this chat" autoFocus />
                </label>
                <span className="wa-muted">{chatNeedle ? `${matches.length} match${matches.length === 1 ? "" : "es"}` : ""}</span>
                <button type="button" className="icon-btn" onClick={() => setChatSearch(null)} aria-label="Close search">
                  <Icon name="close" size={14} />
                </button>
                {matches.length > 0 && (
                  <ul>
                    {matches.slice(0, 30).map((m) => (
                      <li key={m.id}>
                        <button type="button" onClick={() => jumpTo(m.id)}>
                          <small>
                            {dayOf(m.created_at)} · {fmtTime(m.created_at)}
                          </small>
                          <span>{m.body}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            <div className="wa-log" ref={logRef}>
              {messages.length === 0 && <p className="wa-empty-line">No messages yet. Send a template to start the conversation.</p>}
              {messages.map((m, i) => {
                const day = dayOf(m.created_at);
                const divider = i === 0 || day !== dayOf(messages[i - 1].created_at);
                return (
                  <div key={m.id} id={`wa-m-${m.id}`} className="wa-log-item">
                    {divider && (
                      <span className="wa-day" suppressHydrationWarning>
                        {dayLabel(m.created_at, now)}
                      </span>
                    )}
                    <WaBubble
                      direction={m.direction}
                      headerType={m.template?.header_type ?? "none"}
                      header={m.template?.header_text}
                      headerMedia={m.template?.header_media_url}
                      body={m.body}
                      footer={m.template?.footer}
                      buttons={m.template?.buttons ?? []}
                      time={fmtTime(m.created_at)}
                      status={m.status}
                      error={m.error}
                      media={m.media_type ? <WaMedia type={m.media_type} src={m.media_src} fileName={m.file_name} /> : null}
                    >
                      {m.status === "failed" && (
                        <button type="button" className="wa-retry" disabled={busy || (m.kind !== "text" && m.kind !== "template")} onClick={() => run(() => retryWaMessage(m.id))} title={m.error ?? "This message was not delivered"}>
                          <Icon name="refresh" size={11} /> Not sent{m.kind === "text" || m.kind === "template" ? " · Tap to retry" : ""}
                        </button>
                      )}
                    </WaBubble>
                  </div>
                );
              })}
            </div>

            <footer className="wa-composer">
              {!active.contact.opted_in ? (
                <p className="wa-window-closed">
                  <Icon name="stopCircle" size={15} />
                  <span>
                    <b>This contact opted out.</b> They won&apos;t receive messages until they opt back in (by sending START, or from the Contacts page).
                  </span>
                </p>
              ) : !windowOpen ? (
                <>
                  <div className="wa-closed-bar">
                    <span className="wa-closed-ic">
                      <Icon name="clock" size={16} />
                    </span>
                    <span className="wa-closed-txt">
                      <b>24-hour reply window has closed</b>
                      <small>Send an approved template to restart the conversation. Free-form replies open again once they reply.</small>
                    </span>
                    <button type="button" className="wa-send-template" onClick={() => setTemplateOpen((v) => !v)} aria-expanded={templateOpen}>
                      <Icon name="send" size={14} /> Send template
                    </button>
                  </div>
                  {templateOpen && <TemplatePickerBar key={active.id} templates={templates} contact={active.contact} busy={busy} onSend={sendTemplate} onBack={() => setTemplateOpen(false)} />}
                </>
              ) : (
                <>
                  <div className="wa-compose-row">
                    <textarea rows={2} value={draft} onChange={(e) => setDraft(e.target.value)} onKeyDown={onKeyDown} placeholder="Type a message. Enter to send, Shift + Enter for a new line." aria-label="Message" disabled={!canReply} />
                    <FieldSuggest kind="wa_reply" />
                    <button type="button" className="btn btn-gold" disabled={busy || !draft.trim() || !canReply} onClick={send}>
                      <Icon name="send" size={13} /> Send
                    </button>
                  </div>
                  {account.status !== "active" && <p className="wa-muted wa-small">WhatsApp is paused. Resume it in Settings to send messages.</p>}
                </>
              )}
            </footer>
          </>
        )}
      </section>

      {infoOpen && active && (
        <InfoPanel
          key={active.id}
          conversation={active}
          labels={labels}
          meId={meId}
          busy={busy}
          onClose={() => setInfoOpen(false)}
          onToggleLabel={(name) => toggleLabel(active, name)}
          onManageLabels={() => setSettings("labels")}
          onAssign={(to) => assign(active, to)}
          onStatus={(status) => setStatus(active, status)}
          onCopy={() => void copy(formatPhone(active.contact.phone), "Number copied")}
        />
      )}

      {lead && active && <LeadModal key={active.id} name={active.contact.name ?? ""} phone={active.contact.phone} busy={busy} error={lead.error} onClose={() => setLead(null)} onSave={saveLead} />}
      {settings === "labels" && <WaLabelsModal labels={labels} onClose={() => setSettings(null)} />}
      {settings === "auto" && <WaAutoReplyModal account={account} onClose={() => setSettings(null)} />}
    </div>
  );
}
