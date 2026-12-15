"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, useTransition, type ReactNode } from "react";
import Link from "next/link";
import { Icon } from "@/components/icons/Icon";
import { Modal } from "@/components/ui/Modal";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { AiTextarea } from "@/components/ai/AiTextarea";
import { approveContentCampaign, createContentCampaign, deleteContentCampaign, planContentWithAi, rescheduleContentCampaign, updateContentCampaign } from "@/lib/actions/content-studio";
import { CS_CHANNELS, CS_SOURCE_LABEL, CS_STATUS_LABEL, type CsChannel, type CsInput, type CsItem, type CsStatus } from "@/lib/content-studio/types";
import { Drawer, StatCard, Toast, useStudioCreate, weekly, type ToastState } from "@/components/content-studio/StudioBits";

// AI Content Studio → Content Calendar: every campaign across channels on one
// calendar (month / week / day) or as a list. Planner campaigns are created and
// edited here; WhatsApp and Email suite campaigns show here and open in their suite.

type View = "calendar" | "list";
type CalMode = "month" | "week" | "day";
type Tab = "all" | CsChannel;

const MON = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const MS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const SLOT_H = 54;
const PHONE = "(max-width: 760px)";

const chanOf = (id: CsChannel) => CS_CHANNELS.find((c) => c.id === id) ?? CS_CHANNELS[0];
const sameDay = (a: Date, b: Date) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
const dayStart = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const pad = (n: number) => String(n).padStart(2, "0");
const isoDate = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const isoTime = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
const fromInputs = (date: string, time: string) => {
  const [y, m, d] = date.split("-").map(Number);
  const [h, mi] = time.split(":").map(Number);
  const out = new Date(y, (m || 1) - 1, d || 1, h || 0, mi || 0);
  return Number.isNaN(out.getTime()) ? null : out;
};
const tm = (d: Date) => `${d.getHours() % 12 || 12}:${pad(d.getMinutes())} ${d.getHours() < 12 ? "AM" : "PM"}`;
const full = (d: Date) => `${MS[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()} · ${tm(d)}`;
const needsReview = (c: CsItem) => !c.ready && (c.status === "draft" || c.status === "scheduled");

/** A sensible default send time on `day`: 10:00, or the next full hour if that has passed. */
function defaultStart(day: Date, hour = 10): Date {
  const d = new Date(day.getFullYear(), day.getMonth(), day.getDate(), hour, 0);
  if (d.getTime() > Date.now()) return d;
  const next = new Date();
  next.setMinutes(0, 0, 0);
  next.setHours(next.getHours() + 1);
  return next;
}

