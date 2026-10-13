"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState, useTransition, type ClipboardEvent, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { useRouter } from "next/navigation";
import { Icon, type IconName } from "@/components/icons/Icon";
import { EmojiPicker } from "@/components/ui/EmojiPicker";
import {
  addWaNote,
  forwardWaMessage,
  markWaRead,
  markWaUnread,
  reactWaMessage,
  removeWaMessage,
  retryWaMessage,
  sendWaMedia,
  sendWaReply,
  sendWaTemplate,
  starWaMessage,
  updateWaConversation,
  uploadWaMedia,
  type WaActionState,
  type WaTemplateChoice,
} from "@/lib/actions/whatsapp";
import {
  WA_CONVERSATION_STATUSES,
  chatVariableValues,
  fillChatVariables,
  formatPhone,
  missingChatVariables,
  replyWindowOpen,
  type WaAccount,
  type WaConversation,
  type WaConversationStatus,
  type WaLabel,
  type WaMessage,
  type WaQuickReply,
  type WaTemplate,
} from "@/lib/whatsapp/types";
import { WaBubble, WaMedia } from "@/components/whatsapp/WaBubble";
import { fmtTime } from "@/components/whatsapp/status";
import { AttachmentComposer, ForwardModal, ImageLightbox, InfoPanel, LabelChip, LabelPicker, ReactionPicker, TemplatePickerBar, VariablesPrompt, WindowTimer } from "@/components/whatsapp/WaInboxParts";
import { WaAutoReplyModal, WaLabelsModal, WaQuickRepliesModal } from "@/components/whatsapp/WaInboxSettings";

const BASE = "/brand/marketing/whatsapp/inbox";
type Filter = "all" | "unread" | "mine" | "unassigned";
const MAX_FILE = 16 * 1024 * 1024;

