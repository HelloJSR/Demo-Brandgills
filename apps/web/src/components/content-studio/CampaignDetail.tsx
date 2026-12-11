"use client";

import { useCallback, useEffect, useMemo, useState, useSyncExternalStore, useTransition, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Icon, type IconName } from "@/components/icons/Icon";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { Toast, type ToastState } from "@/components/content-studio/StudioBits";
import { WaBubble, WaPhone } from "@/components/whatsapp/WaBubble";
import { deleteDraftCampaign, resendFailedCampaign, setCampaignArchived, stopCampaign } from "@/lib/actions/campaigns-summary";
import { downloadPeopleCsv } from "@/lib/campaigns-summary/csv";
import { engagementRate, numbersOf, PERSON_RESULT, SUMMARY_STATUS, type CampaignDetailData, type DetailPerson, type PersonResult } from "@/lib/campaigns-summary/types";

// AI Content Studio → Emails → Campaigns (or → Messaging) → one campaign, inside the same tab.
// Three views, switched at the top right:
// Overview (story, what was sent, reach, results, activity), Audience (who got it and what
// happened) and Billing (credits used, today's price, the plan's email allowance).

export type DetailTab = "overview" | "audience" | "billing";
const TABS: [DetailTab, string, IconName][] = [
  ["overview", "Overview", "dashboard"],
  ["audience", "Audience", "users"],
  ["billing", "Billing", "wallet"],
];