/** The day asked for in ?day=YYYY-MM-DD (from Ctrl+K), in the browser only. */
function dayParam(): Date | null {
  if (typeof window === "undefined") return null;
  const day = new URLSearchParams(window.location.search).get("day");
  if (!day || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  const [y, m, d] = day.split("-").map(Number);
  return new Date(y, m - 1, d);
}

const noopSubscribe = () => () => {};
/** Dates render in the viewer's own time zone, so the calendar draws only in the browser. */
const useIsClient = () => useSyncExternalStore(noopSubscribe, () => true, () => false);

function ChanIcon({ channel, small }: { channel: CsChannel; small?: boolean }) {
  return (
    <span className={`ccal-chan ccal-chan-${channel}${small ? " sm" : ""}`} aria-hidden>
      <Icon name={chanOf(channel).icon} size={small ? 11 : 13} />
    </span>
  );
}

export interface ContentCalendarProps {
  initialItems: CsItem[];
  canEdit: boolean;
  plannerMissing: boolean;
  isDev: boolean;
  /** Suite pages for "create it there to send it"; null while those suites are closed. */
  suiteLinks: { whatsapp: string; email: string } | null;
  /** Email customers + WhatsApp contacts who can receive content. */
  audience: number;
  /** The platform's AI is switched on (the AI planning bar shows). */
  aiEnabled: boolean;
}

export function ContentCalendar({ initialItems, canEdit, plannerMissing, isDev, suiteLinks, audience, aiEnabled }: ContentCalendarProps) {
  const isClient = useIsClient();
  const [items, setItems] = useState(initialItems);
  const [tab, setTab] = useState<Tab>("all");
  const [q, setQ] = useState("");
  const [view, setView] = useState<View>("calendar");
  const [mode, setMode] = useState<CalMode>("month");
  const [cursor, setCursor] = useState(() => dayParam() ?? dayStart(new Date()));
  const [picked, setPicked] = useState<Date | null>(dayParam);
  const [statuses, setStatuses] = useState<Set<CsStatus>>(new Set());
  const [reviewOnly, setReviewOnly] = useState(false);
  // `hover` = opened by pointing at a chip (closes when the pointer leaves); a click pins it open.
  const [pop, setPop] = useState<{ kind: "item"; key: string; rect: DOMRect; hover?: boolean } | { kind: "filters"; rect: DOMRect } | null>(null);
  const [form, setForm] = useState<{ mode: "create"; start: Date } | { mode: "edit"; item: CsItem } | null>(null);
  const [moving, setMoving] = useState<CsItem | null>(null);
  const [toast, setToast] = useState<ToastState | null>(null);
  const [confirm, confirmUi] = useConfirm();
  const canCreate = canEdit && !plannerMissing;
  // AI planning bar.
  const [aiPrompt, setAiPrompt] = useState("");
  const [aiBusy, startAi] = useTransition();
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiKeys, setAiKeys] = useState<Set<string>>(new Set());
  const aiInput = useRef<HTMLInputElement>(null);

  const say = (msg: string, undo?: () => void) => setToast({ msg, undo });
  const clearToast = useCallback(() => setToast(null), []);

  // Ctrl+K → a calendar item opens its day (?day=YYYY-MM-DD, read into the state above); tidy the address.
  useEffect(() => {
    const url = new URL(window.location.href);
    if (!url.searchParams.has("day")) return;
    url.searchParams.delete("day");
    window.history.replaceState(window.history.state, "", url.toString());
  }, []);

  // The popover closes on outside clicks, Escape, scrolling and resizing.
  useEffect(() => {
    if (!pop) return;
    const close = () => setPop(null);
    const onDown = (e: MouseEvent) => {
      if ((e.target as Element | null)?.closest?.(".ccal-pop")) return;
      close();
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    window.addEventListener("resize", close);
    window.addEventListener("scroll", close, true);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", close);
      window.removeEventListener("scroll", close, true);
    };
  }, [pop]);

  const parsed = useMemo<RowLike[]>(() => items.map((c) => ({ ...c, at: new Date(c.start), ai: aiKeys.has(c.key) })), [items, aiKeys]);

  // Stats: what's coming, what needs a look, what went out this month, who can receive it.
  const stats = useMemo(() => {
    const now = new Date();
    const live = parsed.filter((c) => c.status === "scheduled" && c.at >= now);
    const review = parsed.filter(needsReview);
    const sentMonth = parsed.filter((c) => c.status === "sent" && c.at.getMonth() === now.getMonth() && c.at.getFullYear() === now.getFullYear());
    const month = parsed.filter((c) => c.at.getMonth() === now.getMonth() && c.at.getFullYear() === now.getFullYear());
    return {
      scheduled: live.length,
      review,
      sentMonth: sentMonth.length,
      month: month.length,
      sparkScheduled: weekly(parsed.filter((c) => c.status !== "draft").map((c) => c.at)),
      sparkSent: weekly(parsed.filter((c) => c.status === "sent").map((c) => c.at)),
      sparkReview: weekly(review.map((c) => c.at)),
    };
  }, [parsed]);

  const runAi = (prompt: string) => {
    if (!canCreate || aiBusy) return;
    setAiError(null);
    const today = new Date();
    startAi(async () => {
      const res = await planContentWithAi({ prompt: prompt || "Plan next week", today: isoDate(today), tzOffset: today.getTimezoneOffset() });
      if ("error" in res) return setAiError(res.error);
      setItems((list) => [...list, ...res.items]);
      setAiKeys((s) => new Set([...s, ...res.items.map((i) => i.key)]));
      if (res.items[0]) {
        setCursor(dayStart(new Date(res.items[0].start)));
        setMode("month");
        setView("calendar");
      }
      say(`AI added ${res.items.length} draft${res.items.length === 1 ? "" : "s"} to review`, () => {
        const keys = new Set(res.items.map((i) => i.key));
        setItems((list) => list.filter((x) => !keys.has(x.key)));
        void Promise.all(res.items.map((i) => deleteContentCampaign(i.id)));
      });
    });
  };

  const approve = async (c: CsItem) => {
    setPop(null);
    const res = await approveContentCampaign(c.id);
    if ("error" in res) return say(res.error);
    upsert(res.item);
    say(`Approved · it goes out ${full(new Date(res.item.start))}`);
  };

  /** Drag & drop: same time of day, new date. Undo puts it back. */
  const dropOn = async (key: string, day: Date) => {
    const c = parsed.find((x) => x.key === key);
    if (!c || c.source !== "planner" || c.status === "sent") return;
    const next = new Date(day.getFullYear(), day.getMonth(), day.getDate(), c.at.getHours(), c.at.getMinutes());
    if (sameDay(next, c.at)) return;
    const nowMs = new Date().getTime();
    if (next.getTime() < nowMs) return say("Pick a day that hasn't passed yet.");
    const before: CsItem = { ...c };
    upsert({ ...before, start: next.toISOString() });
    const res = await rescheduleContentCampaign(c.id, next.toISOString());
    if ("error" in res) {
      upsert(before);
      return say(res.error);
    }
    upsert(res.item);
    const canUndo = c.at.getTime() > nowMs;
    say(
      `Moved “${c.name}” to ${full(next)}`,
      canUndo
        ? () => {
            upsert(before);
            void rescheduleContentCampaign(c.id, before.start).then((r) => ("item" in r ? upsert(r.item) : say(r.error)));
          }
        : undefined,
    );
  };

  // (The React Compiler memoizes this; a manual useMemo here can't be preserved.)
  const needle = q.trim().toLowerCase();
  const visible = parsed
    .filter((c) => (tab === "all" || c.channel === tab) && (!needle || c.name.toLowerCase().includes(needle)) && (!statuses.size || statuses.has(c.status)) && (!reviewOnly || needsReview(c)))
    .sort((a, b) => a.at.getTime() - b.at.getTime());

  const counts = useMemo(() => {
    const m: Record<string, number> = { all: parsed.length };
    for (const c of parsed) m[c.channel] = (m[c.channel] ?? 0) + 1;
    return m;
  }, [parsed]);

  const upsert = (item: CsItem) => setItems((list) => [...list.filter((x) => x.key !== item.key), item]);
  const openItem = (key: string, el: HTMLElement) => {
    clearHoverTimers();
    setPop({ kind: "item", key, rect: el.getBoundingClientRect() });
  };

  // Hovering a chip shows its details after a short pause; moving onto the card keeps it open,
  // leaving both closes it. Only for a mouse: touch screens keep tap-to-open.
  const hoverTimers = useRef<{ open?: ReturnType<typeof setTimeout>; close?: ReturnType<typeof setTimeout> }>({});
  const clearHoverTimers = () => {
    clearTimeout(hoverTimers.current.open);
    clearTimeout(hoverTimers.current.close);
  };
  const hoverChip = (key: string, el: HTMLElement) => {
    if (window.matchMedia(PHONE).matches) return;
    clearTimeout(hoverTimers.current.close);
    if (pop?.kind === "item" && pop.key === key) return;
    clearTimeout(hoverTimers.current.open);
    hoverTimers.current.open = setTimeout(() => {
      setPop((p) => (p && !(p.kind === "item" && p.hover) ? p : { kind: "item", key, rect: el.getBoundingClientRect(), hover: true }));
    }, 220);
  };
  const leaveHover = () => {
    clearTimeout(hoverTimers.current.open);
    clearTimeout(hoverTimers.current.close);
    hoverTimers.current.close = setTimeout(() => setPop((p) => (p?.kind === "item" && p.hover ? null : p)), 180);
  };
  const keepHover = () => clearTimeout(hoverTimers.current.close);
  useEffect(() => () => clearHoverTimers(), []);
  const openCreate = (start?: Date) => {
    setPop(null);
    setForm({ mode: "create", start: start ?? defaultStart(new Date()) });
  };
  // The shell's Create menu: "Plan content" opens the form, "Plan with AI" jumps to the AI bar.
  useStudioCreate("campaign", () => openCreate());
  useStudioCreate("ai", () => {
    aiInput.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    aiInput.current?.focus();
  });
  const focusDay = (d: Date) => {
    setCursor(dayStart(d));
    setPicked(dayStart(d));
  };

  const filterCount = statuses.size + (reviewOnly ? 1 : 0);
  const popItem = pop?.kind === "item" ? parsed.find((c) => c.key === pop.key) ?? null : null;

  return (
    <div
      className="ccal"
      // Decided per event, not by media query: touch-screen laptops report a "coarse" pointer even
      // when a mouse is in use. A mouse (or pen) hovers; a finger keeps tap-to-open.
      onPointerOver={(e) => {
        if (e.pointerType === "touch") return;
        const chip = (e.target as Element).closest<HTMLElement>(".ccal-ev[data-key]");
        if (chip?.dataset.key) hoverChip(chip.dataset.key, chip);
      }}
      onPointerOut={(e) => {
        if (e.pointerType === "touch") return;
        const chip = (e.target as Element).closest(".ccal-ev[data-key]");
        if (chip && !chip.contains(e.relatedTarget as Node | null)) leaveHover();
      }}
    >
      {plannerMissing && (
        <div className="ccal-notice" role="status">
          <Icon name="info" size={16} />
          <span>
            {isDev ? (
              <>
                The Content Calendar&apos;s database update hasn&apos;t been run yet. Run <b>supabase/CONTENT_CAMPAIGNS_RUN_ONCE.sql</b> (migration 0101) in the Supabase SQL editor, then reload this page.
              </>
            ) : (
              "We are finishing the setup of the Content Calendar. You can look around; creating content opens shortly."
            )}
          </span>
        </div>
      )}

      {isClient && (
        <section className="st-bento" aria-label="Overview">
          <StatCard label="Scheduled" icon="clock" value={stats.scheduled} spark={stats.sparkScheduled} color="#3b82f6" feature />
          <StatCard label="Needs review" icon="eye" value={stats.review.length} delta={stats.review.length ? "to approve" : undefined} down spark={stats.sparkReview} color="#d97706" />
          <StatCard label="Sent this month" icon="send" value={stats.sentMonth} delta={stats.month ? `of ${stats.month}` : undefined} spark={stats.sparkSent} color="#16a34a" />
          <StatCard label="Audience" icon="users" value={audience.toLocaleString("en-IN")} color="#8b5cf6" />
        </section>
      )}

      {canCreate && aiEnabled && (
        <>
          <form
            className={`st-ai${aiBusy ? " busy" : ""}`}
            onSubmit={(e) => {
              e.preventDefault();
              runAi(aiPrompt);
            }}
          >
            <span className="st-orb" aria-hidden>
              <Icon name="ai" size={15} />
            </span>
            <input
              ref={aiInput}
              value={aiPrompt}
              onChange={(e) => setAiPrompt(e.target.value)}
              maxLength={400}
              disabled={aiBusy}
              placeholder="Ask AI to plan content… e.g. “Plan a Christmas week on WhatsApp and Instagram”"
              aria-label="Ask AI to plan content"
            />
            <div className="st-ai-chips">
              {["Plan next week", "Fill empty days"].map((p) => (
                <button
                  key={p}
                  type="button"
                  className="st-chip"
                  disabled={aiBusy}
                  onClick={() => {
                    setAiPrompt(p);
                    runAi(p);
                  }}
                >
                  {p}
                </button>
              ))}
              <button type="submit" className="btn btn-sm st-btn-ink" disabled={aiBusy}>
                <Icon name="ai" size={14} />
                {aiBusy ? "Planning…" : "Generate"}
              </button>
            </div>
          </form>
          {aiError && (
            <p className="st-ai-err" role="alert">
              {aiError}
            </p>
          )}
        </>
      )}

      <div className="ccal-tabs" role="tablist" aria-label="Channels">
        <TabButton on={tab === "all"} onClick={() => setTab("all")} icon={<span className="ccal-chan ccal-chan-all" aria-hidden>#</span>} label="All Content" count={counts.all ?? 0} />
        {CS_CHANNELS.map((c) => (
          <TabButton
            key={c.id}
            on={tab === c.id}
            soon={c.soon}
            onClick={() => (c.soon ? say(`${c.label} are coming soon`) : setTab(c.id))}
            icon={<ChanIcon channel={c.id} />}
            label={c.label}
            count={counts[c.id] ?? 0}
          />
        ))}
      </div>

      <div className="ccal-bar">
        <label className="ccal-search">
          <Icon name="search" size={16} />
          <input type="text" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search content" aria-label="Search content" />
        </label>
        <button
          type="button"
          className="btn btn-secondary ccal-filter-btn"
          aria-expanded={pop?.kind === "filters"}
          onClick={(e) => setPop(pop?.kind === "filters" ? null : { kind: "filters", rect: e.currentTarget.getBoundingClientRect() })}
        >
          <Icon name="filter" size={15} />
          Filters
          {filterCount > 0 && <span className="ccal-fdot">{filterCount}</span>}
        </button>
        <span className="ccal-sp" />
        <div className="ccal-seg" role="group" aria-label="View">
          <button type="button" className={view === "list" ? "on" : ""} onClick={() => setView("list")}>
            <Icon name="list" size={15} />
            List
          </button>
          <button type="button" className={view === "calendar" ? "on" : ""} onClick={() => setView("calendar")}>
            <Icon name="calendar" size={15} />
            Calendar
          </button>
        </div>
      </div>

      {!isClient ? (
        <div className="ccal-card ccal-loading" aria-busy="true" />
      ) : view === "list" ? (
        <ListView rows={visible} canEdit={canEdit} onOpen={openItem} onMove={setMoving} onView={(c) => (c.href ? null : setForm({ mode: "edit", item: c }))} />
      ) : (
        <div className="st-grid2">
        <div className="ccal-card">
          <CalHeader
            mode={mode}
            cursor={cursor}
            onMode={(m) => {
              setPop(null);
              setMode(m);
            }}
            onStep={(dir) => {
              setPop(null);
              setCursor((c) => (mode === "month" ? new Date(c.getFullYear(), c.getMonth() + dir, 1) : new Date(c.getFullYear(), c.getMonth(), c.getDate() + dir * (mode === "week" ? 7 : 1))));
            }}
            onToday={() => {
              setPop(null);
              setCursor(dayStart(new Date()));
              setPicked(null);
            }}
          />
          {mode === "month" ? (
            <MonthView
              cursor={cursor}
              rows={visible}
              picked={picked}
              canAdd={canCreate}
              onAdd={(d) => openCreate(defaultStart(d))}
              onOpen={openItem}
              onPick={setPicked}
              onMore={(d) => {
                setCursor(dayStart(d));
                setMode("day");
              }}
              onDropItem={canEdit ? dropOn : undefined}
            />
          ) : (
            <TimeView cursor={cursor} days={mode === "week" ? 7 : 1} rows={visible} canAdd={canCreate} onAdd={(d, h) => openCreate(defaultStart(d, h))} onOpen={openItem} />
          )}
          <div className="ccal-legend">
            <span>
              <i className="ccal-sd draft" />
              Draft
            </span>
            <span>
              <i className="ccal-sd scheduled" />
              Scheduled
            </span>
            <span>
              <i className="ccal-sd sent" />
              Sent
            </span>
            <span>
              <i className="ccal-sd failed" />
              Failed / needs review
            </span>
          </div>
        </div>
        <Rail
          rows={visible}
          picked={picked}
          monthTotal={stats.month}
          sentMonth={stats.sentMonth}
          review={stats.review}
          canEdit={canEdit}
          canAdd={canCreate}
          onClearPick={() => setPicked(null)}
          onAdd={(d) => openCreate(defaultStart(d))}
          onOpen={openItem}
          onApprove={approve}
        />
        </div>
      )}

      {pop?.kind === "item" && popItem && (
        <Popover rect={pop.rect} label={popItem.name} arrow onEnter={keepHover} onLeave={pop.hover ? leaveHover : undefined}>
          <DetailCard
            c={popItem}
            canEdit={canEdit}
            onClose={() => setPop(null)}
            onMove={() => {
              setPop(null);
              setMoving(popItem);
            }}
            onView={() => {
              setPop(null);
              setForm({ mode: "edit", item: popItem });
            }}
            onApprove={() => approve(popItem)}
          />
        </Popover>
      )}
      {pop?.kind === "filters" && (
        <Popover rect={pop.rect} label="Filters" below narrow>
          <div className="ccal-fgrp">
            <small>Status</small>
            {(Object.keys(CS_STATUS_LABEL) as CsStatus[]).map((s) => (
              <label key={s} className="ccal-chk">
                <input
                  type="checkbox"
                  checked={statuses.has(s)}
                  onChange={(e) =>
                    setStatuses((prev) => {
                      const next = new Set(prev);
                      if (e.target.checked) next.add(s);
                      else next.delete(s);
                      return next;
                    })
                  }
                />
                <i className={`ccal-sd ${s}`} />
                {CS_STATUS_LABEL[s]}
              </label>
            ))}
          </div>
          <div className="ccal-fgrp">
            <small>Ready to send</small>
            <label className="ccal-chk">
              <input type="checkbox" checked={reviewOnly} onChange={(e) => setReviewOnly(e.target.checked)} />
              Needs review only
            </label>
          </div>
          <div className="ccal-pop-ft">
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => {
                setStatuses(new Set());
                setReviewOnly(false);
                setPop(null);
              }}
            >
              Clear
            </button>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => setPop(null)}>
              Done
            </button>
          </div>
        </Popover>
      )}

      {form && (
        <CampaignForm
          key={form.mode === "edit" ? form.item.key : "create"}
          init={form}
          canEdit={canEdit}
          suiteLinks={suiteLinks}
          onClose={() => setForm(null)}
          onSaved={(item, msg) => {
            upsert(item);
            focusDay(new Date(item.start));
            setForm(null);
            say(msg);
          }}
          onDelete={async (item) => {
            const ok = await confirm({ title: "Delete this content?", message: `“${item.name}” will be removed from your calendar. This can't be undone.`, confirmLabel: "Delete", tone: "danger" });
            if (!ok) return;
            const res = await deleteContentCampaign(item.id);
            if ("error" in res) return say(res.error);
            setItems((list) => list.filter((x) => x.key !== item.key));
            setForm(null);
            say("Content deleted");
          }}
        />
      )}
      {moving && (
        <RescheduleForm
          item={moving}
          onClose={() => setMoving(null)}
          onSaved={(item) => {
            upsert(item);
            focusDay(new Date(item.start));
            setMoving(null);
            say(`Moved to ${full(new Date(item.start))}`);
          }}
        />
      )}
      {confirmUi}
      <Toast toast={toast} onDone={clearToast} />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Pieces
// ---------------------------------------------------------------------------

function DetailCard({ c, canEdit, onClose, onMove, onView, onApprove }: { c: RowLike; canEdit: boolean; onClose: () => void; onMove: () => void; onView: () => void; onApprove: () => void }) {
  const review = needsReview(c);
  const planner = c.source === "planner";
  return (
    <>
      <div className="ccal-pop-h">
        <ChanIcon channel={c.channel} />
        <b className="ccal-pop-t">{c.name}</b>
        <button type="button" className="ccal-x" onClick={onClose} aria-label="Close">
          <Icon name="close" size={15} />
        </button>
      </div>
      <div className="ccal-kv">
        <div>
          <small>Type</small>
          <span>
            <ChanIcon channel={c.channel} small />
            {chanOf(c.channel).label}
          </span>
        </div>
        <div>
          <small>Status</small>
          <span>
            <i className={`ccal-sd ${c.status}`} />
            {CS_STATUS_LABEL[c.status]}
          </span>
        </div>
        <div>
          <small>Ready to send</small>
          <span className={`ccal-badge ${c.status === "sent" ? "sent" : review ? "review" : "ready"}`}>
            <Icon name={review ? "eye" : "check"} size={12} />
            {c.status === "sent" ? "Sent" : review ? "Needs review" : "Ready"}
          </span>
        </div>
        <div>
          <small>{c.status === "sent" ? "Sent on" : "Start date"}</small>
          <span>{full(c.at)}</span>
        </div>
        {!planner && (
          <div className="ccal-kv-wide">
            <small>From</small>
            <span>{CS_SOURCE_LABEL[c.source]}</span>
          </div>
        )}
      </div>
      <div className="ccal-pop-ft">
        {planner && canEdit && review && (
          <button type="button" className="btn btn-secondary btn-sm" onClick={onApprove}>
            <Icon name="check" size={13} />
            Approve
          </button>
        )}
        {planner && canEdit && c.status !== "sent" && (
          <button type="button" className="btn btn-secondary btn-sm" onClick={onMove}>
            Reschedule
          </button>
        )}
        {planner ? (
          <button type="button" className="btn btn-primary btn-sm" onClick={onView}>
            View
          </button>
        ) : (
          c.href && (
            <Link href={c.href} className="btn btn-primary btn-sm">
              Open in {c.source === "whatsapp" ? "WhatsApp" : "Email"}
              <Icon name="arrowRight" size={13} />
            </Link>
          )
        )}
      </div>
    </>
  );
}

function TabButton({ on, soon, onClick, icon, label, count }: { on: boolean; soon?: boolean; onClick: () => void; icon: ReactNode; label: string; count: number }) {
  return (
    <button type="button" role="tab" aria-selected={on} className={`ccal-tab${on ? " on" : ""}${soon ? " soon" : ""}`} onClick={onClick}>
      {icon}
      {label}
      {soon ? <span className="ccal-tag">Soon</span> : <span className="ccal-cnt">{count}</span>}
    </button>
  );
}

function CalHeader({ mode, cursor, onMode, onStep, onToday }: { mode: CalMode; cursor: Date; onMode: (m: CalMode) => void; onStep: (dir: number) => void; onToday: () => void }) {
  let title: ReactNode;
  if (mode === "month") {
    title = (
      <>
        {MON[cursor.getMonth()]} <span>{cursor.getFullYear()}</span>
      </>
    );
  } else if (mode === "week") {
    const s = new Date(cursor.getFullYear(), cursor.getMonth(), cursor.getDate() - cursor.getDay());
    const e = new Date(s.getFullYear(), s.getMonth(), s.getDate() + 6);
    title = (
      <>
        {MS[s.getMonth()]} {s.getDate()} – {e.getMonth() !== s.getMonth() ? `${MS[e.getMonth()]} ` : ""}
        {e.getDate()} <span>{e.getFullYear()}</span>
      </>
    );
  } else {
    title = (
      <>
        {DOW[cursor.getDay()]}, {MS[cursor.getMonth()]} {cursor.getDate()} <span>{cursor.getFullYear()}</span>
      </>
    );
  }
  return (
    <div className="ccal-calhead">
      <h2>{title}</h2>
      <div className="ccal-seg" role="group" aria-label="Calendar range">
        {(["day", "week", "month"] as CalMode[]).map((m) => (
          <button key={m} type="button" className={mode === m ? "on" : ""} onClick={() => onMode(m)}>
            {m.charAt(0).toUpperCase() + m.slice(1)}
          </button>
        ))}
      </div>
      <span className="ccal-sp" />
      <div className="ccal-nav">
        <button type="button" className="ccal-ib" onClick={() => onStep(-1)} aria-label="Previous">
          <Icon name="chevronLeft" size={16} />
        </button>
        <button type="button" className="btn btn-secondary btn-sm" onClick={onToday}>
          Today
        </button>
        <button type="button" className="ccal-ib" onClick={() => onStep(1)} aria-label="Next">
          <Icon name="chevronRight" size={16} />
        </button>
      </div>
    </div>
  );
}

type RowLike = CsItem & { at: Date; ai?: boolean };

/** Planner content that hasn't gone out can be dragged to another day. */
const movable = (c: CsItem) => c.source === "planner" && c.status !== "sent";
const DRAG_TYPE = "application/x-brandgills-content";

function Chip({ c, onOpen, draggable }: { c: RowLike; onOpen: (key: string, el: HTMLElement) => void; draggable?: boolean }) {
  const review = needsReview(c);
  return (
    <button
      type="button"
      className={`ccal-ev ccal-ev-${c.channel}${review ? " review" : ""}${c.ai ? " ai" : ""}`}
      data-key={c.key}
      aria-label={`${c.name}, ${tm(c.at)}`}
      draggable={draggable && movable(c)}
      onDragStart={(e) => {
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData(DRAG_TYPE, c.key);
        e.dataTransfer.setData("text/plain", c.name);
        e.currentTarget.classList.add("dragging");
      }}
      onDragEnd={(e) => e.currentTarget.classList.remove("dragging")}
      onClick={(e) => {
        // Phones open the day's agenda instead (the day cell handles the tap).
        if (window.matchMedia(PHONE).matches && e.currentTarget.closest(".ccal-day")) return;
        e.stopPropagation();
        onOpen(c.key, e.currentTarget);
      }}
    >
      <ChanIcon channel={c.channel} small />
      {c.ai && <span className="st-aib">AI</span>}
      <span className="ccal-ev-t">{c.name}</span>
      <span className="ccal-ev-tm">{tm(c.at)}</span>
      <i className={`ccal-sd ${review ? "failed" : c.status}`} />
    </button>
  );
}

function AddButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      className="ccal-add"
      aria-label={label}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
    >
      <Icon name="plus" size={12} />
      Add
    </button>
  );
}

