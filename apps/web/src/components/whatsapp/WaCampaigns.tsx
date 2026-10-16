"use client";

import Link from "next/link";
import { useEffect, useState, useTransition, type CSSProperties } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/icons/Icon";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { cancelWaCampaign, deleteWaCampaign } from "@/lib/actions/whatsapp";
import type { WaCampaign } from "@/lib/whatsapp/types";
import { CAMPAIGN_STATUS, CAMPAIGN_STATUS_TABS, fmtWhen, rate } from "@/components/whatsapp/status";
import { WaResendModal, WaSummaryModal, resendState } from "@/components/whatsapp/WaCampaignModals";
import { anchorFrom, useCloseOnOutside } from "@/components/whatsapp/popAnchor";

const BASE = "/brand/marketing/whatsapp/campaigns";

/** "42" with "38%" underneath: the rate is what makes campaigns comparable. */
function RateCell({ n, of }: { n: number; of: number }) {
  return (
    <span className="wa-rate">
      <b>{n}</b>
      <small>{rate(n, of)}</small>
    </span>
  );
}

export function WaCampaigns({ campaigns, live }: { campaigns: WaCampaign[]; live: boolean }) {
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [tab, setTab] = useState<WaCampaign["status"] | "">("");
  const [menu, setMenu] = useState<string | null>(null);
  const [anchor, setAnchor] = useState<CSSProperties>({});
  const [resendFor, setResendFor] = useState<WaCampaign | null>(null);
  const [summaryFor, setSummaryFor] = useState<WaCampaign | null>(null);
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
  const filtered = campaigns.filter((c) => (!tab || c.status === tab) && (!needle || c.name.toLowerCase().includes(needle)));

  return (
    <div className="wa-page">
      {confirmNode}
      <div className="wa-toolbar">
        <label className="wa-search">
          <Icon name="search" size={14} />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search campaigns…" aria-label="Search campaigns" />
        </label>
        <Link href={`${BASE}/new`} className="btn btn-gold">
          <Icon name="plus" size={13} /> New Campaign
        </Link>
      </div>

      <div className="wa-pills-row">
        {CAMPAIGN_STATUS_TABS.map((t) => (
          <button key={t.key || "all"} type="button" className={`wa-pill-btn${tab === t.key ? " on" : ""}`} onClick={() => setTab(t.key)}>
            {t.label}
            {t.key ? ` (${campaigns.filter((c) => c.status === t.key).length})` : ` (${campaigns.length})`}
          </button>
        ))}
      </div>

      {notice && <div className={`wa-notice ${notice.ok ? "ok" : "err"}`}>{notice.text}</div>}
      {!live && campaigns.length > 0 && <p className="wa-muted wa-small">Test mode: messages are saved as queued (shown as Pending) and go out once BrandGills&apos; WhatsApp line is connected.</p>}

      {filtered.length === 0 ? (
        <div className="wa-card wa-need">
          <Icon name="send" size={32} />
          <b>{campaigns.length === 0 ? "No campaigns yet" : "No campaigns match this filter"}</b>
          {campaigns.length === 0 && <p className="wa-muted">Create one to broadcast an approved template to your contacts.</p>}
        </div>
      ) : (
        <div className="wa-card wa-card-flush">
          <div className="wa-table-scroll">
            <table className="dtable wa-table">
              <thead>
                <tr>
                  {["Campaign", "Status", "Audience", "Sent", "Delivered", "Read", "Clicks", "Replied", "Failed", "Created", "Actions", ""].map((h, i) => (
                    <th key={i}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filtered.map((c) => {
                  const st = CAMPAIGN_STATUS[c.status];
                  const s = c.stats;
                  const resend = resendState(c);
                  const sentOnce = c.status === "sent" || c.status === "failed" || c.status === "sending";
                  return (
                    <tr key={c.id}>
                      <td>
                        <Link href={`${BASE}/${c.id}`} className="wa-campaign-name">
                          {c.name}
                        </Link>
                        <span className="text-xs text-muted">{c.status === "scheduled" ? `Goes out ${fmtWhen(c.scheduled_at)}` : c.templateName}</span>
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
                      <td>
                        <RateCell n={s.replied} of={s.delivered} />
                      </td>
                      <td>
                        {s.failed}
                        {s.skipped > 0 && (
                          <span className="text-xs text-muted" title="Opted out or frequency cap">
                            {" "}
                            +{s.skipped} skipped
                          </span>
                        )}
                      </td>
                      <td>{fmtWhen(c.created_at)}</td>
                      <td>
                        <span className="wa-row-actions">
                          <button type="button" className="btn btn-secondary btn-sm" disabled={!resend.enabled} title={resend.why} onClick={() => setResendFor(c)}>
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
      )}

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
    </div>
  );
}