const fmt = (n: number) => n.toLocaleString("en-IN");
const pct = (n: number, of: number) => (of > 0 ? `${((n / of) * 100).toFixed(1).replace(/\.0$/, "")}%` : "—");
const pad = (n: number) => String(n).padStart(2, "0");
const dateOf = (iso: string) => {
  const d = new Date(iso);
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
};
const timeOf = (iso: string) => {
  const d = new Date(iso);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const longDate = (iso: string) => {
  const d = new Date(iso);
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
};

// Times are shown in the viewer's clock, so they appear once the page is in the browser.
const noop = () => () => {};
const useInBrowser = () => useSyncExternalStore(noop, () => true, () => false);

export interface CampaignDetailProps extends CampaignDetailData {
  basePath: string;
  /** My Credits in this portal. */
  creditsHref: string;
  initialTab?: DetailTab;
}

export function CampaignDetail(props: CampaignDetailProps) {
  const { campaign: c, basePath, canEdit, canArchive } = props;
  const router = useRouter();
  const ready = useInBrowser();
  const [tab, setTab] = useState<DetailTab>(props.initialTab ?? "overview");
  const [archived, setArchived] = useState(c.archived);
  const [status, setStatus] = useState(c.status);
  const [menu, setMenu] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);
  const dropToast = useCallback(() => setToast(null), []);
  const [confirm, confirmUi] = useConfirm();
  const [, startBusy] = useTransition();
  const email = c.channel === "email";
  const listHref = email ? `${basePath}/emails` : `${basePath}/messaging`;
  const n = numbersOf(c);

  // Opened from a list lower down the page: start at the top (the portal scrolls inside .content).
  useEffect(() => {
    document.querySelector(".content")?.scrollTo({ top: 0 });
  }, [c.id]);

  // While it is going out, the numbers refresh on their own.
  useEffect(() => {
    if (status !== "running") return;
    const t = setInterval(() => router.refresh(), 15_000);
    return () => clearInterval(t);
  }, [status, router]);

  const show = (t: DetailTab) => {
    setTab(t);
    const url = new URL(window.location.href);
    if (t === "overview") url.searchParams.delete("tab");
    else url.searchParams.set("tab", t);
    window.history.replaceState(window.history.state, "", url.toString());
  };

  useEffect(() => {
    if (!menu) return;
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !(e.target as Element | null)?.closest?.(".cpd-more")) setMenu(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [menu]);

  const archive = (next: boolean) => {
    setMenu(false);
    setArchived(next);
    startBusy(async () => {
      const res = await setCampaignArchived(c.channel, c.id, next);
      if (res.error) {
        setArchived(!next);
        setToast({ msg: res.error });
        return;
      }
      setToast({ msg: res.success ?? "Saved" });
      router.refresh();
    });
  };
  const stop = async () => {
    setMenu(false);
    const running = status === "running";
    const ok = await confirm({
      title: running ? "Stop this campaign?" : "Cancel this campaign?",
      message: running ? "People who already got it keep it. Nobody else will get it, and it can't be restarted." : "It won't go out. You can create it again later.",
      confirmLabel: running ? "Stop campaign" : "Cancel campaign",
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
      setStatus("cancelled");
      setToast({ msg: running ? "Campaign stopped" : "Campaign cancelled" });
      router.refresh();
    });
  };

  const resend = async () => {
    setMenu(false);
    const ok = await confirm({
      title: `Resend to ${fmt(n.failed)} ${n.failed === 1 ? "person" : "people"}?`,
      message: `It goes again only to the ${fmt(n.failed)} ${n.failed === 1 ? "number" : "numbers"} it failed for. This counts as a new send, so it may use credits.`,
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
      setStatus("running");
      setToast({ msg: res.success ?? "Resending" });
      router.refresh();
    });
  };
  const remove = async () => {
    setMenu(false);
    const ok = await confirm({ title: "Delete this draft?", message: `“${c.name}” will be deleted. This can't be undone.`, confirmLabel: "Delete draft", cancelLabel: "Keep it", tone: "danger" });
    if (!ok) return;
    startBusy(async () => {
      const res = await deleteDraftCampaign(c.channel, c.id);
      if (res.error) {
        setToast({ msg: res.error });
        return;
      }
      router.push(listHref);
    });
  };

  const sendHref = email && c.templateId ? `${basePath}/emails?send=${encodeURIComponent(c.templateId)}` : null;
  const sendLabel = status === "draft" ? "Send now" : status === "completed" || status === "cancelled" || status === "failed" ? "Send again" : null;
  const canResend = canEdit && !email && (status === "completed" || status === "failed") && n.failed > 0;
  const canStop = canEdit && (status === "running" || status === "scheduled");
  const canArchiveNow = canEdit && canArchive && status !== "running" && status !== "scheduled";
  const canDelete = canEdit && status === "draft";
  const canReport = props.people.length > 0;
  const hasMenu = Boolean((canEdit && sendHref && sendLabel) || canResend || canReport || canStop || canArchiveNow || canDelete);

  return (
    <div className="cpn cpd">
      <nav className="cpd-crumb" aria-label="Breadcrumb">
        <Link href={listHref}>{email ? "Emails" : "Messaging"}</Link>
        <Icon name="chevronRight" size={12} />
        <Link href={listHref}>Campaigns</Link>
        <Icon name="chevronRight" size={12} />
        <span aria-current="page">{c.name}</span>
      </nav>
      <header className="cpn-card cpd-head">
        <Link href={listHref} className="cpd-back" aria-label="Back to campaigns" title="Back to campaigns">
          <Icon name="chevronLeft" size={18} />
        </Link>
        <div className="cpd-title">
          <h2 title={c.name}>{c.name}</h2>
          <div className="cpd-sub">
            <span className={`badge badge-${SUMMARY_STATUS[status].tone}${status === "running" ? " cpn-run" : ""}`}>{SUMMARY_STATUS[status].label}</span>
            <span className="cpd-chan">
              <Icon name={c.channel === "email" ? "mail" : "chat"} size={13} />
              {c.channel === "email" ? "Email" : "WhatsApp"}
            </span>
            {archived && <span className="badge badge-neutral">Archived</span>}
          </div>
        </div>
        <div className="cpd-tabs" role="tablist" aria-label="Campaign views">
          {TABS.map(([k, l, icon]) => (
            <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? "on" : undefined} onClick={() => show(k)}>
              <Icon name={icon} size={14} />
              {l}
            </button>
          ))}
        </div>
        {hasMenu && (
          <div className="cpd-more cpn-ctl">
            <button type="button" className="cpd-more-btn" aria-label="More actions" aria-haspopup="menu" aria-expanded={menu} onClick={() => setMenu((m) => !m)}>
              <Icon name="moreHoriz" size={18} />
            </button>
            {menu && (
              <div className="cpn-pop" role="menu">
                {canEdit && sendHref && sendLabel && (
                  <Link role="menuitem" href={sendHref} className="cpn-pop-link">
                    <Icon name={status === "draft" ? "send" : "refresh"} size={15} /> {sendLabel}
                  </Link>
                )}
                {canResend && (
                  <button type="button" role="menuitem" onClick={resend}>
                    <Icon name="refresh" size={15} /> Resend to failed ({fmt(n.failed)})
                  </button>
                )}
                {canReport && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenu(false);
                      downloadPeopleCsv(c.name, c.channel, props.people);
                    }}
                  >
                    <Icon name="download" size={15} /> Download report
                  </button>
                )}
                {(canArchiveNow || canStop || canDelete) && <hr />}
                {canArchiveNow && (
                  <button type="button" role="menuitem" onClick={() => archive(!archived)}>
                    <Icon name="archive" size={15} /> {archived ? "Restore" : "Archive"}
                  </button>
                )}
                {canStop && (
                  <button type="button" role="menuitem" className="danger" onClick={stop}>
                    <Icon name="stopCircle" size={15} /> {status === "running" ? "Stop campaign" : "Cancel campaign"}
                  </button>
                )}
                {canDelete && (
                  <button type="button" role="menuitem" className="danger" onClick={remove}>
                    <Icon name="trash" size={15} /> Delete draft
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </header>

      {status === "running" && n.total > 0 && (
        <section className="cpn-card cpd-progress" aria-label="Sending progress">
          <div className="row">
            <span>
              <Icon name="send" size={14} /> Sending… <b>{fmt(n.sent)}</b> of <b>{fmt(n.total)}</b>
            </span>
            <b>{pct(n.sent, n.total)}</b>
          </div>
          <div className="cpd-track lg">
            <i style={{ width: `${Math.min(100, (n.sent / n.total) * 100)}%`, background: "var(--cpn-c2)" }} />
          </div>
          <small className="cpd-muted">The numbers update on their own while it goes out.</small>
        </section>
      )}

      <div role="tabpanel" aria-label={TABS.find((t) => t[0] === tab)?.[1]}>
        {tab === "overview" && <Overview {...props} status={status} ready={ready} onAudience={() => show("audience")} />}
        {tab === "audience" && <Audience {...props} ready={ready} />}
        {tab === "billing" && <Billing {...props} ready={ready} />}
      </div>

      {confirmUi}
      <Toast toast={toast} onDone={dropToast} />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Overview
// ---------------------------------------------------------------------------

function Overview(p: CampaignDetailProps & { status: CampaignDetailData["campaign"]["status"]; ready: boolean; onAudience: () => void }) {
  const { campaign: c, ready, status } = p;
  const [device, setDevice] = useState<"desktop" | "mobile">("desktop");
  const e = c.email;
  const w = c.wa;
  const people = e?.total ?? w?.total ?? 0;
  const sent = e?.sent ?? w?.sent ?? 0;
  const rate = engagementRate(c);
  const ch = c.channel === "email" ? "Email" : "WhatsApp";
  const when = c.start && ready ? `${longDate(c.start)} at ${timeOf(c.start)}` : null;

  const story: ReactNode = (() => {
    const name = <b>{c.name}</b>;
    const aud = <b>{c.audience}</b>;
    const by = <b>{ch}</b>;
    if (status === "draft") return <>{name} is a draft. It hasn&apos;t been sent to anyone yet.</>;
    if (status === "scheduled")
      return (
        <>
          {name} is scheduled to go out by {by} to {aud}
          {when ? (
            <>
              {" "}
              on <b>{when}</b>
            </>
          ) : null}
          .
        </>
      );
    if (status === "running")
      return (
        <>
          {name} is going out by {by} to {aud}. <b>{fmt(sent)}</b> of <b>{fmt(people)}</b> sent so far.
        </>
      );
    if (status === "failed")
      return (
        <>
          {name} could not be sent by {by}. {c.error ? <>Reason: {c.error}</> : "Open Audience to see what happened for each person."}
        </>
      );
    return (
      <>
        {name} {status === "cancelled" ? "was stopped after going out" : "was sent"} by {by} to {aud}
        {when ? (
          <>
            {" "}
            on <b>{when}</b>
          </>
        ) : null}
        . <b>{fmt(sent)}</b> {c.channel === "email" ? "emails" : "messages"} went out
        {rate != null ? (
          <>
            {" "}
            and <b>{Math.round(rate * 100)}%</b> were {c.channel === "email" ? "opened" : "read"}
          </>
        ) : null}
        .
      </>
    );
  })();

  const details: [string, ReactNode][] = [];
  if (p.subject) details.push(["Subject", p.subject]);
  details.push([
    "Audience",
    <button key="a" type="button" className="cpd-linkish" onClick={p.onAudience}>
      {c.audience}
    </button>,
  ]);
  if (c.templateName) details.push(["Message", c.templateName]);
  details.push(["Running period", c.start && ready ? `${dateOf(c.start)}${c.end ? ` to ${dateOf(c.end)}` : status === "running" ? " to now" : ""}` : status === "draft" ? "Not sent yet" : "—"]);
  if (p.sender) details.push(["Sender", p.sender.address ? `${p.sender.name} · ${p.sender.address}` : p.sender.name]);
  if (p.sender?.replyTo) details.push(["Replies go to", p.sender.replyTo]);
  if (c.program) details.push(["Program", c.program]);
  details.push(["Published by", p.publishedBy ?? "—"]);

  return (
    <div className="cpd-stack">
      <section className="cpn-card cpd-story">
        <span className="cpd-eyebrow">Campaign story</span>
        <p>{story}</p>
        <div className="cpd-chips">
          <span>{SUMMARY_STATUS[status].label}</span>
          {c.start && ready && <span>{c.end ? `${dateOf(c.start)} to ${dateOf(c.end)}` : dateOf(c.start)}</span>}
          <span>{ch}</span>
          <span>{fmt(people)} people</span>
          {c.program && <span>{c.program}</span>}
        </div>
      </section>

      <section className="cpn-card cpd-what">
        <dl className="cpd-dl">
          {details.map(([k, v]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
        <div className="cpd-preview">
          {p.previewHtml ? (
            <>
              <div className="cpd-device" role="group" aria-label="Preview size">
                {(["desktop", "mobile"] as const).map((d) => (
                  <button key={d} type="button" className={device === d ? "on" : undefined} aria-pressed={device === d} onClick={() => setDevice(d)}>
                    <Icon name={d === "desktop" ? "grid" : "phone"} size={14} />
                    {d === "desktop" ? "Desktop" : "Mobile"}
                  </button>
                ))}
              </div>
              <div className={`cpd-frame ${device}`}>
                <iframe title="Email preview" srcDoc={p.previewHtml} sandbox="" />
              </div>
              <p className="cpn-note">Shown with a sample customer name. Each person saw their own name.</p>
            </>
          ) : p.waMessage ? (
            <div className="cpd-wa">
              <WaPhone title={p.sender?.name}>
                <WaBubble direction="in" headerType={p.waMessage.headerType} header={p.waMessage.header} headerMedia={p.waMessage.headerMedia} body={p.waMessage.body} footer={p.waMessage.footer} buttons={p.waMessage.buttons} />
              </WaPhone>
            </div>
          ) : (
            <div className="cpn-none cpd-nopreview">
              <Icon name="eyeOff" size={18} />
              The message for this campaign is no longer saved.
            </div>
          )}
        </div>
      </section>

      <section className="cpd-reach">
        <ReachCard icon="target" label="Target size" value={fmt(people)} sub="people in this campaign">
          <Bar label={c.channel === "email" ? "Emails sent" : "Messages sent"} value={sent} of={people} tone="c2" />
          {e && !e.tracked ? <Bar label="Failed" value={e.failed} of={people} tone="c3" /> : <Bar label="Delivered" value={e?.delivered ?? w?.delivered ?? 0} of={people} tone="c3" />}
        </ReachCard>
        <ReachCard icon="users" label={c.channel === "email" ? "Target as % of subscribed" : "Target as % of opted-in"} value={pct(people, p.reach.reachable)} sub={c.channel === "email" ? "of customers who get your emails" : "of contacts who get WhatsApp"}>
          <Bar label="In this campaign" value={people} of={p.reach.reachable} tone="c2" />
          <Bar label={c.channel === "email" ? "Subscribed" : "Opted in"} value={p.reach.reachable} of={p.reach.reachable} tone="c1" />
        </ReachCard>
        <ReachCard icon="globe" label="Target as % of database" value={pct(people, p.reach.database)} sub="of every contact you have saved">
          <Bar label="In this campaign" value={people} of={p.reach.database} tone="c2" />
          <Bar label="All contacts" value={p.reach.database} of={p.reach.database} tone="c1" />
        </ReachCard>
      </section>

      {status !== "draft" && status !== "scheduled" && (
        <section className="cpn-card">
          <div className="cpn-card-head">
            <h2>Results</h2>
          </div>
          <div className="cpd-results">
            <Funnel
              steps={
                e
                  ? e.tracked
                    ? [
                        ["Sent", e.sent],
                        ["Delivered", e.delivered, e.sent],
                        ["Opened", e.opened, e.delivered || e.sent],
                        ["Clicked", e.clicked, e.opened],
                      ]
                    : [
                        ["Emails", e.total],
                        ["Sent", e.sent, e.total],
                      ]
                  : w
                    ? [
                        ["Sent", w.sent],
                        ["Delivered", w.delivered, w.sent],
                        ["Read", w.read, w.delivered || w.sent],
                        ["Replied", w.replied, w.read],
                      ]
                    : []
              }
            />
            <div className="cpn-tiles">
              {(e
                ? ([
                    ["Bounced", e.bounced, e.sent],
                    ["Spam reports", e.complained, e.sent],
                    ["Failed", e.failed, e.total],
                    ["Skipped", e.skipped, e.total],
                  ] as [string, number, number][])
                : w
                  ? ([
                      ["Failed", w.failed, w.total],
                      ["Skipped", w.skipped, w.total],
                      ["Waiting", w.pending, w.total],
                    ] as [string, number, number][])
                  : []
              ).map(([l, v, of]) => (
                <div className="cpn-tile" key={l}>
                  <span>{l}</span>
                  <b>{fmt(v)}</b>
                  <small>{pct(v, of)}</small>
                </div>
              ))}
            </div>
          </div>
          {e && e.tracked && e.sent > 0 && e.delivered === 0 && <p className="cpn-note">Delivered, opened and clicked fill in as your email provider reports them back.</p>}
        </section>
      )}

      {ready && <Activity people={p.people} channel={c.channel} />}
    </div>
  );
}

function ReachCard({ icon, label, value, sub, children }: { icon: IconName; label: string; value: string; sub: string; children: ReactNode }) {
  return (
    <div className="cpn-card cpd-reach-card">
      <div className="cpd-reach-head">
        <span className="cpd-ic">
          <Icon name={icon} size={15} />
        </span>
        {label}
      </div>
      <div className="cpd-big">
        <b>{value}</b>
        <span>{sub}</span>
      </div>
      <div className="cpd-bars">{children}</div>
    </div>
  );
}

function Bar({ label, value, of, tone }: { label: string; value: number; of: number; tone: "c1" | "c2" | "c3" }) {
  const w = of > 0 ? Math.min(100, (value / of) * 100) : 0;
  return (
    <div className="cpd-bar">
      <div className="cpd-bar-top">
        <span>{label}</span>
        <b>{fmt(value)}</b>
      </div>
      <div className="cpd-track">
        <i style={{ width: `${w}%`, background: `var(--cpn-${tone})` }} />
      </div>
    </div>
  );
}

function Funnel({ steps }: { steps: [string, number, number?][] }) {
  const top = steps[0]?.[1] || 1;
  return (
    <div className="cpn-funnel">
      {steps.map(([label, v, of]) => (
        <div className="cpn-fr" key={label} title={`${label}: ${fmt(v)}${of != null ? ` (${pct(v, of)})` : ""}`}>
          <span>{label}</span>
          <div className="tr">
            <i style={{ width: `${Math.min(100, (v / top) * 100)}%` }} />
          </div>
          <b>
            {fmt(v)}
            {of != null && <small>{pct(v, of)}</small>}
          </b>
        </div>
      ))}
    </div>
  );
}

/** Opens (or reads) per day, from the first day anyone opened to the last, up to 30 days. */
function Activity({ people, channel }: { people: DetailPerson[]; channel: "email" | "whatsapp" }) {
  const [hover, setHover] = useState<number | null>(null);
  const days = useMemo(() => {
    const seen = people.map((x) => x.seenAt).filter((x): x is string => Boolean(x));
    if (!seen.length) return [];
    const key = (iso: string) => {
      const d = new Date(iso);
      return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    };
    const counts = new Map<number, number>();
    for (const s of seen) counts.set(key(s), (counts.get(key(s)) ?? 0) + 1);
    const first = Math.min(...counts.keys());
    const last = Math.min(Math.max(...counts.keys()), first + 29 * 86_400_000);
    const out: { t: number; n: number }[] = [];
    for (let t = first; t <= last; ) {
      out.push({ t, n: counts.get(t) ?? 0 });
      const d = new Date(t);
      t = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime();
    }
    return out;
  }, [people]);
  if (days.length === 0) return null;
  const max = Math.max(...days.map((d) => d.n), 1);
  const verb = channel === "email" ? "Opens" : "Reads";
  const label = (t: number) => {
    const d = new Date(t);
    return `${d.getDate()} ${MONTHS[d.getMonth()]}`;
  };
  return (
    <section className="cpn-card">
      <div className="cpn-card-head">
        <h2>{verb} by day</h2>
        <span className="cpd-muted">{fmt(days.reduce((s, d) => s + d.n, 0))} people</span>
      </div>
      <div className="cpd-chart" role="img" aria-label={`${verb} by day: ${days.map((d) => `${label(d.t)} ${d.n}`).join(", ")}`} onMouseLeave={() => setHover(null)}>
        <div className="cpd-grid" aria-hidden>
          <span>{fmt(max)}</span>
          <span>{fmt(Math.round(max / 2))}</span>
          <span>0</span>
        </div>
        <div className="cpd-cols">
          {days.map((d, i) => (
            <div key={d.t} className={`cpd-col${hover === i ? " on" : ""}`} onMouseEnter={() => setHover(i)}>
              {hover === i && (
                <div className="cpd-tip">
                  <b>{fmt(d.n)}</b> {verb.toLowerCase()}
                  <br />
                  {label(d.t)}
                </div>
              )}
              <i style={{ height: `${(d.n / max) * 100}%` }} />
            </div>
          ))}
        </div>
        <div className="cpd-x" aria-hidden>
          <span>{label(days[0].t)}</span>
          {days.length > 2 && <span>{label(days[Math.floor(days.length / 2)].t)}</span>}
          {days.length > 1 && <span>{label(days[days.length - 1].t)}</span>}
        </div>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------
// Audience
// ---------------------------------------------------------------------------

const PER = 25;


function Audience(p: CampaignDetailProps & { ready: boolean }) {
  const { campaign: c, people, ready } = p;
  const [q, setQ] = useState("");
  const [only, setOnly] = useState<PersonResult | "">("");
  const [page, setPage] = useState(1);
  const email = c.channel === "email";
  const counts = useMemo(() => {
    const m = new Map<PersonResult, number>();
    for (const x of people) m.set(x.result, (m.get(x.result) ?? 0) + 1);
    return m;
  }, [people]);
  const term = q.trim().toLowerCase();
  const found = people.filter((x) => (!only || x.result === only) && (!term || x.contact.toLowerCase().includes(term) || (x.name ?? "").toLowerCase().includes(term)));
  const pages = Math.max(1, Math.ceil(found.length / PER));
  const cur = Math.min(page, pages);
  const shown = found.slice((cur - 1) * PER, cur * PER);
  const at = (iso: string | null) => (iso && ready ? `${dateOf(iso)} ${timeOf(iso)}` : "—");
  const order: PersonResult[] = email ? ["clicked", "opened", "delivered", "sent", "waiting", "bounced", "spam", "failed", "skipped"] : ["replied", "read", "delivered", "sent", "waiting", "failed", "skipped"];

  const download = () => downloadPeopleCsv(c.name, c.channel, found, "audience");

  return (
    <div className="cpd-stack">
      <section className="cpn-card cpd-who">
        <div className="cpd-who-main">
          <span className="cpd-eyebrow">Who it was for</span>
          <p>
            <b>{c.audience}</b>
          </p>
          <div className="cpd-chips">
            {p.chosen > 0 && <span>{fmt(p.chosen)} picked one by one</span>}
            {p.audienceTags.map((t) => (
              <span key={t}>
                <Icon name="check" size={11} /> {t}
              </span>
            ))}
            {p.excludedTags.map((t) => (
              <span key={t} className="ex">
                <Icon name="close" size={11} /> {t}
              </span>
            ))}
            {!p.chosen && !p.audienceTags.length && !p.excludedTags.length && <span>Everyone {email ? "subscribed" : "opted in"} (default target)</span>}
          </div>
        </div>
        <div className="cpd-who-stats">
          <div>
            <b>{fmt(people.length)}</b>
            <span>people</span>
          </div>
          <div>
            <b>{fmt(p.reach.reachable)}</b>
            <span>{email ? "subscribed" : "opted in"}</span>
          </div>
          <div>
            <b>{fmt(p.reach.database)}</b>
            <span>in database</span>
          </div>
        </div>
      </section>

      <section className="cpn-card">
        <div className="cpn-bar">
          <div className="cpn-chips">
            <button
              type="button"
              className={`cpn-chip${only === "" ? " on" : ""}`}
              onClick={() => {
                setOnly("");
                setPage(1);
              }}
            >
              All {fmt(people.length)}
            </button>
            {order
              .filter((k) => counts.get(k))
              .map((k) => (
                <button
                  key={k}
                  type="button"
                  className={`cpn-chip${only === k ? " on" : ""}`}
                  onClick={() => {
                    setOnly(only === k ? "" : k);
                    setPage(1);
                  }}
                >
                  {PERSON_RESULT[k].label} {fmt(counts.get(k) ?? 0)}
                </button>
              ))}
          </div>
          <span className="cpn-sp" />
          <div className="cpn-search">
            <Icon name="search" size={15} />
            <input
              value={q}
              onChange={(ev) => {
                setQ(ev.target.value);
                setPage(1);
              }}
              placeholder={email ? "Search name or email" : "Search name or number"}
              aria-label="Search people"
            />
          </div>
          <button type="button" className="btn btn-sm btn-secondary cpd-dl-btn" onClick={download} disabled={!found.length}>
            <Icon name="download" size={14} /> Download CSV
          </button>
        </div>

        <div className="cpn-tw">
          <table className="cpn-t cpd-people">
            <thead>
              <tr>
                <th>Name</th>
                <th>{email ? "Email" : "Phone"}</th>
                <th>Result</th>
                <th>Sent</th>
                <th>{email ? "Opened" : "Read"}</th>
                <th>{email ? "Clicked" : "Replied"}</th>
              </tr>
            </thead>
            <tbody>
              {shown.length ? (
                shown.map((x, i) => (
                  <tr key={`${x.contact}-${i}`}>
                    <td className="nm">
                      <b>{x.name || "—"}</b>
                    </td>
                    <td className="cpd-contact">{x.contact}</td>
                    <td>
                      <span className={`badge badge-${PERSON_RESULT[x.result].tone}`} title={x.error ?? undefined}>
                        {PERSON_RESULT[x.result].label}
                      </span>
                      {x.error && <small className="cpd-err">{x.error}</small>}
                    </td>
                    <td className="num mt">{at(x.sentAt)}</td>
                    <td className="num mt">{at(x.seenAt)}</td>
                    <td className="num mt">{at(x.clickedAt)}</td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={6}>
                    <div className="cpn-empty">
                      <b>{people.length ? "Nobody matches" : "No people yet"}</b>
                      {people.length ? "Try another search or result." : c.status === "draft" || c.status === "scheduled" ? "People are added when the campaign goes out." : "No per-person list was kept for this campaign."}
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
          <span>
            Showing {fmt(shown.length)} of {fmt(found.length)}
            {p.peopleCapped ? " (first 20,000)" : ""}
          </span>
          <span className="cpn-sp" />
          <span className="cpn-pages">
            <button type="button" disabled={cur <= 1} onClick={() => setPage(cur - 1)}>
              Previous
            </button>
            <button type="button" className="on" aria-current="page">
              {cur}
            </button>
            <button type="button" disabled={cur >= pages} onClick={() => setPage(cur + 1)}>
              Next
            </button>
          </span>
        </div>
      </section>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Billing
// ---------------------------------------------------------------------------

function Billing(p: CampaignDetailProps & { ready: boolean }) {
  const { campaign: c, billing: b, ready, creditsHref } = p;
  const used = b.charges.reduce((s, x) => s + x.credits, 0);
  const people = c.email?.total ?? c.wa?.total ?? 0;
  const unsent = c.status === "draft" || c.status === "scheduled";
  const allowance = b.allowance;
  const allowPct = allowance?.limit ? Math.min(100, (allowance.used / allowance.limit) * 100) : 0;

  return (
    <div className="cpd-stack">
      <section className="cpd-reach">
        <div className="cpn-card cpd-reach-card">
          <div className="cpd-reach-head">
            <span className="cpd-ic">
              <Icon name="ai" size={15} />
            </span>
            Credits used
          </div>
          <div className="cpd-big">
            <b>{fmt(used)}</b>
            <span>{unsent ? "nothing is charged until it goes out" : used ? `for ${b.charges.length === 1 ? "this send" : `${b.charges.length} sends`}` : "no credits were charged"}</span>
          </div>
        </div>
        <div className="cpn-card cpd-reach-card">
          <div className="cpd-reach-head">
            <span className="cpd-ic">
              <Icon name="users" size={15} />
            </span>
            Cost per person
          </div>
          <div className="cpd-big">
            <b>{used && people ? (used / people).toFixed(used / people < 1 ? 3 : 2) : "0"}</b>
            <span>credits for each of {fmt(people)} people</span>
          </div>
        </div>
        <div className="cpn-card cpd-reach-card">
          <div className="cpd-reach-head">
            <span className="cpd-ic">
              <Icon name="wallet" size={15} />
            </span>
            Your balance
          </div>
          <div className="cpd-big">
            <b>{fmt(b.balance)}</b>
            <span>credits left</span>
          </div>
          <Link href={creditsHref} className="btn btn-sm btn-secondary cpd-buy">
            <Icon name="plus" size={14} /> Buy credits
          </Link>
        </div>
      </section>

      <section className="cpn-card">
        <div className="cpn-card-head">
          <h2>Charges for this campaign</h2>
        </div>
        {b.charges.length ? (
          <div className="cpn-tw">
            <table className="cpn-t cpd-charges">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>What</th>
                  <th>Recorded</th>
                  <th className="r">Credits</th>
                </tr>
              </thead>
              <tbody>
                {b.charges.map((x, i) => (
                  <tr key={x.at + i}>
                    <td className="num mt">{ready ? `${dateOf(x.at)} ${timeOf(x.at)}` : ""}</td>
                    <td>{i === 0 ? `Sending the campaign (${c.channel === "email" ? "Email" : "WhatsApp"})` : "Sending again"}</td>
                    <td>
                      <span className={`badge badge-${x.exact ? "success" : "neutral"}`}>{x.exact ? "On this campaign" : "Matched by send time"}</span>
                    </td>
                    <td className="r">
                      <b>{fmt(x.credits)}</b>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td colSpan={3}>Total</td>
                  <td className="r">
                    <b>{fmt(used)}</b>
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        ) : (
          <div className="cpn-empty cpd-empty-sm">
            <b>{unsent ? "Nothing charged yet" : "No credits charged"}</b>
            {unsent ? "Credits are taken when the campaign goes out." : b.mode === "free" ? "Sending campaigns is free on your plan." : "We couldn't find a charge for this campaign."}
          </div>
        )}
      </section>

      <section className="cpd-two">
        <div className="cpn-card">
          <div className="cpn-card-head">
            <h2>Price of a campaign</h2>
          </div>
          <div className="cpd-price">
            <span className="cpd-ic lg">
              <Icon name={b.mode === "off" ? "lock" : "send"} size={18} />
            </span>
            <div>
              <b>{b.mode === "off" ? "Not in your plan" : b.mode === "free" ? "Free" : `${fmt(b.costNow)} credits`}</b>
              <span>{b.mode === "off" ? "Sending campaigns isn't included in your current plan." : b.mode === "free" ? "Sending an email or WhatsApp campaign doesn't use credits on your plan." : "Taken once each time an email or WhatsApp campaign is sent."}</span>
            </div>
          </div>
        </div>
        {allowance && (
          <div className="cpn-card">
            <div className="cpn-card-head">
              <h2>Marketing emails this period</h2>
            </div>
            <div className="cpd-allow">
              <div className="cpd-bar-top">
                <span>{allowance.limit ? `${fmt(allowance.used)} of ${fmt(allowance.limit)} used` : `${fmt(allowance.used)} sent`}</span>
                <b>{allowance.limit ? `${fmt(Math.max(0, allowance.limit - allowance.used))} left` : "No limit"}</b>
              </div>
              <div className="cpd-track lg">
                <i style={{ width: `${allowance.limit ? allowPct : 0}%`, background: allowPct > 90 ? "var(--color-danger)" : "var(--cpn-c2)" }} />
              </div>
              <span className="cpn-note">{allowance.limit ? "Your plan includes this many marketing emails. It resets with your plan." : "Your plan has no cap on marketing emails."}</span>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