function MonthView({
  cursor,
  rows,
  picked,
  canAdd,
  onAdd,
  onOpen,
  onPick,
  onMore,
  onDropItem,
}: {
  cursor: Date;
  rows: RowLike[];
  picked: Date | null;
  canAdd: boolean;
  onAdd: (d: Date) => void;
  onOpen: (key: string, el: HTMLElement) => void;
  onPick: (d: Date) => void;
  onMore: (d: Date) => void;
  /** Set when the viewer may move content: a chip dropped on a day lands there. */
  onDropItem?: (key: string, day: Date) => void;
}) {
  const first = new Date(cursor.getFullYear(), cursor.getMonth(), 1);
  const start = new Date(first.getFullYear(), first.getMonth(), 1 - first.getDay());
  const today = dayStart(new Date());
  const days = Array.from({ length: 42 }, (_, i) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + i));
  return (
    <div className="ccal-month">
      <div className="ccal-dow">
        {DOW.map((d) => (
          <div key={d}>{d}</div>
        ))}
      </div>
      <div className="ccal-grid">
        {days.map((d, i) => {
          const out = d.getMonth() !== cursor.getMonth();
          const isToday = sameDay(d, today);
          const past = d < today;
          const evs = rows.filter((c) => sameDay(c.at, d));
          return (
            <div
              key={i}
              className={`ccal-day${out ? " out" : ""}${isToday ? " today" : ""}${past ? " past" : ""}${i >= 35 ? " lastrow" : ""}${picked && sameDay(picked, d) ? " sel" : ""}`}
              onClick={() => window.matchMedia(PHONE).matches && onPick(d)}
              onDragOver={(e) => {
                if (!onDropItem || past || !e.dataTransfer.types.includes(DRAG_TYPE)) return;
                e.preventDefault();
                e.dataTransfer.dropEffect = "move";
                e.currentTarget.classList.add("drop");
              }}
              onDragLeave={(e) => e.currentTarget.classList.remove("drop")}
              onDrop={(e) => {
                e.currentTarget.classList.remove("drop");
                const key = e.dataTransfer.getData(DRAG_TYPE);
                if (!onDropItem || past || !key) return;
                e.preventDefault();
                onDropItem(key, d);
              }}
            >
              <span className="ccal-dn">
                {d.getDate()}
                {d.getDate() === 1 && <span className="ccal-mo">{MS[d.getMonth()]}</span>}
              </span>
              {canAdd && !past && <AddButton label={`Add content on ${MS[d.getMonth()]} ${d.getDate()}`} onClick={() => onAdd(d)} />}
              <div className="ccal-evs">
                {evs.slice(0, 3).map((c) => (
                  <Chip key={c.key} c={c} onOpen={onOpen} draggable={!!onDropItem} />
                ))}
                {evs.length > 3 && (
                  <button
                    type="button"
                    className="ccal-more"
                    onClick={(e) => {
                      e.stopPropagation();
                      onMore(d);
                    }}
                  >
                    +{evs.length - 3} more
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function TimeView({ cursor, days, rows, canAdd, onAdd, onOpen }: { cursor: Date; days: number; rows: RowLike[]; canAdd: boolean; onAdd: (d: Date, h: number) => void; onOpen: (key: string, el: HTMLElement) => void }) {
  const wrap = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (wrap.current) wrap.current.scrollTop = SLOT_H * 8;
  }, [days]);
  const s = new Date(cursor.getFullYear(), cursor.getMonth(), cursor.getDate() - (days === 7 ? cursor.getDay() : 0));
  const ds = Array.from({ length: days }, (_, i) => new Date(s.getFullYear(), s.getMonth(), s.getDate() + i));
  const now = new Date();
  return (
    <div className="ccal-tgrid-wrap" ref={wrap}>
      <div className={`ccal-tgrid${days === 1 ? " one" : ""}`} style={{ gridTemplateColumns: `56px repeat(${days}, minmax(0, 1fr))` }}>
        <div className="ccal-th corner" />
        {ds.map((d) => (
          <div key={d.toISOString()} className={`ccal-th${sameDay(d, now) ? " today" : ""}`}>
            <small>{DOW[d.getDay()]}</small>
            <b>{d.getDate()}</b>
          </div>
        ))}
        {Array.from({ length: 24 }, (_, h) => (
          <HourRow key={h} h={h} ds={ds} rows={rows} now={now} canAdd={canAdd} onAdd={onAdd} onOpen={onOpen} />
        ))}
      </div>
    </div>
  );
}

function HourRow({ h, ds, rows, now, canAdd, onAdd, onOpen }: { h: number; ds: Date[]; rows: RowLike[]; now: Date; canAdd: boolean; onAdd: (d: Date, h: number) => void; onOpen: (key: string, el: HTMLElement) => void }) {
  return (
    <>
      <div className="ccal-hr">{h === 0 ? "" : `${h % 12 || 12} ${h < 12 ? "AM" : "PM"}`}</div>
      {ds.map((d) => {
        const evs = rows.filter((c) => sameDay(c.at, d) && c.at.getHours() === h);
        const slotEnd = new Date(d.getFullYear(), d.getMonth(), d.getDate(), h + 1).getTime();
        return (
          <div key={d.toISOString()} className="ccal-slot">
            {sameDay(d, now) && now.getHours() === h && <span className="ccal-now" style={{ top: `${Math.round((now.getMinutes() / 60) * 100)}%` }} />}
            {canAdd && slotEnd > now.getTime() && <AddButton label={`Add content on ${MS[d.getMonth()]} ${d.getDate()} at ${h % 12 || 12} ${h < 12 ? "AM" : "PM"}`} onClick={() => onAdd(d, h)} />}
            {evs.map((c) => (
              <Chip key={c.key} c={c} onOpen={onOpen} />
            ))}
          </div>
        );
      })}
    </>
  );
}

/** Beside the calendar (below it on small screens): what's next or the picked day, the month's progress, and drafts to approve. */
function Rail({
  rows,
  picked,
  monthTotal,
  sentMonth,
  review,
  canEdit,
  canAdd,
  onClearPick,
  onAdd,
  onOpen,
  onApprove,
}: {
  rows: RowLike[];
  picked: Date | null;
  monthTotal: number;
  sentMonth: number;
  review: RowLike[];
  canEdit: boolean;
  canAdd: boolean;
  onClearPick: () => void;
  onAdd: (d: Date) => void;
  onOpen: (key: string, el: HTMLElement) => void;
  onApprove: (c: CsItem) => void;
}) {
  const now = new Date();
  const list = picked ? rows.filter((c) => sameDay(c.at, picked)) : rows.filter((c) => c.at >= now).slice(0, 5);
  const pct = monthTotal ? Math.round((sentMonth / monthTotal) * 100) : 0;
  const C = 2 * Math.PI * 24;
  return (
    <aside className="st-rail" aria-label="Plan summary">
      <div className="st-card">
        <h3>
          {picked ? `${DOW[picked.getDay()]}, ${MS[picked.getMonth()]} ${picked.getDate()}` : "Up next"}
          {picked ? (
            <span className="ccal-sp" />
          ) : (
            <small>
              {list.length} planned
            </small>
          )}
          {picked && canAdd && picked >= dayStart(now) && (
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => onAdd(picked)}>
              <Icon name="plus" size={13} />
              Add
            </button>
          )}
          {picked && (
            <button type="button" className="btn btn-sm st-link" onClick={onClearPick}>
              Upcoming
            </button>
          )}
        </h3>
        {list.length ? (
          list.map((c) => {
            const rv = needsReview(c);
            return (
              <button key={c.key} type="button" className="st-up" onClick={(e) => onOpen(c.key, e.currentTarget)}>
                <span className="st-when">
                  <b>{c.at.getDate()}</b>
                  <small>{MS[c.at.getMonth()]}</small>
                </span>
                <span className="st-up-t">
                  <b>{c.name}</b>
                  <small>
                    {chanOf(c.channel).label} · {tm(c.at)}
                  </small>
                </span>
                <span className={`ccal-badge ${rv ? "review" : c.status}`}>{rv ? "Review" : CS_STATUS_LABEL[c.status]}</span>
              </button>
            );
          })
        ) : (
          <p className="st-empty-sm">{picked ? "Nothing planned for this day." : "Nothing coming up. Plan something, or ask AI to."}</p>
        )}
      </div>

      <div className="st-card">
        <h3>
          This month
          <small>
            {sentMonth} of {monthTotal} sent
          </small>
        </h3>
        <div className="st-ring">
          <svg viewBox="0 0 58 58" aria-hidden>
            <circle cx="29" cy="29" r="24" fill="none" stroke="var(--st-line2)" strokeWidth="7" />
            <circle cx="29" cy="29" r="24" fill="none" stroke="var(--color-gold)" strokeWidth="7" strokeLinecap="round" strokeDasharray={C} strokeDashoffset={C * (1 - pct / 100)} transform="rotate(-90 29 29)" />
            <text x="29" y="33" textAnchor="middle" fontSize="12" fontWeight="700" fill="currentColor">
              {pct}%
            </text>
          </svg>
          <div>
            <b>
              {review.length} waiting for review
            </b>
            <small>Approve drafts so they go out on time.</small>
          </div>
        </div>
      </div>

      {review.length > 0 && (
        <div className="st-card">
          <h3>
            Needs review
            <small>{review.length}</small>
          </h3>
          {review.slice(0, 4).map((c) => (
            <div key={c.key} className="st-review">
              <span className={`ccal-chan ccal-chan-${c.channel} sm`} aria-hidden>
                <Icon name={chanOf(c.channel).icon} size={11} />
              </span>
              <span title={c.name}>{c.name}</span>
              {canEdit && c.source === "planner" ? (
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => onApprove(c)}>
                  Approve
                </button>
              ) : (
                <small className="ccal-muted">{MS[c.at.getMonth()]} {c.at.getDate()}</small>
              )}
            </div>
          ))}
        </div>
      )}
    </aside>
  );
}

function MobileRow({ c, onOpen }: { c: RowLike; onOpen: (key: string, el: HTMLElement) => void }) {
  const review = needsReview(c);
  return (
    <button type="button" className="ccal-mrow" onClick={(e) => onOpen(c.key, e.currentTarget)}>
      <ChanIcon channel={c.channel} />
      <span className="ccal-mrow-t">
        <b>{c.name}</b>
        <small>{full(c.at)}</small>
      </span>
      <span className={`ccal-badge ${review ? "review" : c.status}`}>{review ? "Needs review" : CS_STATUS_LABEL[c.status]}</span>
    </button>
  );
}

function ListView({ rows, canEdit, onOpen, onMove, onView }: { rows: RowLike[]; canEdit: boolean; onOpen: (key: string, el: HTMLElement) => void; onMove: (c: CsItem) => void; onView: (c: CsItem) => void }) {
  if (!rows.length)
    return (
      <div className="ccal-card">
        <div className="ccal-empty">
          <b>No content found</b>
          Try another channel, search or filter, or create new content.
        </div>
      </div>
    );
  return (
    <div className="ccal-card">
      <div className="ccal-tbl-wrap">
        <table className="ccal-tbl">
          <thead>
            <tr>
              <th>Content</th>
              <th>Channel</th>
              <th>Status</th>
              <th>Ready to send</th>
              <th>Start date</th>
              <th>
                <span className="visually-hidden">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((c) => {
              const review = needsReview(c);
              return (
                <tr key={c.key}>
                  <td>
                    <div className="ccal-cname">
                      <ChanIcon channel={c.channel} />
                      <span>
                        {c.name}
                        {c.source !== "planner" && <small>{CS_SOURCE_LABEL[c.source]}</small>}
                      </span>
                    </div>
                  </td>
                  <td>{chanOf(c.channel).label}</td>
                  <td>
                    <span className={`ccal-badge ${c.status}`}>
                      <i className={`ccal-sd ${c.status}`} />
                      {CS_STATUS_LABEL[c.status]}
                    </span>
                  </td>
                  <td>
                    {c.status === "sent" ? (
                      <span className="ccal-muted">—</span>
                    ) : (
                      <span className={`ccal-badge ${review ? "review" : "ready"}`}>
                        <Icon name={review ? "eye" : "check"} size={12} />
                        {review ? "Needs review" : "Ready"}
                      </span>
                    )}
                  </td>
                  <td className="ccal-nowrap">{full(c.at)}</td>
                  <td>
                    <div className="ccal-acts">
                      {c.source === "planner" && canEdit && c.status !== "sent" && (
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => onMove(c)}>
                          Reschedule
                        </button>
                      )}
                      {c.href ? (
                        <Link href={c.href} className="btn btn-primary btn-sm">
                          Open
                        </Link>
                      ) : (
                        <button type="button" className="btn btn-primary btn-sm" onClick={() => onView(c)}>
                          View
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="ccal-mlist">
        {rows.map((c) => (
          <MobileRow key={c.key} c={c} onOpen={onOpen} />
        ))}
      </div>
    </div>
  );
}

function Popover({
  rect: anchor,
  label,
  below,
  narrow,
  arrow,
  onEnter,
  onLeave,
  children,
}: {
  rect: DOMRect;
  label: string;
  below?: boolean;
  narrow?: boolean;
  /** Draw a small pointer towards what opened it. */
  arrow?: boolean;
  onEnter?: () => void;
  onLeave?: () => void;
  children: ReactNode;
}) {
  const refEl = useRef<HTMLDivElement>(null);
  // Placed next to what was clicked, kept inside the window. Phones show it as a bottom sheet (CSS).
  useLayoutEffect(() => {
    const el = refEl.current;
    if (!el || window.matchMedia(PHONE).matches) return;
    // The portal scales the whole page with CSS `zoom` on <html> on some screen sizes: the anchor's
    // rect comes back zoomed, while left / top are set in unzoomed pixels. Work in unzoomed pixels.
    const z = parseFloat(getComputedStyle(document.documentElement).zoom) || 1;
    const rect = { left: anchor.left / z, right: anchor.right / z, top: anchor.top / z, bottom: anchor.bottom / z, width: anchor.width / z, height: anchor.height / z };
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    const vw = window.innerWidth / z;
    const vh = window.innerHeight / z;
    let left: number;
    let top: number;
    // Which side of the anchor the card sits on; the arrow goes on the opposite edge.
    let side: "right" | "left" | "below";
    if (below) {
      left = Math.min(rect.left, vw - w - 12);
      top = rect.bottom + 8;
      side = "below";
    } else {
      left = rect.right + 12;
      top = rect.top + rect.height / 2 - 34;
      side = "right";
      if (left + w > vw - 12) {
        left = rect.left - w - 12;
        side = "left";
      }
      if (left < 12) {
        left = Math.max(12, Math.min(vw - w - 12, rect.left));
        top = rect.bottom + 10;
        side = "below";
      }
    }
    if (top + h > vh - 12) top = Math.max(12, vh - h - 12);
    top = Math.max(12, top);
    left = Math.max(12, left);
    el.style.left = `${left}px`;
    el.style.top = `${top}px`;
    el.dataset.side = side;
    // Where along the card's edge the arrow points: the anchor's middle, kept off the rounded corners.
    const ay = Math.min(h - 22, Math.max(16, rect.top + rect.height / 2 - top));
    const ax = Math.min(w - 22, Math.max(16, rect.left + Math.min(rect.width, 60) / 2 - left));
    el.style.setProperty("--ccal-arrow-y", `${ay}px`);
    el.style.setProperty("--ccal-arrow-x", `${ax}px`);
  }, [anchor, below]);
  return (
    <div
      ref={refEl}
      className={`ccal-pop${narrow ? " narrow" : ""}${arrow ? " has-arrow" : ""}`}
      role="dialog"
      aria-label={label}
      onPointerEnter={onEnter}
      onPointerLeave={onLeave}
    >
      {children}
    </div>
  );
}

function ChannelPicks({ value, onChange }: { value: CsChannel; onChange: (c: CsChannel) => void }) {
  return (
    <div className="ccal-picks" role="radiogroup" aria-label="Channel">
      {CS_CHANNELS.map((c) => (
        <button key={c.id} type="button" role="radio" aria-checked={value === c.id} disabled={c.soon} className={`ccal-pick${value === c.id ? " on" : ""}`} onClick={() => onChange(c.id)}>
          <ChanIcon channel={c.id} />
          {c.label}
          {c.soon && <span className="ccal-tag">Soon</span>}
        </button>
      ))}
    </div>
  );
}

function CampaignForm({
  init,
  canEdit,
  suiteLinks,
  onClose,
  onSaved,
  onDelete,
}: {
  init: { mode: "create"; start: Date } | { mode: "edit"; item: CsItem };
  canEdit: boolean;
  suiteLinks: { whatsapp: string; email: string } | null;
  onClose: () => void;
  onSaved: (item: CsItem, msg: string) => void;
  onDelete: (item: CsItem) => void;
}) {
  const editing = init.mode === "edit" ? init.item : null;
  const startAt = editing ? new Date(editing.start) : (init as { start: Date }).start;
  const readOnly = !!editing && !canEdit;
  const [channel, setChannel] = useState<CsChannel>(editing?.channel ?? "email");
  const [name, setName] = useState(editing?.name ?? "");
  const [brief, setBrief] = useState(editing?.brief ?? "");
  const [status, setStatus] = useState<CsStatus>(editing?.status ?? "draft");
  const [ready, setReady] = useState(editing?.ready ?? false);
  const [date, setDate] = useState(isoDate(startAt));
  const [time, setTime] = useState(isoTime(startAt));
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const today = isoDate(new Date());

  const submit = (nextStatus?: CsStatus) => {
    setError(null);
    if (!name.trim()) return setError("Give it a title.");
    const when = fromInputs(date, time);
    if (!when) return setError("Pick a valid date and time.");
    const finalStatus = nextStatus ?? status;
    const input: CsInput = { channel, name, brief, status: finalStatus, ready: editing ? ready : finalStatus === "scheduled", start: when.toISOString() };
    start(async () => {
      const res = editing ? await updateContentCampaign(editing.id, input) : await createContentCampaign(input);
      if ("error" in res) return setError(res.error);
      const msg = editing ? "Saved" : finalStatus === "draft" ? "Saved as draft · needs review" : `Scheduled for ${full(new Date(res.item.start))}`;
      onSaved(res.item, msg);
    });
  };

  const suiteHref = suiteLinks && !readOnly && (channel === "whatsapp" ? suiteLinks.whatsapp : channel === "email" ? suiteLinks.email : null);

  return (
    <Drawer
      open
      onClose={onClose}
      title={editing ? (readOnly ? editing.name : "Edit content") : "Plan content"}
      sub={editing ? "Change the date, channel or message." : "Put it on the calendar. Use the AI button to write the message."}
    >
      <form
        className="ccal-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (!readOnly) submit(editing ? undefined : "scheduled");
        }}
      >
        <fieldset disabled={readOnly || pending}>
          <div className="field">
            <label>Channel</label>
            <ChannelPicks value={channel} onChange={setChannel} />
          </div>
          <div className="field">
            <label htmlFor="ccal-name">Title</label>
            <input id="ccal-name" type="text" value={name} onChange={(e) => setName(e.target.value)} maxLength={120} placeholder="e.g. Weekend flash sale" autoFocus={!editing} />
          </div>
          <div className="field">
            <label htmlFor="ccal-brief">
              What should it say? <span className="ccal-muted">(optional)</span>
            </label>
            <AiTextarea
              id="ccal-brief" suggest="calendar_note"
              rows={4}
              value={brief}
              onChange={(e) => setBrief(e.target.value)}
              maxLength={2000}
              placeholder="A short brief or the message itself. Use the AI button to improve it."
              aiLabel="Content message"
              aiContext={`A ${chanOf(channel).label} content piece titled "${name}".`}
            />
          </div>
          <div className="ccal-two">
            <div className="field">
              <label htmlFor="ccal-date">Start date</label>
              <input id="ccal-date" type="date" value={date} min={editing ? undefined : today} onChange={(e) => setDate(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="ccal-time">Time</label>
              <input id="ccal-time" type="time" className="ccal-time" value={time} onChange={(e) => setTime(e.target.value)} />
            </div>
          </div>
          {editing && (
            <div className="ccal-two">
              <div className="field">
                <label htmlFor="ccal-status">Status</label>
                <select id="ccal-status" value={status} onChange={(e) => setStatus(e.target.value as CsStatus)}>
                  {(Object.keys(CS_STATUS_LABEL) as CsStatus[]).map((s) => (
                    <option key={s} value={s}>
                      {CS_STATUS_LABEL[s]}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label>Review</label>
                <label className="ccal-chk ccal-ready">
                  <input type="checkbox" checked={ready} onChange={(e) => setReady(e.target.checked)} />
                  Reviewed, ready to send
                </label>
              </div>
            </div>
          )}
        </fieldset>
        {suiteHref && (
          <p className="ccal-hint">
            <Icon name="info" size={14} />
            <span>
              This puts it on your Content Calendar. To send it to your contacts, build it in{" "}
              <Link href={suiteHref}>{channel === "whatsapp" ? "WhatsApp Campaigns" : "Email Marketing"}</Link>.
            </span>
          </p>
        )}
        {error && (
          <p className="ccal-error" role="alert">
            {error}
          </p>
        )}
        <div className="modal-footer ccal-form-ft">
          {editing && canEdit && (
            <button type="button" className="btn btn-secondary ccal-del" disabled={pending} onClick={() => onDelete(editing)}>
              <Icon name="trash" size={14} />
              Delete
            </button>
          )}
          <span className="ccal-sp" />
          {readOnly ? (
            <button type="button" className="btn btn-secondary" onClick={onClose}>
              Close
            </button>
          ) : editing ? (
            <>
              <button type="button" className="btn btn-secondary" onClick={onClose} disabled={pending}>
                Cancel
              </button>
              <button type="submit" className="btn btn-primary" disabled={pending}>
                <Icon name="check" size={14} />
                {pending ? "Saving…" : "Save"}
              </button>
            </>
          ) : (
            <>
              <button type="button" className="btn btn-secondary" onClick={() => submit("draft")} disabled={pending}>
                Save as draft
              </button>
              <button type="submit" className="btn btn-primary" disabled={pending}>
                <Icon name="clock" size={14} />
                {pending ? "Saving…" : "Schedule"}
              </button>
            </>
          )}
        </div>
      </form>
    </Drawer>
  );
}

function RescheduleForm({ item, onClose, onSaved }: { item: CsItem; onClose: () => void; onSaved: (item: CsItem) => void }) {
  const at = new Date(item.start);
  const [date, setDate] = useState(isoDate(at < new Date() ? new Date() : at));
  const [time, setTime] = useState(isoTime(at));
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <Modal open onClose={onClose} title={`Reschedule “${item.name}”`}>
      <form
        className="ccal-form"
        onSubmit={(e) => {
          e.preventDefault();
          const when = fromInputs(date, time);
          if (!when) return setError("Pick a valid date and time.");
          start(async () => {
            const res = await rescheduleContentCampaign(item.id, when.toISOString());
            if ("error" in res) return setError(res.error);
            onSaved(res.item);
          });
        }}
      >
        <div className="ccal-two">
          <div className="field">
            <label htmlFor="ccal-rdate">New date</label>
            <input id="ccal-rdate" type="date" value={date} min={isoDate(new Date())} onChange={(e) => setDate(e.target.value)} autoFocus />
          </div>
          <div className="field">
            <label htmlFor="ccal-rtime">Time</label>
            <input id="ccal-rtime" type="time" className="ccal-time" value={time} onChange={(e) => setTime(e.target.value)} />
          </div>
        </div>
        <p className="ccal-muted ccal-small">Currently {full(at)}</p>
        {error && (
          <p className="ccal-error" role="alert">
            {error}
          </p>
        )}
        <div className="modal-footer ccal-form-ft">
          <span className="ccal-sp" />
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={pending}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={pending}>
            <Icon name="check" size={14} />
            {pending ? "Saving…" : "Save"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