const dayOf = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });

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
  messages,
  templates,
  labels,
  quickReplies,
  account,
  meId,
  now,
}: {
  conversations: WaConversation[];
  activeId: string | null;
  messages: WaMessage[];
  /** Approved templates only. */
  templates: WaTemplate[];
  labels: WaLabel[];
  quickReplies: WaQuickReply[];
  account: WaAccount;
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
  const [mode, setMode] = useState<"reply" | "note" | "template">("reply");
  const [replyTo, setReplyTo] = useState<WaMessage | null>(null);
  const [quickIndex, setQuickIndex] = useState(0);
  const [prompt, setPrompt] = useState<{ text: string; missing: string[] } | null>(null);

  const [attachment, setAttachment] = useState<File | null>(null);
  const [attachError, setAttachError] = useState("");
  const [forwardOf, setForwardOf] = useState<WaMessage | null>(null);
  const [lightbox, setLightbox] = useState<string | null>(null);
  const [infoOpen, setInfoOpen] = useState(false);
  const [settings, setSettings] = useState<"labels" | "quick" | "auto" | null>(null);

  // One popover at a time: "labels", "more", "settings", "msg:<id>", "react:<id>".
  const [pop, setPop] = useState<string | null>(null);
  const [context, setContext] = useState<{ x: number; y: number; conversation: WaConversation } | null>(null);
  const [chatSearch, setChatSearch] = useState<string | null>(null);
  const [atBottom, setAtBottom] = useState(true);

  const logRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const active = conversations.find((c) => c.id === activeId) ?? null;
  const windowOpen = active ? replyWindowOpen(active.last_inbound_at, now) : false;
  const canReply = !!active && windowOpen && active.contact.opted_in && account.status === "active";
  const known = useMemo(() => (active ? chatVariableValues(active.contact, account.display_name) : {}), [active, account.display_name]);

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

  // Close popovers and the right-click menu on any click outside, or Esc.
  const anyOpen = !!(pop || context);
  useEffect(() => {
    if (!anyOpen) return;
    const close = () => {
      setPop(null);
      setContext(null);
    };
    const onDown = (e: MouseEvent) => !(e.target as HTMLElement).closest?.(".wa-menu-wrap, .wa-context") && close();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [anyOpen]);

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
    setReplyTo(null);
    setChatSearch(null);
    setMode("reply");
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
  const activeToday = conversations.filter((c) => now - new Date(c.last_message_at).getTime() < 86_400_000).length;

  // "/" quick replies while typing a reply.
  const quickQuery = mode === "reply" && draft.startsWith("/") && !draft.includes(" ") && !draft.includes("\n") ? draft.slice(1).toLowerCase() : null;
  const quickMatches = quickQuery === null ? [] : quickReplies.filter((q) => q.shortcut.includes(quickQuery)).slice(0, 6);

  function pickQuick(q: WaQuickReply) {
    // Known variables are filled in right away so the real text is visible; unknown ones are asked for on send.
    setDraft(fillChatVariables(q.message, known));
    setQuickIndex(0);
    inputRef.current?.focus();
  }

  function sendText(text: string) {
    if (!active) return;
    const replyId = replyTo?.id ?? null;
    setDraft("");
    setReplyTo(null);
    setPrompt(null);
    run(() => sendWaReply(active.id, text, replyId), true);
  }

  function submit() {
    const text = draft.trim();
    if (!active || !text) return;
    if (mode === "note") {
      setDraft("");
      return run(() => addWaNote(active.id, text));
    }
    const missing = missingChatVariables(text, known);
    if (missing.length) return setPrompt({ text, missing });
    sendText(fillChatVariables(text, known));
  }

  function onKeyDown(e: ReactKeyboardEvent<HTMLTextAreaElement>) {
    if (quickMatches.length) {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        return setQuickIndex((i) => (i + (e.key === "ArrowDown" ? 1 : quickMatches.length - 1)) % quickMatches.length);
      }
      if (e.key === "Enter" || e.key === "Tab") {
        e.preventDefault();
        return pickQuick(quickMatches[Math.min(quickIndex, quickMatches.length - 1)]);
      }
    }
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      submit();
    }
  }

  // WhatsApp's own formatting: *bold*, _italic_, ~strike~.
  function wrap(mark: string) {
    const el = inputRef.current;
    const start = el?.selectionStart ?? draft.length;
    const end = el?.selectionEnd ?? draft.length;
    setDraft(draft.slice(0, start) + mark + draft.slice(start, end) + mark + draft.slice(end));
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(start + mark.length, end + mark.length);
    });
  }

  function pickFile(file: File | undefined | null) {
    if (!file) return;
    if (file.size > MAX_FILE) return setToast({ ok: false, text: "File is too large (max 16MB)" });
    if (file.size === 0) return setToast({ ok: false, text: "That file is empty" });
    setAttachError("");
    setAttachment(file);
  }

  // Ctrl+V of a screenshot or image straight into the composer.
  function onPaste(e: ClipboardEvent<HTMLTextAreaElement>) {
    const file = Array.from(e.clipboardData.files)[0];
    if (file && canReply) {
      e.preventDefault();
      pickFile(file);
    }
  }

  function sendAttachment(caption: string) {
    if (!active || !attachment) return;
    const replyId = replyTo?.id ?? null;
    setAttachError("");
    startBusy(async () => {
      const fd = new FormData();
      fd.set("file", attachment);
      const up = await uploadWaMedia(fd);
      if (up.error || !up.url) return setAttachError(up.error ?? "The file could not be uploaded.");
      const res = await sendWaMedia(active.id, { url: up.url, mime: up.mime ?? attachment.type, name: up.name ?? attachment.name, caption }, replyId);
      if (res?.error) return setAttachError(res.error);
      setAttachment(null);
      setReplyTo(null);
      router.refresh();
    });
  }

  function sendTemplate(choice: WaTemplateChoice) {
    if (!active) return;
    startBusy(async () => {
      const res = await sendWaTemplate(active.id, choice);
      if (!res?.error) setMode("reply");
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

  // The same actions from either place: a right-click on the list row, or the open chat's "More" menu.
  function conversationMenu(c: WaConversation, close: () => void) {
    const items: { label: string; icon: IconName; fn: () => void }[] = [];
    if (c.id !== activeId) items.push({ label: "Open Chat", icon: "chat", fn: () => open(c.id) });
    items.push({ label: c.assigned_to === meId ? "Unassign me" : "Assign to me", icon: "creators", fn: () => assign(c, c.assigned_to === meId ? "none" : "me") });
    for (const s of WA_CONVERSATION_STATUSES) {
      if (s.key !== c.status) items.push({ label: `Mark ${s.label}`, icon: s.key === "resolved" ? "checkCircle" : s.key === "pending" ? "clock" : "refresh", fn: () => setStatus(c, s.key) });
    }
    if (c.unread_count === 0) items.push({ label: "Mark unread", icon: "mail", fn: () => run(() => markWaUnread(c.id), true) });
    items.push({
      label: "Contact info & labels",
      icon: "info",
      fn: () => {
        if (c.id !== activeId) open(c.id);
        setInfoOpen(true);
      },
    });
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
              Chats <span>{conversations.length}</span>
            </b>
            <small>
              <i className="wa-dot live" /> {senderLine}
            </small>
          </div>
          <span className="wa-menu-wrap">
            <button type="button" className="icon-btn" onClick={() => setPop(pop === "settings" ? null : "settings")} aria-label="Inbox settings" title="Inbox settings" aria-expanded={pop === "settings"}>
              <Icon name="settings" size={15} />
            </button>
            {pop === "settings" && (
              <span className="wa-menu" role="menu">
                {(
                  [
                    ["labels", "Labels", "flag"],
                    ["quick", "Quick replies", "reply"],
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
            <button
              key={c.id}
              type="button"
              className={`wa-conv${c.id === activeId ? " active" : ""}${c.unread_count > 0 ? " unread" : ""}`}
              onClick={() => open(c.id)}
              onContextMenu={(e) => {
                e.preventDefault();
                setContext({ x: Math.min(e.clientX, window.innerWidth - 230), y: Math.min(e.clientY, window.innerHeight - 290), conversation: c });
              }}
            >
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
                  {c.unread_count > 0 && <em className="wa-unread">{c.unread_count}</em>}
                </span>
                {(c.labels.length > 0 || c.status === "pending" || c.assigneeName) && (
                  <span className="wa-conv-tags">
                    {c.status === "pending" && <span className="wa-pill">Pending</span>}
                    {c.labels.map((l) => (
                      <LabelChip key={l} name={l} labels={labels} />
                    ))}
                    {c.assigneeName && <span className="wa-pill gold">{c.assigned_to === meId ? "You" : c.assigneeName}</span>}
                  </span>
                )}
              </span>
            </button>
          ))}
        </div>
      </aside>

      <section className="wa-thread">
        {!active ? (
          <div className="wa-thread-empty">
            <Icon name="chatDouble" size={34} />
            <b>Shared inbox</b>
            <p>Everyone on your team can see and reply to these conversations. Pick one on the left to start.</p>
            <div className="wa-detail-grid">
              <div>
                <small>Total Chats</small>
                <b>{conversations.length}</b>
              </div>
              <div>
                <small>Unread</small>
                <b>{unreadTotal}</b>
              </div>
              <div>
                <small>Active Today</small>
                <b>{activeToday}</b>
              </div>
            </div>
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
                    {active.assigneeName ? ` · Assigned to ${active.assigned_to === meId ? "you" : active.assigneeName}` : ""}
                    {!active.contact.opted_in ? " · opted out" : ""}
                  </small>
                </span>
              </button>
              <div className="wa-thread-actions">
                <WindowTimer lastInboundAt={active.last_inbound_at} serverNow={now} />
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

            <div
              className="wa-log"
              ref={logRef}
              onScroll={(e) => {
                const el = e.currentTarget;
                setAtBottom(el.scrollHeight - el.scrollTop - el.clientHeight < 160);
              }}
            >
              {messages.length === 0 && <p className="wa-empty-line">No messages yet. Send a template to start the conversation.</p>}
              {messages.map((m, i) => {
                const day = dayOf(m.created_at);
                const divider = i === 0 || day !== dayOf(messages[i - 1].created_at);
                const note = m.kind === "note";
                const menuOpen = pop === `msg:${m.id}`;
                const reactOpen = pop === `react:${m.id}`;
                const close = () => setPop(null);
                return (
                  <div key={m.id} id={`wa-m-${m.id}`} className="wa-log-item">
                    {divider && <span className="wa-day">{day}</span>}
                    <WaBubble
                      direction={m.direction}
                      note={note}
                      headerType={m.template?.header_type ?? "none"}
                      header={m.template?.header_text}
                      headerMedia={m.template?.header_media_url}
                      body={m.body}
                      footer={m.template?.footer}
                      buttons={m.template?.buttons ?? []}
                      time={fmtTime(m.created_at)}
                      status={m.status}
                      error={m.error}
                      sender={m.senderName}
                      starred={m.starred}
                      media={m.media_type ? <WaMedia type={m.media_type} src={m.media_src} fileName={m.file_name} onOpen={setLightbox} /> : null}
                      quoted={
                        m.replyTo ? (
                          <button type="button" className="wa-quoted" onClick={() => jumpTo(m.replyTo!.id)}>
                            <b>{m.replyTo.direction === "out" ? "You" : active.contact.name || "Customer"}</b>
                            <span>{m.replyTo.body || "Attachment"}</span>
                          </button>
                        ) : null
                      }
                      reactions={
                        m.reaction || m.customer_reaction ? (
                          <button
                            type="button"
                            className="wa-reaction"
                            onClick={() => m.reaction && run(() => reactWaMessage(m.id, ""), true)}
                            title={[m.customer_reaction && `${active.contact.name || "Customer"} reacted ${m.customer_reaction}`, m.reaction && `You reacted ${m.reaction}. Click to remove`].filter(Boolean).join(" · ")}
                          >
                            {m.customer_reaction}
                            {m.reaction}
                          </button>
                        ) : null
                      }
                    >
                      {m.status === "failed" && (
                        <button type="button" className="wa-retry" disabled={busy || m.kind !== "text"} onClick={() => run(() => retryWaMessage(m.id), true)} title={m.error ?? "This message was not delivered"}>
                          <Icon name="refresh" size={11} /> Not sent{m.kind === "text" ? " · Tap to retry" : ""}
                        </button>
                      )}
                      <span className={`wa-msg-tools wa-menu-wrap${menuOpen || reactOpen ? " open" : ""}`}>
                        {m.canReact && (
                          <button type="button" className="icon-btn" onClick={() => setPop(reactOpen ? null : `react:${m.id}`)} aria-label="React to message" title="React">
                            <Icon name="smile" size={14} />
                          </button>
                        )}
                        <button type="button" className="icon-btn" onClick={() => setPop(menuOpen ? null : `msg:${m.id}`)} aria-label="More options" title="More options" aria-expanded={menuOpen}>
                          <Icon name="chevronDown" size={14} />
                        </button>
                        {reactOpen && (
                          <ReactionPicker
                            current={m.reaction}
                            onPick={(emoji) => {
                              close();
                              run(() => reactWaMessage(m.id, emoji), true);
                            }}
                          />
                        )}
                        {menuOpen && (
                          <span className="wa-menu" role="menu">
                            {!note && (
                              <button
                                type="button"
                                role="menuitem"
                                onClick={() => {
                                  close();
                                  setMode("reply");
                                  setReplyTo(m);
                                  inputRef.current?.focus();
                                }}
                              >
                                <Icon name="reply" size={13} /> Reply
                              </button>
                            )}
                            {!note && (
                              <button
                                type="button"
                                role="menuitem"
                                onClick={() => {
                                  close();
                                  setForwardOf(m);
                                }}
                              >
                                <Icon name="arrowRight" size={13} /> Forward
                              </button>
                            )}
                            {m.body && (
                              <button
                                type="button"
                                role="menuitem"
                                onClick={() => {
                                  close();
                                  void copy(m.body, "Copied");
                                }}
                              >
                                <Icon name="copy" size={13} /> Copy text
                              </button>
                            )}
                            {!note && (
                              <button
                                type="button"
                                role="menuitem"
                                onClick={() => {
                                  close();
                                  run(() => starWaMessage(m.id, !m.starred), true);
                                }}
                              >
                                <Icon name="star" size={13} /> {m.starred ? "Unstar" : "Star"}
                              </button>
                            )}
                            <button
                              type="button"
                              role="menuitem"
                              className="danger"
                              onClick={() => {
                                close();
                                run(() => removeWaMessage(m.id));
                              }}
                            >
                              <Icon name="trash" size={13} /> {note ? "Delete note" : "Delete for me"}
                            </button>
                          </span>
                        )}
                      </span>
                    </WaBubble>
                  </div>
                );
              })}
            </div>
            {!atBottom && (
              <button type="button" className="wa-jump" onClick={() => logRef.current?.scrollTo({ top: logRef.current.scrollHeight, behavior: "smooth" })} aria-label="Jump to latest message" title="Jump to latest">
                <Icon name="chevronDown" size={16} />
              </button>
            )}

            <footer className="wa-composer">
              {!active.contact.opted_in ? (
                <p className="wa-window-closed">
                  <Icon name="stopCircle" size={15} />
                  <span>
                    <b>This contact opted out.</b> They won&apos;t receive messages until they opt back in (by sending START, or from the Contacts page).
                  </span>
                </p>
              ) : mode === "template" || !windowOpen ? (
                <>
                  {!windowOpen && (
                    <p className="wa-window-closed">
                      <Icon name="clock" size={15} />
                      <span>
                        <b>24-hour reply window has closed.</b> Send an approved template to restart the conversation. Free-form replies open again once they reply.
                      </span>
                    </p>
                  )}
                  <TemplatePickerBar key={active.id} templates={templates} contact={active.contact} busy={busy} onSend={sendTemplate} onBack={windowOpen ? () => setMode("reply") : undefined} />
                  {!windowOpen && (
                    <button type="button" className="wa-link-btn" onClick={() => setMode(mode === "note" ? "reply" : "note")}>
                      <Icon name="lock" size={11} /> {mode === "note" ? "Hide note box" : "Add an internal note instead"}
                    </button>
                  )}
                  {!windowOpen && mode === "note" && (
                    <div className="wa-compose-row note">
                      <textarea ref={inputRef} rows={2} value={draft} onChange={(e) => setDraft(e.target.value)} onKeyDown={onKeyDown} placeholder="Internal note. Only your team sees this." aria-label="Internal note" />
                      <button type="button" className="btn btn-gold" disabled={busy || !draft.trim()} onClick={submit}>
                        Add note
                      </button>
                    </div>
                  )}
                </>
              ) : (
                <>
                  {replyTo && (
                    <div className="wa-replying">
                      <span>
                        <b>Replying to {replyTo.direction === "out" ? "yourself" : active.contact.name || "customer"}</b>
                        <small>{replyTo.body || "Attachment"}</small>
                      </span>
                      <button type="button" className="icon-btn" onClick={() => setReplyTo(null)} aria-label="Cancel reply">
                        <Icon name="close" size={13} />
                      </button>
                    </div>
                  )}
                  {quickMatches.length > 0 && (
                    <div className="wa-quick-menu" role="listbox" aria-label="Quick replies">
                      {quickMatches.map((q, i) => (
                        <button key={q.id} type="button" role="option" aria-selected={i === quickIndex} className={i === quickIndex ? "on" : ""} onClick={() => pickQuick(q)}>
                          <b>/{q.shortcut}</b>
                          <span>{q.message}</span>
                        </button>
                      ))}
                      <button type="button" className="manage" onClick={() => setSettings("quick")}>
                        <Icon name="settings" size={11} /> Manage
                      </button>
                    </div>
                  )}
                  <div className="wa-compose-tools">
                    <div className="wa-seg">
                      <button type="button" className={mode === "reply" ? "on" : ""} onClick={() => setMode("reply")}>
                        <Icon name="reply" size={12} /> Reply
                      </button>
                      <button type="button" className={mode === "note" ? "on" : ""} onClick={() => setMode("note")}>
                        <Icon name="lock" size={12} /> Internal note
                      </button>
                    </div>
                    {mode === "reply" && (
                      <>
                        <button type="button" className="wa-tool" onClick={() => wrap("*")} title="Bold" aria-label="Bold">
                          B
                        </button>
                        <button type="button" className="wa-tool" onClick={() => wrap("_")} title="Italic" aria-label="Italic">
                          I
                        </button>
                        <button type="button" className="wa-tool" onClick={() => wrap("~")} title="Strikethrough" aria-label="Strikethrough">
                          S
                        </button>
                        <EmojiPicker onPick={(emoji) => setDraft((d) => d + emoji)} />
                        <button type="button" className="icon-btn" onClick={() => fileRef.current?.click()} disabled={!canReply} aria-label="Attach a file" title="Attach a file">
                          <Icon name="paperclip" size={15} />
                        </button>
                        <input
                          ref={fileRef}
                          type="file"
                          hidden
                          accept="image/jpeg,image/png,video/mp4,audio/*,application/pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv"
                          onChange={(e) => {
                            pickFile(e.target.files?.[0]);
                            e.target.value = "";
                          }}
                        />
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => setMode("template")}>
                          <Icon name="agreement" size={12} /> Templates
                        </button>
                      </>
                    )}
                  </div>
                  <div className={`wa-compose-row${mode === "note" ? " note" : ""}`}>
                    <textarea
                      ref={inputRef}
                      rows={2}
                      value={draft}
                      onChange={(e) => {
                        setDraft(e.target.value);
                        setQuickIndex(0);
                      }}
                      onKeyDown={onKeyDown}
                      onPaste={onPaste}
                      placeholder={mode === "note" ? "Internal note. Only your team sees this." : "Type a message. Enter to send, Shift + Enter for a new line, / for quick replies."}
                      aria-label={mode === "note" ? "Internal note" : "Message"}
                      disabled={mode === "reply" && !canReply}
                    />
                    <button type="button" className="btn btn-gold" disabled={busy || !draft.trim() || (mode === "reply" && !canReply)} onClick={submit}>
                      <Icon name={mode === "note" ? "lock" : "send"} size={13} /> {mode === "note" ? "Add note" : "Send"}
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
          messages={messages}
          labels={labels}
          meId={meId}
          busy={busy}
          onClose={() => setInfoOpen(false)}
          onToggleLabel={(name) => toggleLabel(active, name)}
          onManageLabels={() => setSettings("labels")}
          onAssign={(to) => assign(active, to)}
          onStatus={(status) => setStatus(active, status)}
          onAddNote={(text) => run(() => addWaNote(active.id, text))}
          onDeleteNote={(id) => run(() => removeWaMessage(id))}
          onJump={jumpTo}
          onOpenImage={setLightbox}
          onCopy={() => void copy(formatPhone(active.contact.phone), "Number copied")}
        />
      )}

      {context && (
        <div className="wa-menu wa-context" role="menu" style={{ left: context.x, top: context.y }}>
          {conversationMenu(context.conversation, () => setContext(null))}
        </div>
      )}
      {attachment && <AttachmentComposer key={`${attachment.name}-${attachment.size}-${attachment.lastModified}`} file={attachment} busy={busy} error={attachError} onCancel={() => setAttachment(null)} onSend={sendAttachment} />}
      {forwardOf && (
        <ForwardModal
          conversations={conversations.filter((c) => c.id !== activeId)}
          busy={busy}
          onClose={() => setForwardOf(null)}
          onForward={(ids) => {
            const id = forwardOf.id;
            setForwardOf(null);
            run(() => forwardWaMessage(id, ids));
          }}
        />
      )}
      {lightbox && <ImageLightbox src={lightbox} onClose={() => setLightbox(null)} />}
      {prompt && <VariablesPrompt text={prompt.text} known={known} missing={prompt.missing} onClose={() => setPrompt(null)} onSend={sendText} />}
      {settings === "labels" && <WaLabelsModal labels={labels} onClose={() => setSettings(null)} />}
      {settings === "quick" && <WaQuickRepliesModal quickReplies={quickReplies} onClose={() => setSettings(null)} />}
      {settings === "auto" && <WaAutoReplyModal account={account} onClose={() => setSettings(null)} />}
    </div>
  );
}
