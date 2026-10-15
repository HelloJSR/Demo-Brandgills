"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/icons/Icon";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { cancelEmailCampaign, deleteEmailCampaign, sendRemainingEmails } from "@/lib/actions/email-suite";
import { CAMPAIGN_STATUS, MESSAGE_STATUS, audienceLabel, type EmailCampaign, type EmailMessage } from "@/lib/email-suite/types";
import { EmailPreview } from "@/components/email/EmailFields";
import { fmtWhen } from "@/components/whatsapp/status";

export function EmailCampaignDetail({ campaign, messages, base, live, brandName, sender }: { campaign: EmailCampaign; messages: EmailMessage[]; base: string; live: boolean; brandName: string; sender: string }) {
  const router = useRouter();
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, startBusy] = useTransition();
  const [confirm, confirmNode] = useConfirm();
  const [filter, setFilter] = useState<"" | EmailMessage["status"]>("");

  const count = (s: EmailMessage["status"]) => messages.filter((m) => m.status === s).length;
  const queued = count("queued");
  const failed = count("failed");
  const firstError = messages.find((m) => m.status === "failed" && m.error)?.error;
  const st = CAMPAIGN_STATUS[campaign.status];
  const stats = [
    { label: "Recipients", value: campaign.total || messages.length },
    { label: "Sent", value: count("sent") },
    { label: "Queued", value: queued },
    { label: "Failed", value: failed },
    { label: "Skipped", value: count("skipped") },
  ];
  const shown = messages.filter((m) => !filter || m.status === filter).slice(0, 500);

  const flash = (res: { error?: string; success?: string } | undefined) => {
    setNotice(res?.error ? { ok: false, text: res.error } : { ok: true, text: res?.success ?? "Done." });
    router.refresh();
  };

  async function cancel() {
    if (!(await confirm({ title: "Cancel campaign", message: "The emails still waiting will not be sent.", confirmLabel: "Cancel campaign", cancelLabel: "Keep it", tone: "danger" }))) return;
    startBusy(async () => flash(await cancelEmailCampaign(campaign.id)));
  }
  async function remove() {
    if (!(await confirm({ title: "Delete campaign", message: `Delete “${campaign.name}” and its email log? This cannot be undone.`, confirmLabel: "Delete", tone: "danger" }))) return;
    startBusy(async () => {
      const res = await deleteEmailCampaign(campaign.id);
      if (res?.error) return flash(res);
      router.push(`${base}/campaigns`);
    });
  }

  return (
    <div className="wa-page">
      {confirmNode}
      <div className="wa-toolbar">
        <Link href={`${base}/campaigns`} className="wa-viewall">
          ← Back to Campaigns
        </Link>
        <span className="wa-toolbar-actions">
          {campaign.status === "draft" && (
            <Link href={`${base}/campaigns/new?edit=${campaign.id}`} className="btn btn-secondary">
              <Icon name="edit" size={13} /> Edit draft
            </Link>
          )}
          {(campaign.status === "draft" || campaign.status === "queued" || campaign.status === "failed") && (
            <button type="button" className="btn btn-gold" disabled={busy || (!live && campaign.status !== "draft")} title={!live && campaign.status !== "draft" ? "Available once BrandGills' email provider is connected" : undefined} onClick={() => startBusy(async () => flash(await sendRemainingEmails(campaign.id)))}>
              <Icon name="send" size={13} /> {busy ? "Working…" : campaign.status === "draft" ? "Send campaign" : campaign.status === "failed" ? "Try again" : `Send remaining${queued ? ` (${queued.toLocaleString("en-IN")})` : ""}`}
            </button>
          )}
          {campaign.status === "queued" && (
            <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => void cancel()}>
              <Icon name="close" size={13} /> Cancel
            </button>
          )}
          <button type="button" className="btn btn-secondary wa-danger" disabled={busy} onClick={() => void remove()}>
            <Icon name="trash" size={13} /> Delete
          </button>
        </span>
      </div>

      {notice && <div className={`wa-notice ${notice.ok ? "ok" : "err"}`}>{notice.text}</div>}
      {campaign.status === "failed" && firstError && <div className="wa-notice err">Why it failed: {firstError}</div>}
      {campaign.status === "queued" && !live && <p className="wa-muted wa-small">Test mode: the emails are saved as queued and go out once BrandGills&apos; email provider is connected.</p>}

      <section className="wa-card">
        <div className="wa-card-head">
          <h3>{campaign.name}</h3>
          <span className={`badge badge-${st.tone}`}>{st.label}</span>
        </div>
        <ul className="wa-facts">
          <li>
            <span>Subject</span>
            <b>{campaign.subject}</b>
          </li>
          <li>
            <span>Audience</span>
            <b>{audienceLabel(campaign.audience)}</b>
          </li>
          <li>
            <span>Created</span>
            <b>
              {fmtWhen(campaign.created_at)}
              {campaign.createdByName ? ` by ${campaign.createdByName}` : ""}
            </b>
          </li>
          {campaign.sent_at && (
            <li>
              <span>Finished</span>
              <b>{fmtWhen(campaign.sent_at)}</b>
            </li>
          )}
        </ul>
        <div className="wa-stats em-detail-stats">
          {stats.map((s) => (
            <div className="wa-stat" key={s.label}>
              <small>{s.label}</small>
              <b>{s.value.toLocaleString("en-IN")}</b>
            </div>
          ))}
        </div>
      </section>

      <div className="wa-grid-2">
        <section className="wa-card">
          <h3>What it looks like</h3>
          <EmailPreview subject={campaign.subject} body={campaign.body} brandName={brandName} sender={sender} />
        </section>

        <section className="wa-card wa-card-flush">
          <div className="wa-card-head em-pad">
            <h3>Recipients</h3>
            <select value={filter} onChange={(e) => setFilter(e.target.value as "" | EmailMessage["status"])} aria-label="Filter recipients by status">
              <option value="">All</option>
              {(["sent", "queued", "failed", "skipped"] as const).map((s) => (
                <option key={s} value={s}>
                  {MESSAGE_STATUS[s].label} ({count(s)})
                </option>
              ))}
            </select>
          </div>
          {shown.length === 0 ? (
            <p className="wa-empty-line em-pad">{messages.length === 0 ? "Recipients appear here once the campaign is sent." : "No recipients with this status."}</p>
          ) : (
            <div className="wa-table-scroll tall">
              <table className="dtable wa-table">
                <thead>
                  <tr>
                    <th>Person</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map((m) => {
                    const ms = MESSAGE_STATUS[m.status];
                    return (
                      <tr key={m.id}>
                        <td>
                          <b>{m.to_name || m.to_email}</b>
                          {m.to_name && <span className="text-xs text-muted">{m.to_email}</span>}
                        </td>
                        <td>
                          <span className={`badge badge-${ms.tone}`} title={m.error ?? undefined}>
                            {ms.label}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
