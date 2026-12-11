"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, useTransition, type CSSProperties, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/icons/Icon";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { Toast, type ToastState } from "@/components/content-studio/StudioBits";
import { deleteDraftCampaign, getCampaignReport, resendFailedCampaign, setCampaignArchived, stopCampaign } from "@/lib/actions/campaigns-summary";
import { downloadPeopleCsv } from "@/lib/campaigns-summary/csv";
import { engagementRate, numbersOf, SUMMARY_STATUS, SUMMARY_STATUS_ORDER, type CampaignSummaryData, type SummaryCampaign, type SummaryChannel, type SummaryStatus } from "@/lib/campaigns-summary/types";

// AI Content Studio → Emails (Campaigns) and → Messaging: one channel's campaigns.
// An overview (status counts, audience split, best performers, totals) over a list with
// search, Active / Archived, filters, sorting and pages. Each row opens the campaign
// (Overview / Audience / Billing) inside the same tab; the Action menu has View, Send again
// or Resend to failed, Download report, Archive, Stop and Delete draft.

type Range = "all" | "7" | "30" | "90" | "year";
type SortKey = "status" | "name" | "sent" | "rate" | "start" | "end";

const RANGES: [Range, string][] = [
  ["all", "All time"],
  ["7", "Last 7 days"],
  ["30", "Last 30 days"],
  ["90", "Last 90 days"],
  ["year", "This year"],
];
const STAT_ROWS: [SummaryStatus, string][] = [
  ["running", "Running"],
  ["scheduled", "Scheduled"],
  ["completed", "Completed"],
  ["draft", "Drafts"],
  ["cancelled", "Cancelled"],
  ["failed", "Failed"],
];
const SEGMENTS = [
  { k: "s0", test: (n: number) => n === 0, color: "var(--cpn-c1)" },
  { k: "s1", label: "Up to 2 conditions", test: (n: number) => n >= 1 && n <= 2, color: "var(--cpn-c2)" },
  { k: "s2", label: "3 or more conditions", test: (n: number) => n >= 3, color: "var(--cpn-c3)" },
];
const PROGRAMS = ["WiFi", "Loyalty", "Google Reviews"];
const DAY = 86_400_000;

const fmt = (n: number) => n.toLocaleString("en-IN");
const pct = (n: number, of: number) => (of > 0 ? `${((n / of) * 100).toFixed(1).replace(/\.0$/, "")}%` : "—");
const pad = (n: number) => String(n).padStart(2, "0");
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const dateOf = (iso: string) => {
  const d = new Date(iso);
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
};
const timeOf = (iso: string) => {
  const d = new Date(iso);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
const shortDate = (iso: string) => {
  const d = new Date(iso);
  return `${d.getDate()} ${MON[d.getMonth()]}`;
};

// Dates are shown in the viewer's own clock, so they're filled in once the page is in the browser.
// "Now" is the moment the page opened (stable, so the date filters don't shift while you work).
const noop = () => () => {};
let openedAt = 0;
const nowSnapshot = () => openedAt || (openedAt = Date.now());
export const usePageNow = () => useSyncExternalStore(noop, nowSnapshot, () => 0);

function When({ iso, ready }: { iso: string | null; ready: boolean }) {
  if (!iso) return <span className="muted">—</span>;
  if (!ready) return <span className="muted">&nbsp;</span>;
  return (
    <div className="mt">
      {dateOf(iso)}
      <br />
      <span>{timeOf(iso)}</span>
    </div>
  );
}

function inRange(c: SummaryCampaign, range: Range, now: number) {
  if (range === "all") return true;
  const iso = c.start ?? c.created;
  if (!now) return false;
  const t = Date.parse(iso);
  if (range === "year") return new Date(t).getFullYear() === new Date(now).getFullYear();
  return t >= now - Number(range) * DAY && t <= now + 365 * DAY;
}

/** One popover at a time; closes on an outside click or Escape. */
function usePopover() {
  const [open, setOpen] = useState<string | null>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !(e.target as Element | null)?.closest?.(".cpn-ctl")) setOpen(null);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);
  return [open, setOpen] as const;
}

const notSent = (c: SummaryCampaign) => c.status === "draft" || c.status === "scheduled";

/** Where one campaign opens: inside Emails or inside Messaging. */
export const campaignHref = (basePath: string, channel: SummaryChannel, id: string) => `${basePath}/${channel === "email" ? "emails" : "messaging"}/campaigns/${encodeURIComponent(id)}`;

export interface StudioCampaignsProps extends CampaignSummaryData {
  channel: SummaryChannel;
  /** /brand/ai-studio, or /agency/ai-studio for agencies. */
  basePath: string;
  canEdit: boolean;
  /** Email: open the send dialog for a template ("Send again", sending a draft). */
  onSend?: (templateId: string) => void;
  /** Email: the "Send a campaign" button (pick a template first). */
  onNew?: () => void;
  /** Email: only campaigns sent from this template (from Templates → "N sent"). */
  template?: { id: string; name: string } | null;
  onClearTemplate?: () => void;
  /** WhatsApp line connected; otherwise campaigns run in test mode. */
  live?: boolean;
}

