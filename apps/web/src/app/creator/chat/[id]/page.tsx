import { notFound } from "next/navigation";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { getChatThreadDetail } from "@/lib/chat-data";
import { respondToChatOffer } from "@/lib/actions/collaboration";
import { StageBadge } from "@/components/collaboration/StageBadge";
import { ChatComposer } from "@/components/chat/ChatComposer";
import { ChatOfferForm } from "@/components/chat/ChatOfferForm";
import { Icon } from "@/components/icons/Icon";
import { initialsOf, fmtDate, fmtRelativeTime } from "@/lib/format";
import { fmtCurrencyLocalized, currencyForCountry } from "@/lib/currency";

const OFFER_STATUS_LABEL: Record<string, string> = {
  pending: "Awaiting response",
  accepted: "Accepted",
  rejected: "Declined",
  superseded: "Replaced by a newer offer",
};

export default async function CreatorChatThreadPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const profile = await getCurrentProfile();
  const thread = await getChatThreadDetail(id, profile.id);
  if (!thread) notFound();
  const currency = currencyForCountry(profile.country);

  return (
    <>
    <div className="chat-thread">
      <div className="chat-thread-header">
        <div className="chat-thread-header-main">
          <div className="avatar sz-36">{initialsOf(thread.brandName)}</div>
          <div>
            <div className="chat-thread-title">{thread.brandName}</div>
            {thread.campaignTitle && <div className="chat-thread-sub">{thread.campaignTitle}</div>}
          </div>
        </div>
        <StageBadge stage={thread.stage} />
      </div>

      <div className="chat-context-strip">
        <div>
          <span>Agreed Value</span>
          <b>{fmtCurrencyLocalized(thread.amount, profile.country)}</b>
        </div>
        <div>
          <span>Deadline</span>
          <b>{thread.deadline ? fmtDate(thread.deadline) : "TBD"}</b>
        </div>
      </div>

      <div className="chat-log">
        {thread.messages.length === 0 ? (
          <div className="text-sm text-muted" style={{ padding: "12px 0" }}>
            No messages yet — say hello to {thread.brandName}.
          </div>
        ) : (
          thread.messages.map((m) => {
            const mine = m.sender_id === profile.id;
            if (m.type === "offer" && m.offer) {
              const o = m.offer;
              const respondable = o.status === "pending" && !mine;
              return (
                <div className={`chat-bubble-row${mine ? " mine" : ""}`} key={m.id}>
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
                  <div className="chat-bubble-time">{fmtRelativeTime(m.created_at)}</div>
                </div>
              );
            }
            return (
              <div className={`chat-bubble-row${mine ? " mine" : ""}`} key={m.id}>
                <div>
                  <div className="chat-bubble">{m.body}</div>
                  <div className="chat-bubble-time">{fmtRelativeTime(m.created_at)}</div>
                </div>
              </div>
            );
          })
        )}
      </div>

      <ChatOfferForm collaborationId={thread.collaborationId} currencySymbol={currency.symbol} />
      <ChatComposer collaborationId={thread.collaborationId} />
    </div>

      <div className="chat-context-panel">
        <div className="chat-context-profile">
          <div className="avatar sz-64">{initialsOf(thread.brandName)}</div>
          <div className="chat-context-profile-name">{thread.brandName}</div>
          {thread.brandCategory && <div className="text-xs text-muted">{thread.brandCategory}</div>}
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
      </div>
    </>
  );
}
