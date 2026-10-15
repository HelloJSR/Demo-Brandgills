"use client";

import Link from "next/link";
import { useState, useTransition, type CSSProperties } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/icons/Icon";
import { FilterBar } from "@/components/ui/FilterBar";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { cancelEmailCampaign, deleteEmailCampaign } from "@/lib/actions/email-suite";
import { CAMPAIGN_STATUS, CAMPAIGN_STATUS_TABS, audienceLabel, type EmailCampaign, type EmailCampaignStatus } from "@/lib/email-suite/types";
import { fmtWhen } from "@/components/whatsapp/status";
import { anchorFrom, useCloseOnOutside } from "@/components/whatsapp/popAnchor";

export function EmailCampaigns({ campaigns, base }: { campaigns: EmailCampaign[]; base: string }) {
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [tab, setTab] = useState<EmailCampaignStatus | "">("");
  const [menu, setMenu] = useState<string | null>(null);
  const [anchor, setAnchor] = useState<CSSProperties>({});
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, startBusy] = useTransition();
  const [confirm, confirmNode] = useConfirm();

  useCloseOnOutside(!!menu, () => setMenu(null));

  const flash = (res: { error?: string; success?: string } | undefined) => {
    setNotice(res?.error ? { ok: false, text: res.error } : { ok: true, text: res?.success ?? "Done." });
    router.refresh();
  };

  async function cancel(c: EmailCampaign) {
    setMenu(null);
    if (!(await confirm({ title: "Cancel campaign", message: `Cancel “${c.name}”? The emails still waiting will not be sent.`, confirmLabel: "Cancel campaign", cancelLabel: "Keep it", tone: "danger" }))) return;
    startBusy(async () => flash(await cancelEmailCampaign(c.id)));
  }
  async function remove(c: EmailCampaign) {
    setMenu(null);
    if (!(await confirm({ title: "Delete campaign", message: `Delete “${c.name}” and its email log? This cannot be undone.`, confirmLabel: "Delete", tone: "danger" }))) return;
    startBusy(async () => flash(await deleteEmailCampaign(c.id)));
  }

  const needle = search.trim().toLowerCase();
  const filtered = campaigns.filter((c) => (!tab || c.status === tab) && (!needle || c.name.toLowerCase().includes(needle) || c.subject.toLowerCase().includes(needle)));

  return (
    <div className="wa-page">
      {confirmNode}
      <FilterBar
        search={search}
        onSearch={setSearch}
        placeholder="Search campaigns…"
        ariaLabel="Search campaigns"
        actions={
          <Link href={`${base}/campaigns/new`} className="btn btn-gold">
            <Icon name="plus" size={13} /> New Campaign
          </Link>
        }
        tabs={CAMPAIGN_STATUS_TABS.map((t) => ({ key: t.key, label: t.label, count: t.key ? campaigns.filter((c) => c.status === t.key).length : campaigns.length }))}
        tab={tab}
        onTab={setTab}
      />

      {notice && <div className={`wa-notice ${notice.ok ? "ok" : "err"}`}>{notice.text}</div>}

      {filtered.length === 0 ? (
        <div className="wa-card wa-need">
          <Icon name="send" size={32} />
          <b>{campaigns.length === 0 ? "No campaigns yet" : "No campaigns match this filter"}</b>
          {campaigns.length === 0 && <p className="wa-muted">Write an email once and send it to your whole audience, or just one tagged group.</p>}
        </div>
      ) : (
        <div className="wa-card wa-card-flush">
          <div className="wa-table-scroll">
            <table className="dtable wa-table">
              <thead>
                <tr>
                  {["Campaign", "Status", "Audience", "Recipients", "Sent", "Failed", "Created", ""].map((h, i) => (
                    <th key={i}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filtered.map((c) => {
                  const st = CAMPAIGN_STATUS[c.status];
                  return (
                    <tr key={c.id}>
                      <td>
                        <Link href={`${base}/campaigns/${c.id}`} className="wa-campaign-name">
                          {c.name}
                        </Link>
                        <span className="text-xs text-muted">{c.subject}</span>
                      </td>
                      <td>
                        <span className={`badge badge-${st.tone}`}>{st.label}</span>
                      </td>
                      <td>{audienceLabel(c.audience)}</td>
                      <td>{c.total ? c.total.toLocaleString("en-IN") : "—"}</td>
                      <td>{c.sent_count.toLocaleString("en-IN")}</td>
                      <td>{c.failed_count.toLocaleString("en-IN")}</td>
                      <td>{fmtWhen(c.created_at)}</td>
                      <td>
                        <span className="wa-menu-wrap">
                          <button
                            type="button"
                            className="icon-btn"
                            onClick={(e) => {
                              setAnchor(anchorFrom(e.currentTarget, "right", 150));
                              setMenu(menu === c.id ? null : c.id);
                            }}
                            aria-label={`More actions for ${c.name}`}
                            aria-expanded={menu === c.id}
                          >
                            <Icon name="moreHoriz" size={15} />
                          </button>
                          {menu === c.id && (
                            <span className="wa-menu fixed" style={anchor}>
                              <Link href={`${base}/campaigns/${c.id}`}>
                                <Icon name="eye" size={13} /> View
                              </Link>
                              {c.status === "draft" && (
                                <Link href={`${base}/campaigns/new?edit=${c.id}`}>
                                  <Icon name="edit" size={13} /> Edit draft
                                </Link>
                              )}
                              {c.status === "queued" && (
                                <button type="button" disabled={busy} onClick={() => void cancel(c)}>
                                  <Icon name="close" size={13} /> Cancel
                                </button>
                              )}
                              <button type="button" className="danger" disabled={busy} onClick={() => void remove(c)}>
                                <Icon name="trash" size={13} /> Delete
                              </button>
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
    </div>
  );
}