export function StudioCampaigns({ campaigns: initial, canArchive, channel, basePath, canEdit, onSend, onNew, template, onClearTemplate, live = true }: StudioCampaignsProps) {
  const router = useRouter();
  const now = usePageNow();
  const ready = now > 0;
  const email = channel === "email";
  const seenL = email ? "opened" : "read";
  // Fresh numbers from the server (after an action) replace the list.
  const [list, setList] = useState(() => initial.filter((c) => c.channel === channel));
  const [from, setFrom] = useState(initial);
  if (from !== initial) {
    setFrom(initial);
    setList(initial.filter((c) => c.channel === channel));
  }

  const [range, setRange] = useState<Range>("all");
  const [view, setView] = useState<"active" | "archived">("active");
  const [status, setStatus] = useState<SummaryStatus | "">("");
  const [q, setQ] = useState("");
  const [program, setProgram] = useState("");
  const [aud, setAud] = useState<"" | "default" | "conditions">("");
  const [draft, setDraft] = useState({ program: "", aud: "" as "" | "default" | "conditions" });
  const [sort, setSort] = useState<{ key: SortKey; dir: "asc" | "desc" }>({ key: "start", dir: "desc" });
  const [page, setPage] = useState(1);
  const [per, setPer] = useState(25);
  const [pop, setPop] = usePopover();
  const closePop = useCallback(() => setPop(null), [setPop]);
  const [toast, setToast] = useState<ToastState | null>(null);
  const dropToast = useCallback(() => setToast(null), []);
  const [confirm, confirmUi] = useConfirm();
  const [, startBusy] = useTransition();
  const listRef = useRef<HTMLElement>(null);
  const viewHref = (c: SummaryCampaign) => campaignHref(basePath, channel, c.id);

  // While something is going out, the numbers refresh on their own.
  const running = list.some((c) => c.status === "running");
  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => router.refresh(), 20_000);
    return () => clearInterval(t);
  }, [running, router]);

  // ----- overview -----
  const base = useMemo(() => list.filter((c) => !c.archived && inRange(c, range, now)), [list, range, now]);
  const counts = useMemo(() => Object.fromEntries(STAT_ROWS.map(([k]) => [k, base.filter((c) => c.status === k).length])) as Record<SummaryStatus, number>, [base]);
  const audience = useMemo(() => {
    const out = base.filter((c) => c.status !== "draft");
    const first = email ? "All subscribed customers (default target)" : "All opted-in contacts (default target)";
    return { total: out.length, parts: SEGMENTS.map((s) => ({ k: s.k, color: s.color, label: s.label ?? first, n: out.filter((c) => s.test(c.conditions)).length })) };
  }, [base, email]);
  const best = useMemo(
    () =>
      base
        .filter((c) => c.status === "completed" && engagementRate(c) != null)
        .sort((a, b) => (engagementRate(b) ?? 0) - (engagementRate(a) ?? 0))
        .slice(0, 3),
    [base],
  );
  const totals = useMemo(() => {
    let sent = 0;
    let delivered = 0;
    let seen = 0;
    let acted = 0;
    let tracked = false;
    for (const c of base) {
      const n = numbersOf(c);
      sent += n.sent;
      delivered += n.delivered;
      seen += n.seen;
      acted += n.acted;
      tracked ||= n.tracked && n.sent > 0;
    }
    return { sent, delivered, seen, acted, tracked, out: base.filter((c) => !notSent(c)).length };
  }, [base]);

  // ----- list -----
  const rows = useMemo(() => {
    const term = q.trim().toLowerCase();
    const out = list.filter(
      (c) =>
        (view === "archived" ? c.archived : !c.archived) &&
        inRange(c, range, now) &&
        (!status || c.status === status) &&
        (!term || c.name.toLowerCase().includes(term) || (c.templateName ?? "").toLowerCase().includes(term) || c.audience.toLowerCase().includes(term)) &&
        (!program || (program === "none" ? !c.program : c.program === program)) &&
        (!aud || (aud === "default" ? c.conditions === 0 : c.conditions > 0)) &&
        (!template || c.templateId === template.id),
    );
    const m = sort.dir === "asc" ? 1 : -1;
    const val = (c: SummaryCampaign): string | number | null => {
      switch (sort.key) {
        case "name":
          return c.name.toLowerCase();
        case "status":
          return SUMMARY_STATUS_ORDER.indexOf(c.status);
        case "sent":
          return numbersOf(c).sent;
        case "rate":
          return engagementRate(c) ?? -1;
        case "end":
          return c.end ? Date.parse(c.end) : null;
        default:
          return Date.parse(c.start ?? c.created);
      }
    };
    return out.sort((a, b) => {
      const x = val(a);
      const y = val(b);
      if (x === y) return b.created.localeCompare(a.created);
      if (x == null) return 1;
      if (y == null) return -1;
      return x > y ? m : -m;
    });
  }, [list, view, range, now, status, q, program, aud, template, sort]);
  const pages = Math.max(1, Math.ceil(rows.length / per));
  const cur = Math.min(page, pages);
  const shown = rows.slice((cur - 1) * per, cur * per);
  const filters = (program ? 1 : 0) + (aud ? 1 : 0);
  const archivedCount = list.filter((c) => c.archived).length;

  const toList = () => listRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  const sortBy = (key: SortKey) => setSort((s) => (s.key === key ? { key, dir: s.dir === "asc" ? "desc" : "asc" } : { key, dir: key === "name" || key === "status" ? "asc" : "desc" }));
  const clearAll = () => {
    setQ("");
    setStatus("");
    setProgram("");
    setAud("");
    setRange("all");
    setPage(1);
    onClearTemplate?.();
  };

  const patch = (key: string, change: Partial<SummaryCampaign>) => setList((l) => l.map((c) => (c.key === key ? { ...c, ...change } : c)));

  const archive = (c: SummaryCampaign, archived: boolean) => {
    patch(c.key, { archived });
    startBusy(async () => {
      const res = await setCampaignArchived(c.channel, c.id, archived);
      if (res.error) {
        patch(c.key, { archived: !archived });
        setToast({ msg: res.error });
        return;
      }
      setToast({
        msg: archived ? "Archived. Find it under Archived." : "Restored to Active",
        undo: () => {
          patch(c.key, { archived: !archived });
          startBusy(async () => {
            const back = await setCampaignArchived(c.channel, c.id, !archived);
            if (back.error) {
              patch(c.key, { archived });
              setToast({ msg: back.error });
            } else router.refresh();
          });
        },
      });
      router.refresh();
    });
  };

  const stop = async (c: SummaryCampaign) => {
    const isRunning = c.status === "running";
    const ok = await confirm({
      title: isRunning ? "Stop this campaign?" : "Cancel this campaign?",
      message: isRunning ? `People who already got it keep it (${fmt(numbersOf(c).sent)} so far). Nobody else will get it, and it can't be restarted.` : "It won't go out. You can create it again later.",
      confirmLabel: isRunning ? "Stop campaign" : "Cancel campaign",
      cancelLabel: "Keep it",
      tone: "danger",
    });
    if (!ok) return;
    startBusy(async () => {
      const res = await stopCampaign(c.channel, c.id);
      if (res.error) {
        setToast({ msg: res.error });
        return;
      }
      patch(c.key, { status: "cancelled" });
      setToast({ msg: isRunning ? "Campaign stopped" : "Campaign cancelled" });
      router.refresh();
    });
  };

  const resend = async (c: SummaryCampaign) => {
    const failed = numbersOf(c).failed;
    const ok = await confirm({
      title: `Resend to ${fmt(failed)} ${failed === 1 ? "person" : "people"}?`,
      message: `It goes again only to the ${fmt(failed)} ${failed === 1 ? "number" : "numbers"} it failed for. This counts as a new send, so it may use credits.`,
      confirmLabel: "Resend",
      cancelLabel: "Not now",
    });
    if (!ok) return;
    startBusy(async () => {
      const res = await resendFailedCampaign(c.id);
      if (res.error) {
        setToast({ msg: res.error });
        return;
      }
      patch(c.key, { status: "running" });
      setToast({ msg: res.success ?? "Resending" });
      router.refresh();
    });
  };

  const remove = async (c: SummaryCampaign) => {
    const ok = await confirm({ title: "Delete this draft?", message: `“${c.name}” will be deleted. This can't be undone.`, confirmLabel: "Delete draft", cancelLabel: "Keep it", tone: "danger" });
    if (!ok) return;
    startBusy(async () => {
      const res = await deleteDraftCampaign(c.channel, c.id);
      if (res.error) {
        setToast({ msg: res.error });
        return;
      }
      setList((l) => l.filter((x) => x.key !== c.key));
      setToast({ msg: "Draft deleted" });
      router.refresh();
    });
  };

  const report = (c: SummaryCampaign) => {
    setToast({ msg: "Preparing the report…" });
    startBusy(async () => {
      const res = await getCampaignReport(c.channel, c.id);
      if (res.error || !res.people) {
        setToast({ msg: res.error ?? "Couldn't make the report." });
        return;
      }
      if (!res.people.length) {
        setToast({ msg: "Nobody has been sent this campaign yet." });
        return;
      }
      downloadPeopleCsv(res.name ?? c.name, c.channel, res.people);
      setToast({ msg: "Report downloaded" });
    });
  };

  const SendButton = email ? (
    canEdit && onNew ? (
      <button type="button" className="btn btn-gold btn-sm" onClick={onNew}>
        <Icon name="send" size={14} /> Send a campaign
      </button>
    ) : null
  ) : canEdit ? (
    <Link href={`${basePath}/campaigns/new?ch=whatsapp`} className="btn btn-gold btn-sm">
      <Icon name="plus" size={14} /> New Campaign
    </Link>
  ) : null;

  const cols = email ? 9 : 8;

  return (
    <div className="cpn">
      <section className="cpn-card" aria-label="Overview">
        <div className="cpn-card-head">
          <h2>{email ? "Email" : "WhatsApp"} campaigns overview</h2>
          <span className="cpn-ctl">
            <button type="button" className="cpn-dd" aria-haspopup="menu" aria-expanded={pop === "range"} onClick={() => setPop(pop === "range" ? null : "range")}>
              <Icon name="calendar" size={14} />
              {RANGES.find((r) => r[0] === range)?.[1]}
              <Icon name="chevronDown" size={13} />
            </button>
            {pop === "range" && (
              <Menu>
                {RANGES.map(([k, l]) => (
                  <MenuItem
                    key={k}
                    on={range === k}
                    onClick={() => {
                      setRange(k);
                      setPage(1);
                      setPop(null);
                    }}
                  >
                    {l}
                  </MenuItem>
                ))}
              </Menu>
            )}
          </span>
        </div>
        <div className="cpn-ov">
          <div className="cpn-panel">
            <h3>Campaign status</h3>
            {STAT_ROWS.filter(([k]) => k !== "failed" || counts.failed > 0).map(([k, l]) => (
              <button
                key={k}
                type="button"
                className={`cpn-stat${status === k ? " on" : ""}`}
                title={`Show ${l.toLowerCase()} in the list`}
                onClick={() => {
                  setStatus(status === k ? "" : k);
                  setView("active");
                  setPage(1);
                  toList();
                }}
              >
                {l}
                <b>{counts[k]}</b>
              </button>
            ))}
          </div>
          <div className="cpn-panel">
            <h3>Audience segmentation</h3>
            <AudienceDonut total={audience.total} parts={audience.parts} />
          </div>
          <div className="cpn-panel">
            <h3>Best performing campaigns</h3>
            <div className="cpn-best">
              {best.length ? (
                best.map((c) => (
                  <Link key={c.key} href={viewHref(c)}>
                    <span className="nm">{c.name}</span>
                    <small>
                      {Math.round((engagementRate(c) ?? 0) * 100)}% {seenL}
                    </small>
                    <Icon name="arrowRight" size={14} />
                  </Link>
                ))
              ) : (
                <div className="cpn-none">No finished campaigns with {email ? "opens" : "reads"} in this period.</div>
              )}
            </div>
          </div>
        </div>
        <div className="cpn-tiles cpn-totals">
          <div className="cpn-tile">
            <span>{email ? "Emails" : "Messages"} sent</span>
            <b>{fmt(totals.sent)}</b>
            <small>
              in {totals.out} campaign{totals.out === 1 ? "" : "s"}
            </small>
          </div>
          <div className="cpn-tile">
            <span>Delivered</span>
            <b>{totals.tracked ? fmt(totals.delivered) : "—"}</b>
            <small>{totals.tracked ? `${pct(totals.delivered, totals.sent)} of sent` : "Not tracked yet"}</small>
          </div>
          <div className="cpn-tile">
            <span>{email ? "Opened" : "Read"}</span>
            <b>{totals.tracked ? fmt(totals.seen) : "—"}</b>
            <small>{totals.tracked ? `${pct(totals.seen, totals.delivered || totals.sent)} ${seenL}` : "Not tracked yet"}</small>
          </div>
          <div className="cpn-tile">
            <span>{email ? "Clicked" : "Replied"}</span>
            <b>{totals.tracked ? fmt(totals.acted) : "—"}</b>
            <small>{totals.tracked ? `${pct(totals.acted, totals.seen)} of ${seenL}` : "Not tracked yet"}</small>
          </div>
        </div>
      </section>

      <section className="cpn-card" ref={listRef} aria-label="All campaigns">
        <div className="cpn-card-head">
          <h2>All campaigns</h2>
          {SendButton}
        </div>
        {!email && !live && list.length > 0 && <p className="cpn-note cpn-test">Test mode: messages are saved as queued (shown as Pending) and go out once BrandGills&apos; WhatsApp line is connected.</p>}
        <div className="cpn-bar">
          <div className="cpn-search">
            <Icon name="search" size={15} />
            <input
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setPage(1);
              }}
              placeholder={email ? "Search campaigns or audiences" : "Search campaigns or messages"}
              aria-label="Search campaigns"
              autoComplete="off"
            />
          </div>
          {template && (
            <button type="button" className="cpn-chip on" onClick={onClearTemplate} title="Show every template">
              <Icon name="mail" size={12} /> {template.name} <Icon name="close" size={12} />
            </button>
          )}
          <span className="cpn-sp" />
          <div className="cpn-seg" role="group" aria-label="Active or archived">
            {(
              [
                ["active", "Active"],
                ["archived", archivedCount ? `Archived (${archivedCount})` : "Archived"],
              ] as const
            ).map(([k, l]) => (
              <button
                key={k}
                type="button"
                className={view === k ? "on" : undefined}
                aria-pressed={view === k}
                onClick={() => {
                  setView(k);
                  setPage(1);
                }}
              >
                {l}
              </button>
            ))}
          </div>
          <span className="cpn-ctl">
            <button
              type="button"
              className="cpn-dd"
              aria-haspopup="dialog"
              aria-expanded={pop === "filters"}
              onClick={() => {
                setDraft({ program, aud });
                setPop(pop === "filters" ? null : "filters");
              }}
            >
              Filters {filters ? <span className="n">{filters}</span> : <Icon name="filter" size={14} />}
            </button>
            {pop === "filters" && (
              <div className="cpn-pop cpn-fpop" role="dialog" aria-label="Filters">
                <div>
                  <h4>Program</h4>
                  <div className="cpn-chips">
                    {[["", "All"], ...PROGRAMS.map((p) => [p, p]), ["none", "No program"]].map(([k, l]) => (
                      <button key={k} type="button" className={`cpn-chip${draft.program === k ? " on" : ""}`} onClick={() => setDraft((d) => ({ ...d, program: k }))}>
                        {l}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <h4>Audience</h4>
                  <div className="cpn-chips">
                    {(
                      [
                        ["", "All"],
                        ["default", "Default target"],
                        ["conditions", "With conditions"],
                      ] as const
                    ).map(([k, l]) => (
                      <button key={k} type="button" className={`cpn-chip${draft.aud === k ? " on" : ""}`} onClick={() => setDraft((d) => ({ ...d, aud: k }))}>
                        {l}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="row">
                  <button type="button" className="btn btn-sm btn-ghost" onClick={() => setDraft({ program: "", aud: "" })}>
                    Clear
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm btn-primary"
                    onClick={() => {
                      setProgram(draft.program);
                      setAud(draft.aud);
                      setPage(1);
                      setPop(null);
                    }}
                  >
                    Show results
                  </button>
                </div>
              </div>
            )}
          </span>
          <span className="cpn-ctl">
            <button type="button" className="cpn-dd sel" aria-haspopup="menu" aria-expanded={pop === "status"} onClick={() => setPop(pop === "status" ? null : "status")}>
              <span>
                Status: <span className="v">{status ? SUMMARY_STATUS[status].label : "All"}</span>
              </span>
              <Icon name="chevronDown" size={14} />
            </button>
            {pop === "status" && (
              <Menu>
                {([["", "All"], ...SUMMARY_STATUS_ORDER.map((k) => [k, SUMMARY_STATUS[k].label])] as [SummaryStatus | "", string][]).map(([k, l]) => (
                  <MenuItem
                    key={k}
                    on={status === k}
                    onClick={() => {
                      setStatus(k);
                      setPage(1);
                      setPop(null);
                    }}
                  >
                    {l}
                  </MenuItem>
                ))}
              </Menu>
            )}
          </span>
        </div>

        <div className="cpn-tw">
          <table className={`cpn-t cpn-${channel}`}>
            <thead>
              <tr>
                <SortTh k="status" label="Status" sort={sort} onSort={sortBy} />
                <SortTh k="name" label="Campaign" sort={sort} onSort={sortBy} />
                <th>Audience</th>
                <SortTh k="sent" label="Sent" sort={sort} onSort={sortBy} />
                {email ? (
                  <>
                    <SortTh k="rate" label="Opened" sort={sort} onSort={sortBy} />
                    <th>Clicked</th>
                  </>
                ) : (
                  <>
                    <th>Delivered</th>
                    <SortTh k="rate" label="Read" sort={sort} onSort={sortBy} />
                    <th>Replied</th>
                  </>
                )}
                <SortTh k="start" label="Start date" sort={sort} onSort={sortBy} />
                {email && <SortTh k="end" label="Finished" sort={sort} onSort={sortBy} />}
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {shown.length ? (
                shown.map((c) => {
                  const n = numbersOf(c);
                  const dash = <span className="muted">—</span>;
                  const untracked = email && !n.tracked;
                  return (
                    <tr
                      key={c.key}
                      className="r"
                      tabIndex={0}
                      onClick={() => router.push(viewHref(c))}
                      onKeyDown={(e) => {
                        if (e.target === e.currentTarget && e.key === "Enter") router.push(viewHref(c));
                      }}
                    >
                      <td>
                        <span className={`badge badge-${SUMMARY_STATUS[c.status].tone}${c.status === "running" ? " cpn-run" : ""}`}>{SUMMARY_STATUS[c.status].label}</span>
                      </td>
                      <td className="nm">
                        <b title={c.name}>{c.name}</b>
                        <span className="cpn-sub" title={email ? c.audience : (c.templateName ?? "")}>
                          {c.program && <em className="cpn-pg">{c.program}</em>}
                          {email ? c.audience : c.templateName}
                        </span>
                      </td>
                      <td>
                        <div className="cpn-m">
                          <b>{n.total || notSent(c) ? fmt(n.total) : "—"}</b>
                          <small title={c.audience}>{c.conditions ? `${c.conditions} condition${c.conditions === 1 ? "" : "s"}` : "Default target"}</small>
                        </div>
                      </td>
                      <td>
                        {c.status === "running" && n.total > 0 ? (
                          <div className="cpn-prog">
                            <div className="cpd-track">
                              <i style={{ width: `${Math.min(100, (n.sent / n.total) * 100)}%`, background: "var(--cpn-c2)" }} />
                            </div>
                            <small>
                              {fmt(n.sent)} of {fmt(n.total)}
                            </small>
                          </div>
                        ) : c.status === "scheduled" ? (
                          <span className="muted">{c.start && ready ? `Goes out ${shortDate(c.start)}` : "Scheduled"}</span>
                        ) : c.status === "draft" ? (
                          <span className="muted">Not sent</span>
                        ) : (
                          <div className="cpn-m">
                            <b>{fmt(n.sent)}</b>
                            {n.failed ? <small className="bad">{fmt(n.failed)} failed</small> : <small>{pct(n.sent, n.total)}</small>}
                          </div>
                        )}
                      </td>
                      {email ? (
                        <>
                          <td>{notSent(c) || untracked ? dash : <Metric v={n.seen} of={n.delivered || n.sent} good />}</td>
                          <td>{notSent(c) || untracked ? dash : <Metric v={n.acted} of={n.seen} />}</td>
                        </>
                      ) : (
                        <>
                          <td>{notSent(c) ? dash : <Metric v={n.delivered} of={n.sent} />}</td>
                          <td>{notSent(c) ? dash : <Metric v={n.seen} of={n.delivered || n.sent} good />}</td>
                          <td>{notSent(c) ? dash : <Metric v={n.acted} of={n.seen} />}</td>
                        </>
                      )}
                      <td className="num">
                        <When iso={c.start} ready={ready} />
                      </td>
                      {email && (
                        <td className="num">
                          <When iso={c.end} ready={ready} />
                        </td>
                      )}
                      <td className="act" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
                        <RowActions open={pop === `act:${c.key}`} onToggle={() => setPop(pop === `act:${c.key}` ? null : `act:${c.key}`)} onClose={closePop} name={c.name}>
                          <Link role="menuitem" href={viewHref(c)} className="cpn-pop-link">
                            <Icon name="eye" size={15} /> View
                          </Link>
                          {canEdit && email && onSend && c.templateId && c.status === "draft" && (
                            <button type="button" role="menuitem" onClick={() => {
                              setPop(null);
                              onSend(c.templateId ?? "");
                            }}>
                              <Icon name="send" size={15} /> Send now
                            </button>
                          )}
                          {canEdit && email && onSend && c.templateId && (c.status === "completed" || c.status === "cancelled" || c.status === "failed") && (
                            <button type="button" role="menuitem" onClick={() => {
                              setPop(null);
                              onSend(c.templateId ?? "");
                            }}>
                              <Icon name="refresh" size={15} /> Send again
                            </button>
                          )}
                          {canEdit && !email && (c.status === "completed" || c.status === "failed") && n.failed > 0 && (
                            <button type="button" role="menuitem" onClick={() => {
                              setPop(null);
                              resend(c);
                            }}>
                              <Icon name="refresh" size={15} /> Resend to failed ({fmt(n.failed)})
                            </button>
                          )}
                          {!notSent(c) && (
                            <button type="button" role="menuitem" onClick={() => {
                              setPop(null);
                              report(c);
                            }}>
                              <Icon name="download" size={15} /> Download report
                            </button>
                          )}
                          {canEdit && ((canArchive && c.status !== "running" && c.status !== "scheduled") || c.status === "running" || c.status === "scheduled" || c.status === "draft") && <hr />}
                          {canEdit && canArchive && c.status !== "running" && c.status !== "scheduled" && (
                            <button type="button" role="menuitem" onClick={() => {
                              setPop(null);
                              archive(c, !c.archived);
                            }}>
                              <Icon name="archive" size={15} /> {c.archived ? "Restore" : "Archive"}
                            </button>
                          )}
                          {canEdit && (c.status === "running" || c.status === "scheduled") && (
                            <button type="button" role="menuitem" className="danger" onClick={() => {
                              setPop(null);
                              stop(c);
                            }}>
                              <Icon name="stopCircle" size={15} /> {c.status === "running" ? "Stop campaign" : "Cancel campaign"}
                            </button>
                          )}
                          {canEdit && c.status === "draft" && (
                            <button type="button" role="menuitem" className="danger" onClick={() => {
                              setPop(null);
                              remove(c);
                            }}>
                              <Icon name="trash" size={15} /> Delete draft
                            </button>
                          )}
                        </RowActions>
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan={cols}>
                    <div className="cpn-empty">
                      {list.length === 0 ? (
                        <>
                          <b>No campaigns yet</b>
                          {email ? "Pick a template and send it to your customers. Each send shows up here with its numbers." : "Send an approved message to your contacts with New Campaign. Each one shows up here with its numbers."}
                        </>
                      ) : (
                        <>
                          <b>{view === "archived" ? "Nothing archived" : "No campaigns match"}</b>
                          {q || status || filters || range !== "all" || template ? (
                            <>
                              Try clearing the search or filters.
                              <button type="button" className="btn btn-sm btn-secondary cpn-clear" onClick={clearAll}>
                                Clear all
                              </button>
                            </>
                          ) : view === "archived" ? (
                            "Campaigns you archive are kept here."
                          ) : null}
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="cpn-foot">
          <span>
            Page {cur} of {pages}
          </span>
          <span className="cpn-sp" />
          <span className="cpn-pp">
            Total: {fmt(rows.length)} &nbsp;|&nbsp; Per page:
            <span className="cpn-ctl">
              <button type="button" className="cpn-dd" aria-haspopup="menu" aria-expanded={pop === "per"} onClick={() => setPop(pop === "per" ? null : "per")}>
                {per} <Icon name="chevronDown" size={14} />
              </button>
              {pop === "per" && (
                <Menu up left>
                  {[10, 25, 50].map((x) => (
                    <MenuItem
                      key={x}
                      on={per === x}
                      onClick={() => {
                        setPer(x);
                        setPage(1);
                        setPop(null);
                      }}
                    >
                      {x} per page
                    </MenuItem>
                  ))}
                </Menu>
              )}
            </span>
          </span>
          <span className="cpn-sp" />
          <Pager
            page={cur}
            pages={pages}
            onPage={(p) => {
              setPage(p);
              toList();
            }}
          />
        </div>
      </section>

      {confirmUi}
      <Toast toast={toast} onDone={dropToast} />
    </div>
  );
}

function Metric({ v, of, good }: { v: number; of: number; good?: boolean }) {
  return (
    <div className={`cpn-m${good ? " good" : ""}`}>
      <b>{fmt(v)}</b>
      <small>{pct(v, of)}</small>
    </div>
  );
}

// ---------------------------------------------------------------------------

function Menu({ children, up, left }: { children: ReactNode; up?: boolean; left?: boolean }) {
  return (
    <div className={`cpn-pop${up ? " up" : ""}${left ? " left" : ""}`} role="menu">
      {children}
    </div>
  );
}

function MenuItem({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" role="menuitemradio" aria-checked={on} className={on ? "on" : undefined} onClick={onClick}>
      {children}
      {on && (
        <span className="ck">
          <Icon name="check" size={14} />
        </span>
      )}
    </button>
  );
}

function SortTh({ k, label, sort, onSort }: { k: SortKey; label: string; sort: { key: SortKey; dir: "asc" | "desc" }; onSort: (k: SortKey) => void }) {
  const on = sort.key === k;
  return (
    <th aria-sort={on ? (sort.dir === "asc" ? "ascending" : "descending") : "none"}>
      <button type="button" className={`cpn-sort${on ? (sort.dir === "asc" ? " up" : " down") : ""}`} onClick={() => onSort(k)}>
        {label}
        <span className="ar" aria-hidden>
          <Icon name="chevronUp" size={11} />
          <Icon name="chevronDown" size={11} />
        </span>
      </button>
    </th>
  );
}

function Pager({ page, pages, onPage }: { page: number; pages: number; onPage: (p: number) => void }) {
  const nums: (number | "gap")[] = [];
  for (let i = 1; i <= pages; i++) {
    if (i === 1 || i === pages || Math.abs(i - page) <= 1) nums.push(i);
    else if (nums[nums.length - 1] !== "gap") nums.push("gap");
  }
  return (
    <span className="cpn-pages">
      <button type="button" disabled={page <= 1} onClick={() => onPage(page - 1)}>
        Previous
      </button>
      {nums.map((p, i) =>
        p === "gap" ? (
          <button key={`g${i}`} type="button" disabled>
            …
          </button>
        ) : (
          <button key={p} type="button" className={p === page ? "on" : undefined} aria-current={p === page ? "page" : undefined} onClick={() => onPage(p)}>
            {p}
          </button>
        ),
      )}
      <button type="button" disabled={page >= pages} onClick={() => onPage(page + 1)}>
        Next
      </button>
    </span>
  );
}


function AudienceDonut({ total, parts }: { total: number; parts: { k: string; label: string; color: string; n: number }[] }) {
  const [hl, setHl] = useState<string | null>(null);
  const R = 46;
  const r = 33;
  const cx = 56;
  const cy = 56;
  const arcs: ReactNode[] = [];
  if (total > 0) {
    const gap = parts.filter((p) => p.n).length > 1 ? 0.035 : 0;
    let a0 = -Math.PI / 2;
    for (const p of parts) {
      if (!p.n) continue;
      const sweep = (p.n / total) * Math.PI * 2;
      const tip = `${p.label}: ${p.n} campaign${p.n === 1 ? "" : "s"}`;
      if (sweep >= Math.PI * 2 - 1e-6) {
        arcs.push(
          <circle key={p.k} cx={cx} cy={cy} r={(R + r) / 2} fill="none" stroke={p.color} strokeWidth={R - r} className={hl === p.k ? "hl" : undefined} onMouseEnter={() => setHl(p.k)} onMouseLeave={() => setHl(null)}>
            <title>{tip}</title>
          </circle>,
        );
        break;
      }
      const s = a0 + gap / 2;
      const e = a0 + sweep - gap / 2;
      const big = e - s > Math.PI ? 1 : 0;
      const P = (rad: number, a: number) => `${(cx + rad * Math.cos(a)).toFixed(2)} ${(cy + rad * Math.sin(a)).toFixed(2)}`;
      arcs.push(
        <path key={p.k} d={`M ${P(R, s)} A ${R} ${R} 0 ${big} 1 ${P(R, e)} L ${P(r, e)} A ${r} ${r} 0 ${big} 0 ${P(r, s)} Z`} fill={p.color} className={hl === p.k ? "hl" : undefined} onMouseEnter={() => setHl(p.k)} onMouseLeave={() => setHl(null)}>
          <title>{tip}</title>
        </path>,
      );
      a0 += sweep;
    }
  }
  return (
    <div className="cpn-aud">
      <div className={`cpn-donut${hl ? " hl" : ""}`}>
        <svg viewBox="0 0 112 112" role="img" aria-label={`Audience split: ${parts.map((p) => `${p.label} ${p.n}`).join(", ")}`}>
          {total > 0 ? arcs : <circle cx={cx} cy={cy} r={(R + r) / 2} fill="none" stroke="var(--color-border)" strokeWidth={R - r} />}
        </svg>
        <div className="mid">
          <b>{total}</b>
          <span>campaign{total === 1 ? "" : "s"}</span>
        </div>
      </div>
      <div className="cpn-leg">
        {parts.map((p) => (
          <div key={p.k} className={`cpn-leg-row${hl === p.k ? " hl" : ""}`} onMouseEnter={() => setHl(p.k)} onMouseLeave={() => setHl(null)}>
            <i style={{ background: p.color }} />
            <span>{p.label}</span>
            <b>{total ? Math.round((p.n / total) * 100) : 0}%</b>
          </div>
        ))}
      </div>
    </div>
  );
}


/**
 * The Action column's menu. It is placed against the window (not inside the table, which
 * scrolls sideways and would cut it off) and opens upwards near the bottom of the screen.
 */
function RowActions({ open, onToggle, onClose, name, children }: { open: boolean; onToggle: () => void; onClose: () => void; name: string; children: ReactNode }) {
  const [place, setPlace] = useState<CSSProperties>({});
  useEffect(() => {
    if (!open) return;
    window.addEventListener("scroll", onClose, true);
    window.addEventListener("resize", onClose);
    return () => {
      window.removeEventListener("scroll", onClose, true);
      window.removeEventListener("resize", onClose);
    };
  }, [open, onClose]);
  return (
    <span className="cpn-ctl">
      <button
        type="button"
        className={`cpn-act-btn${open ? " on" : ""}`}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Actions for ${name}`}
        onClick={(e) => {
          // Screen positions, turned into the page's CSS pixels (the site may be zoomed, see ui-zoom.ts).
          const el = e.currentTarget as HTMLElement & { currentCSSZoom?: number };
          const z = el.currentCSSZoom || parseFloat(getComputedStyle(document.documentElement).zoom) || 1;
          const r = el.getBoundingClientRect();
          const right = Math.max(8, window.innerWidth - r.right) / z;
          setPlace(window.innerHeight - r.bottom < 290 * z ? { position: "fixed", right, bottom: (window.innerHeight - r.top) / z + 6, top: "auto" } : { position: "fixed", right, top: r.bottom / z + 6 });
          onToggle();
        }}
      >
        <Icon name="chevronDown" size={16} />
      </button>
      {open && (
        <div className="cpn-pop cpn-act-pop" role="menu" style={place}>
          {children}
        </div>
      )}
    </span>
  );
}
