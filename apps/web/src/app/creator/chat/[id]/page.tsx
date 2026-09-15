import { Fragment, type ReactNode } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { getChatThreadDetail } from "@/lib/chat-data";
import { respondToChatOffer } from "@/lib/actions/collaboration";
import { StageBadge } from "@/components/collaboration/StageBadge";
import { ChatComposer } from "@/components/chat/ChatComposer";
import { ChatOfferForm } from "@/components/chat/ChatOfferForm";
import { ChatFileForm } from "@/components/chat/ChatFileForm";
import { Icon } from "@/components/icons/Icon";
import { initialsOf, fmtDate, fmtRelativeTime } from "@/lib/format";
import { fmtCurrencyLocalized, currencyForCountry } from "@/lib/currency";

const OFFER_STATUS_LABEL: Record<string, string> = {
  pending: "Awaiting response",
  accepted: "Accepted",
  rejected: "Declined",
  superseded: "Replaced by a newer offer",
};

function fmtFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function dayLabelFor(iso: string): string {
  const d = new Date(iso);
  const dateStr = d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
  return d.toDateString() === new Date().toDateString() ? `Today, ${dateStr}` : dateStr;
}

export default async function CreatorChatThreadPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const profile = await getCurrentProfile();
  const thread = await getChatThreadDetail(id, profile.id);
  if (!thread) notFound();
  const currency = currencyForCountry(profile.country);

  let lastDay = "";

  return (
    <>
    <div className="chat-thread">
      <div className="chat-thread-header">
        <div className="chat-thread-header-main">
          <div className="avatar sz-36">{initialsOf(thread.brandName)}</div>
          <div>
            <div className="chat-thread-title">{thread.brandName}</div>
            <div className="chat-online-status">
              <span className="chat-online-dot" /> Online
            </div>
          </div>
        </div>
        <div className="chat-thread-header-actions">
          <button type="button" className="icon-btn" title="Video call">
            <Icon name="video" size={15} />
          </button>
          <button type="button" className="icon-btn" title="Voice call">
            <Icon name="phone" size={15} />
          </button>
          <button type="button" className="icon-btn" title="More">
            <Icon name="moreHoriz" size={15} />
          </button>
          <StageBadge stage={thread.stage} />
        </div>
      </div>

      <div className="chat-context-strip">
        <div className="chat-context-strip-fields">
          <div>
            <span>Agreed Value</span>
            <b>{fmtCurrencyLocalized(thread.amount, profile.country)}</b>
          </div>
          <div>
            <span>Deadline</span>
            <b>{thread.deadline ? fmtDate(thread.deadline) : "TBD"}</b>
          </div>
        </div>
        {thread.campaignId && (
          <Link href={`/creator/campaigns/${thread.campaignId}`} className="card-link">
            View Campaign <Icon name="chevronRight" size={11} />
          </Link>
        )}
      </div>

      <div className="chat-log">
        {thread.messages.length === 0 ? (
          <div className="text-sm text-muted" style={{ padding: "12px 0" }}>
            No messages yet — say hello to {thread.brandName}.
          </div>
        ) : (
          thread.messages.map((m) => {
            const mine = m.sender_id === profile.id;
            const dayLabel = dayLabelFor(m.created_at);
            const showDivider = dayLabel !== lastDay;
            lastDay = dayLabel;

            let body: ReactNode;
            if (m.type === "offer" && m.offer) {
              const o = m.offer;
              const respondable = o.status === "pending" && !mine;
              body = (
                <div className="chat-offer-card">
                  <div className="chat-offer-label">{mine ? "Your Offer" : "Offer Received"}</div>
                  <div className="chat-offer-rows">
                    <div>
                      <span>Budget</span>
                      <b>{fmtCurrencyLocalized(o.amount, profile.country)}</b>
                    </div>
                    <div>
                      <span>Deliverables</span>
                      <b>{o.deliverables}</b>
                    </div>
                    <div>
                      <span>Deadline</span>
                      <b>{o.deadline ? fmtDate(o.deadline) : "TBD"}</b>
                    </div>
                  </div>
                  {respondable ? (
                    <div className="chat-offer-actions">
                      <form action={respondToChatOffer.bind(null, m.id, "reject")}>
                        <button className="btn btn-secondary btn-sm" type="submit">
                          Reject
                        </button>
                      </form>
                      <form action={respondToChatOffer.bind(null, m.id, "accept")}>
                        <button className="btn btn-gold btn-sm" type="submit">
                          Accept
                        </button>
                      </form>
                    </div>
                  ) : (
                    <div className={`chat-offer-status ${o.status}`}>{OFFER_STATUS_LABEL[o.status]}</div>
                  )}
                </div>
              );
            } else if (m.type === "file" && m.file) {
              body = (
                <div className="chat-file-message">
                  <span className="chat-file-message-icon">
                    <Icon name="paperclip" size={16} />
                  </span>
                  <div className="chat-file-message-body">
                    <div className="chat-file-message-name">{m.file.name}</div>
                    <div className="chat-file-message-size">{fmtFileSize(m.file.size)}</div>
                  </div>
                  <a href={m.file.url} target="_blank" rel="noreferrer" className="icon-btn chat-file-message-download" title="Download" style={{ width: 30, height: 30 }}>
                    <Icon name="download" size={14} />
                  </a>
                </div>
              );
            } else {
              body = <div className="chat-bubble">{m.body}</div>;
            }

            return (
              <Fragment key={m.id}>
                {showDivider && <div className="chat-date-divider">{dayLabel}</div>}
                <div className={`chat-bubble-row${mine ? " mine" : ""}`}>
                  {!mine && <div className="avatar sz-28">{initialsOf(thread.brandName)}</div>}
                  <div>
                    {body}
                    <div className="chat-bubble-time">
                      {fmtRelativeTime(m.created_at)}
                      {mine && (
                        <span className="chat-read-receipt" title="Sent">
                          ✓✓
                        </span>
                      )}
                    </div>
                  </div>
                  {mine && <div className="avatar sz-28">{initialsOf(profile.full_name || profile.username || "Me")}</div>}
                </div>
              </Fragment>
            );
          })
        )}
      </div>

      <div className="chat-quick-actions-row">
        <ChatOfferForm collaborationId={thread.collaborationId} currencySymbol={currency.symbol} />
        <ChatFileForm collaborationId={thread.collaborationId} />
        <button type="button" className="btn btn-secondary btn-sm" disabled title="Coming soon">
          <Icon name="calendar" size={13} /> Schedule Call
        </button>
        <button type="button" className="btn btn-secondary btn-sm" disabled title="Coming soon">
          <Icon name="refresh" size={13} /> Request Revision
        </button>
      </div>

      <ChatComposer collaborationId={thread.collaborationId} />
    </div>

      <div className="chat-context-panel">
        <div
          className="chat-context-banner"
          style={thread.campaignCoverUrl ? { backgroundImage: `url('${thread.campaignCoverUrl}')` } : undefined}
        />
        <div className="chat-context-body">
          <div className="chat-context-profile">
            <div className="avatar sz-64">{initialsOf(thread.brandName)}</div>
            <div className="chat-context-profile-name">
              {thread.brandName} <Icon name="checkCircle" size={13} />
            </div>
            {thread.brandCategory && <div className="text-xs text-muted">{thread.brandCategory}</div>}
            <Link href={`/creator/collaborations/${thread.collaborationId}`} className="btn btn-secondary btn-sm chat-context-view-profile">
              View Profile
            </Link>
          </div>

          <div className="card-header" style={{ padding: 0, marginBottom: 10 }}>
            <h3 style={{ fontSize: 12.5 }}>Campaign Progress</h3>
          </div>
          <div className="chat-progress-list mb-16">
            {thread.progressSteps.map((s) => (
              <div className={`chat-progress-step${s.done ? " done" : ""}`} key={s.label}>
                <span className="chat-progress-dot">
                  <Icon name="check" size={9} />
                </span>
                <span>{s.label}</span>
              </div>
            ))}
          </div>

          <div className="card-header" style={{ padding: 0, marginBottom: 10 }}>
            <h3 style={{ fontSize: 12.5 }}>Campaign Details</h3>
          </div>
          <div className="chat-progress-list mb-16">
            <div className="chat-progress-step done">
              <span>Agreed Value</span>
              <b style={{ marginLeft: "auto" }}>{fmtCurrencyLocalized(thread.amount, profile.country)}</b>
            </div>
            <div className="chat-progress-step done">
              <span>Deadline</span>
              <b style={{ marginLeft: "auto" }}>{thread.deadline ? fmtDate(thread.deadline) : "TBD"}</b>
            </div>
          </div>

          {thread.campaignId && (
            <Link href={`/creator/campaigns/${thread.campaignId}`} className="btn btn-gold btn-sm chat-context-view-campaign">
              View Full Campaign <Icon name="external" size={12} />
            </Link>
          )}

          <div className="card-header" style={{ padding: 0, marginBottom: 6 }}>
            <h3 style={{ fontSize: 12.5 }}>Shared Files ({thread.sharedFiles.length})</h3>
          </div>
          {thread.sharedFiles.length === 0 ? (
            <div className="text-xs text-muted">No files shared yet.</div>
          ) : (
            thread.sharedFiles.map((f, i) => (
              <a href={f.url} target="_blank" rel="noreferrer" className="chat-file-row" key={i}>
                <Icon name="paperclip" size={13} />
                <div className="chat-file-meta">
                  <div className="chat-file-name">{f.label}</div>
                  <div className="chat-file-date">{f.sourceLabel}</div>
                </div>
              </a>
            ))
          )}

          <div className="card-header" style={{ padding: 0, marginTop: 18, marginBottom: 6 }}>
            <h3 style={{ fontSize: 12.5 }}>Quick Actions</h3>
          </div>
          <div className="chat-quick-actions-panel">
            <button type="button" className="btn btn-secondary btn-sm" disabled title="Coming soon">
              <Icon name="video" size={13} /> Video Call
            </button>
            <button type="button" className="btn btn-secondary btn-sm" disabled title="Coming soon">
              <Icon name="phone" size={13} /> Audio Call
            </button>
          </div>
        </div>
      </div>
    </>
  );
}
