"use client";

import Link from "next/link";
import { useEffect, useState, useTransition, type CSSProperties } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/icons/Icon";
import { Modal } from "@/components/ui/Modal";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { cancelWaCampaign, deleteWaCampaign } from "@/lib/actions/whatsapp";
import type { WaCampaign } from "@/lib/whatsapp/types";
import { CAMPAIGN_STATUS, CAMPAIGN_STATUS_TABS, fmtWhen, rate } from "@/components/whatsapp/status";
import { WaResendModal, WaSummaryModal, resendState } from "@/components/whatsapp/WaCampaignModals";
import { anchorFrom, useCloseOnOutside } from "@/components/whatsapp/popAnchor";

/** "12-Oct-26, 12:54" — short enough to keep the row on one line (the full date is in the tooltip). */
function fmtShort(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  const date = d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "2-digit" }).replace(/ /g, "-");
  return `${date}, ${d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}`;
}

/** "42" with "38%" underneath: the rate is what makes campaigns comparable. */
function RateCell({ n, of }: { n: number; of: number }) {
  return (
    <span className="wa-rate">
      <b>{n}</b>
      <small>{rate(n, of)}</small>
    </span>
  );
}

type SortKey = "name" | "status" | "audience" | "sent" | "delivered" | "read" | "clicks" | "replied" | "failed" | "created";

/** The table's columns: label and, for the sortable ones, what they sort by. */
const COLUMNS: { label: string; key?: SortKey }[] = [
  { label: "Campaign", key: "name" },
  { label: "Status", key: "status" },
  { label: "Audience", key: "audience" },
  { label: "Sent", key: "sent" },
  { label: "Delivered", key: "delivered" },
  { label: "Read", key: "read" },
  { label: "Clicks", key: "clicks" },
  { label: "Replied", key: "replied" },
  { label: "Failed", key: "failed" },
  { label: "Created", key: "created" },
  { label: "Actions" },
  { label: "" },
];

function sortValue(c: WaCampaign, key: SortKey): string | number {
  const s = c.stats;
  switch (key) {
    case "name":
      return c.name.toLowerCase();
    case "status":
      return CAMPAIGN_STATUS[c.status].label;
    case "audience":
      return s.total || c.total;
    case "clicks":
      return s.clickers;
    case "created":
      return new Date(c.created_at).getTime();
    default:
      return s[key];
  }
}

/** `base`: the campaigns address, built on the server so agencies get /agency/… links in the server HTML too. */
export function WaCampaigns({ campaigns, live, base: BASE }: { campaigns: WaCampaign[]; live: boolean; base: string }) {
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [tab, setTab] = useState<WaCampaign["status"] | "">("");
  const [menu, setMenu] = useState<string | null>(null);
  const [anchor, setAnchor] = useState<CSSProperties>({});
  const [resendFor, setResendFor] = useState<WaCampaign | null>(null);
  const [summaryFor, setSummaryFor] = useState<WaCampaign | null>(null);
  // "Campaign Summary" in the WhatsApp header opens this page with ?summary=1: every campaign at a glance.
  const [overview, setOverview] = useState(false);
  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.get("summary") !== "1") return;
    // Opened (and the ?summary=1 tidied away) once the page has settled.
    const t = window.setTimeout(() => {
      setOverview(true);
      url.searchParams.delete("summary");
      window.history.replaceState(null, "", url.toString());
    }, 0);
    return () => window.clearTimeout(t);
  }, []);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, startBusy] = useTransition();
  const [confirm, confirmNode] = useConfirm();

  // A running campaign keeps moving: refresh its numbers while this page is open.
  const anyRunning = campaigns.some((c) => c.status === "sending");
  useEffect(() => {
    if (!anyRunning) return;
    const t = window.setInterval(() => document.visibilityState === "visible" && router.refresh(), 10_000);
    return () => window.clearInterval(t);
  }, [anyRunning, router]);

  useCloseOnOutside(!!menu, () => setMenu(null));

  const flash = (res: { error?: string; success?: string } | undefined) => {
    if (res?.error) setNotice({ ok: false, text: res.error });
    else if (res?.success) setNotice({ ok: true, text: res.success });
    router.refresh();
  };

  async function cancel(c: WaCampaign) {
    setMenu(null);
    if (!(await confirm({ title: "Cancel campaign", message: `Cancel "${c.name}"? It will not be sent.`, confirmLabel: "Cancel campaign", cancelLabel: "Keep it", tone: "danger" }))) return;
    startBusy(async () => flash(await cancelWaCampaign(c.id)));
  }
  async function remove(c: WaCampaign) {
    setMenu(null);
    if (!(await confirm({ title: "Delete campaign", message: `Delete campaign "${c.name}"? This cannot be undone.`, confirmLabel: "Delete", tone: "danger" }))) return;
    startBusy(async () => flash(await deleteWaCampaign(c.id)));
  }

  const needle = search.trim().toLowerCase();
  const [sort, setSort] = useState<{ key: SortKey; desc: boolean }>({ key: "created", desc: true });
  const filtered = campaigns
    .filter((c) => (!tab || c.status === tab) && (!needle || c.name.toLowerCase().includes(needle)))
    .sort((a, b) => {
      const x = sortValue(a, sort.key);
      const y = sortValue(b, sort.key);
      const d = typeof x === "string" && typeof y === "string" ? x.localeCompare(y) : Number(x) - Number(y);
      return sort.desc ? -d : d;
    });
  // Numbers and dates start biggest / newest first; text starts A→Z.
  const sortBy = (key: SortKey) => setSort((s) => (s.key === key ? { key, desc: !s.desc } : { key, desc: key !== "name" && key !== "status" }));

  return (
    <div className="wa-page">
      {confirmNode}
      <div className="wa-card wa-card-flush wa-camps">
        <div className="wa-camps-bar">
          <label className="wa-camps-search">
            <Icon name="search" size={14} />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search campaigns…" aria-label="Search campaigns" />
            {search && (
              <button type="button" onClick={() => setSearch("")} aria-label="Clear search">
                <Icon name="close" size={11} />
              </button>
            )}
          </label>
          <span className="wa-camps-sp" />
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setOverview(true)} disabled={campaigns.length === 0}>
            <Icon name="reports" size={13} /> Overview
          </button>
          <Link href={`${BASE}/new`} className="btn btn-gold btn-sm">
            <Icon name="plus" size={13} /> New Campaign
          </Link>
        </div>
        <div className="wa-camps-tabs" role="tablist" aria-label="Filter by status">
          {CAMPAIGN_STATUS_TABS.map((t) => {
            const n = t.key ? campaigns.filter((c) => c.status === t.key).length : campaigns.length;
            return (
              <button key={t.key || "all"} type="button" role="tab" aria-selected={tab === t.key} className={tab === t.key ? "on" : ""} onClick={() => setTab(t.key)}>
                {t.label}
                {n > 0 && <span>{n}</span>}
              </button>
            );
          })}
        </div>

      {notice && <div className={`wa-notice ${notice.ok ? "ok" : "err"}`}>{notice.text}</div>}
      {!live && campaigns.length > 0 && <p className="wa-muted wa-small">Test mode: messages are saved as queued (shown as Pending) and go out once BrandGills&apos; WhatsApp line is connected.</p>}

        <div>
          <div className="wa-table-scroll">
            <table className="dtable wa-table wa-camps-table">
              <thead>
                <tr>
                  {COLUMNS.map((col, i) => {
                    if (!col.key) return <th key={i}>{col.label}</th>;
                    const on = sort.key === col.key;
                    return (
                      <th key={i} aria-sort={on ? (sort.desc ? "descending" : "ascending") : "none"}>
                        <button type="button" className={`wa-sort${on ? " on" : ""}`} onClick={() => sortBy(col.key!)} title={`Sort by ${col.label.toLowerCase()}`}>
                          {col.label}
                          <Icon name={on && !sort.desc ? "chevronUp" : "chevronDown"} size={11} />
                        </button>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {filtered.length === 0 && (
                  <tr className="wa-camps-none">
                    <td colSpan={COLUMNS.length}>
                      <div className="wa-need wa-camps-empty">
                        <Icon name="send" size={28} />
                        <b>{campaigns.length === 0 ? "No campaigns yet" : "No campaigns match this filter"}</b>
                        {campaigns.length === 0 && (
                          <p className="wa-muted">
                            Create one to send an approved message to your contacts. <Link href={`${BASE}/new`}>New Campaign</Link>
                          </p>
                        )}
                      </div>
                    </td>
                  </tr>
                )}
                {filtered.map((c) => {
                  const st = CAMPAIGN_STATUS[c.status];
                  const s = c.stats;
                  const resend = resendState(c);
                  const sentOnce = c.status === "sent" || c.status === "failed" || c.status === "sending";
                  return (
                    <tr key={c.id}>
                      <td>
                        <Link href={`${BASE}/${c.id}`} className="wa-campaign-name" title={`${c.name} · template ${c.templateName}`}>
                          {c.name}
                        </Link>
                        {c.status === "scheduled" && <span className="text-xs text-muted">Goes out {fmtShort(c.scheduled_at)}</span>}
                      </td>
                      <td>
                        <span className={`badge badge-${st.tone}`}>{st.label}</span>
                      </td>
                      <td>{s.total || c.total}</td>
                      <td>{s.sent}</td>
                      <td>
                        <RateCell n={s.delivered} of={s.sent} />
                      </td>
                      <td>
                        <RateCell n={s.read} of={s.delivered} />
                      </td>
                      <td title={s.clicks ? `${s.clicks} clicks by ${s.clickers} people` : "No button clicks yet"}>
                        <RateCell n={s.clickers} of={s.delivered} />
                      </td>
                      <td className={s.replied > 0 ? "wa-good" : undefined}>
                        <RateCell n={s.replied} of={s.delivered} />
                      </td>
                      <td className={s.failed > 0 ? "wa-bad" : undefined}>
                        {s.failed}
                        {s.skipped > 0 && (
                          <span className="text-xs text-muted" title="Opted out or frequency cap">
                            {" "}
                            +{s.skipped} skipped
                          </span>
                        )}
                      </td>
                      <td title={fmtWhen(c.created_at)}>{fmtShort(c.created_at)}</td>
                      <td>
                        <span className="wa-row-actions">
                          <button type="button" className={`btn btn-sm ${resend.enabled ? "wa-btn-resend" : "btn-secondary"}`} disabled={!resend.enabled} title={resend.why} onClick={() => setResendFor(c)}>
                            <Icon name="refresh" size={12} /> Resend{resend.enabled ? ` (${resend.count})` : ""}
                          </button>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            disabled={!sentOnce}
                            title={sentOnce ? "Every send and resend: how many went, were read, and failed" : "Available after the campaign is sent"}
                            onClick={() => setSummaryFor(c)}
                          >
                            <Icon name="reports" size={12} /> Summary
                          </button>
                        </span>
                      </td>
                      <td>
                        <span className="wa-menu-wrap">
                          <button type="button" className="icon-btn" onClick={(e) => {
                              setAnchor(anchorFrom(e.currentTarget, "right", 150));
                              setMenu(menu === c.id ? null : c.id);
                            }}
                            aria-label={`More actions for ${c.name}`} aria-expanded={menu === c.id}>
                            <Icon name="moreHoriz" size={15} />
                          </button>
                          {menu === c.id && (
                            <span className="wa-menu fixed" style={anchor}>
                              <Link href={`${BASE}/${c.id}`}>
                                <Icon name="eye" size={13} /> View
                              </Link>
                              {(c.status === "scheduled" || c.status === "sending") && (
                                <button type="button" disabled={busy} onClick={() => void cancel(c)}>
                                  <Icon name="close" size={13} /> Cancel
                                </button>
                              )}
                              {c.status !== "sending" && c.status !== "scheduled" && (
                                <button type="button" className="danger" disabled={busy} onClick={() => void remove(c)}>
                                  <Icon name="trash" size={13} /> Delete
                                </button>
                              )}
                            </span>
                          )}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {resendFor && (
        <WaResendModal
          campaign={resendFor}
          onClose={() => setResendFor(null)}
          onDone={(text) => {
            setResendFor(null);
            setNotice({ ok: true, text });
            router.refresh();
          }}
        />
      )}
      {summaryFor && <WaSummaryModal campaign={summaryFor} onClose={() => setSummaryFor(null)} />}
      {overview && <CampaignsOverview campaigns={campaigns} onClose={() => setOverview(false)} onOpen={(c) => { setOverview(false); setSummaryFor(c); }} />}
    </div>
  );
}

/** "Campaign Summary": every campaign at a glance — totals, rates, status counts and the best performers. */
function CampaignsOverview({ campaigns, onClose, onOpen }: { campaigns: WaCampaign[]; onClose: () => void; onOpen: (c: WaCampaign) => void }) {
  const sum = (k: keyof WaCampaign["stats"]) => campaigns.reduce((a, c) => a + (Number(c.stats[k]) || 0), 0);
  const audience = campaigns.reduce((a, c) => a + (c.stats.total || c.total), 0);
  const sent = sum("sent");
  const delivered = sum("delivered");
  const read = sum("read");
  const replied = sum("replied");
  const failed = sum("failed");
  const clickers = sum("clickers");
  const tiles: [string, number, string][] = [
    ["Campaigns", campaigns.length, `${campaigns.filter((c) => c.status === "sent").length} completed`],
    ["Audience", audience, "people targeted"],
    ["Sent", sent, rate(sent, audience) + " of audience"],
    ["Delivered", delivered, rate(delivered, sent) + " of sent"],
    ["Read", read, rate(read, delivered) + " of delivered"],
    ["Replied", replied, rate(replied, delivered) + " of delivered"],
    ["Clicked", clickers, rate(clickers, delivered) + " of delivered"],
    ["Failed", failed, rate(failed, sent + failed) + " of attempts"],
  ];
  const ranked = campaigns
    .filter((c) => c.stats.delivered > 0)
    .map((c) => ({ c, readPct: c.stats.read / c.stats.delivered }))
    .sort((a, b) => b.readPct - a.readPct)
    .slice(0, 5);
  return (
    <Modal open onClose={onClose} title="Campaign summary" wide>
      <div className="wa-ov-tiles">
        {tiles.map(([l, n, sub]) => (
          <div key={l} className={`wa-ov-tile${l === "Failed" && n > 0 ? " bad" : l === "Replied" && n > 0 ? " good" : ""}`}>
            <small>{l}</small>
            <b>{n.toLocaleString("en-IN")}</b>
            <span>{sub}</span>
          </div>
        ))}
      </div>
      <div className="wa-ov-funnel" aria-label="Sent to replied">
        {[
          ["Sent", sent],
          ["Delivered", delivered],
          ["Read", read],
          ["Replied", replied],
        ].map(([l, n]) => (
          <div key={l as string} className="wa-ov-step">
            <span>{l}</span>
            <span className="wa-ov-track">
              <i style={{ width: `${sent ? Math.max(2, ((n as number) / sent) * 100) : 0}%` }} />
            </span>
            <b>{(n as number).toLocaleString("en-IN")}</b>
          </div>
        ))}
      </div>
      {ranked.length > 0 && (
        <>
          <h4 className="wa-ov-h">Best read rate</h4>
          <div className="wa-ov-list">
            {ranked.map(({ c, readPct }) => (
              <button key={c.id} type="button" onClick={() => onOpen(c)}>
                <span className="wa-ov-name">{c.name}</span>
                <span className="wa-muted">{c.stats.delivered} delivered</span>
                <b>{Math.round(readPct * 100)}% read</b>
              </button>
            ))}
          </div>
        </>
      )}
    </Modal>
  );
}
