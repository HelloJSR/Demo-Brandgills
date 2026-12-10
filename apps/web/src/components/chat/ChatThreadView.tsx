"use client";

import { Fragment, useEffect, useOptimistic, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { DeadlineCountdown } from "@/components/campaigns/DeadlineCountdown";
import Image from "next/image";
import { usePathname, useRouter } from "next/navigation";
import { respondToChatOffer, deleteChatMessage, shareCampaignSnapshot, respondToInvitation, fundEscrow, previewSecureFunds } from "@/lib/actions/collaboration";
import { EscrowActionButton } from "@/components/collaboration/EscrowActionButton";
import { createClient } from "@/lib/supabase/client";
import { StageBadge } from "@/components/collaboration/StageBadge";
import { ChatLockedComposer } from "@/components/chat/ChatLockedComposer";
import { KickoffPanel } from "@/components/chat/KickoffPanel";
import { ChatOfferForm } from "@/components/chat/ChatOfferForm";
import { ChatCampaignInvite } from "@/components/chat/ChatCampaignInvite";
import type { InviteCampaignOption } from "@/lib/campaign-invite-data";
import { ChatComposer } from "@/components/chat/ChatComposer";
import { AudioMessagePlayer } from "@/components/chat/AudioMessagePlayer";
import { SendAgreementModal } from "@/components/chat/SendAgreementModal";
import { CampaignDetailsModal } from "@/components/chat/CampaignDetailsModal";
import { scheduleShort, visitLines } from "@/lib/campaign-schedule";
import { Icon } from "@/components/icons/Icon";
import { fmtDate, fmtRelativeTime } from "@/lib/format";
import { fmtCurrencyLocalized } from "@/lib/currency";
import { FOLLOWER_TIERS, EXECUTION_MODES } from "@brandgills/shared";
import type { ChatThreadDetail, ChatMessageRow } from "@/lib/chat-data";
import type { ChatContactState } from "@/lib/access";
import { UnlockButton } from "@/components/access/UnlockButton";
import { unlockChatContact } from "@/lib/actions/access";

const FOLLOWER_LABEL = Object.fromEntries(FOLLOWER_TIERS.map((t) => [t.value, t.label]));
const EXECUTION_LABEL = Object.fromEntries(EXECUTION_MODES.map((m) => [m.value, m.label]));
// Same closed-collaboration set the server actions (sendCollabMessage,
// sendChatFile, sendChatOffer) already reject writes against — locking the
// composer here is a UX nicety on top of that real enforcement, not a
// replacement for it.
const CLOSED_STAGES = new Set(["completion", "rating", "declined", "cancelled"]);
// The brand's payment is secured from here on (same list the server checks before opening the chat).
const FUNDED_STAGES = new Set(["escrow_funded", "content_creation", "content_submission", "review", "revision", "approval", "payment", "completion", "rating"]);
// No content clock before the work can start.
const BEFORE_PAYMENT_STAGES = new Set(["invitation", "application", "negotiation", "agreement", "scheduling"]);

export interface ReplyTarget {
  id: string;
  senderLabel: string;
  snippet: string;
}

/** A message this client added to the log before the server confirmed it —
 *  renders instantly with a "Sending…" footer instead of waiting out the
 *  full server-action + revalidation round trip. */
export type OptimisticChatMessageRow = ChatMessageRow & { pending?: boolean };

function snippetForRow(m: ChatMessageRow, mine: boolean): string {
  if (m.deletedAt) return "This message was deleted";
  if (m.type === "offer" && m.offer) return `Offer: ${m.offer.deliverables}`;
  if (m.type === "agreement") return "Collaboration Agreement";
  if (m.type === "file" && m.file) {
    if (m.file.type?.startsWith("audio/")) return "Voice message";
    if (m.file.type?.startsWith("image/")) return "Photo";
    return m.file.name;
  }
  return m.body ?? (mine ? "Your message" : "Message");
}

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

// After these stages the content deadline no longer matters.
const DUE_CLOSED_STAGES = new Set(["approval", "payment", "completion", "rating", "declined", "cancelled"]);

export function ChatThreadView({
  thread,
  viewerId,
  viewerName,
  viewerRole,
  country,
  currencySymbol,
  contactLock,
  inviteCampaigns,
}: {
  thread: ChatThreadDetail;
  viewerId: string;
  viewerName: string;
  viewerRole: "creator" | "brand";
  country: string | null;
  currencySymbol: string;
  /** Access Control: contact-detail hiding state for this chat. */
  contactLock?: ChatContactState;
  /** Brand only: its other live campaigns this creator can be invited to. */
  inviteCampaigns?: InviteCampaignOption[];
}) {
  const collabBasePath = viewerRole === "brand" ? "/brand/collaborations" : "/creator/collaborations";
  // Messages open only once the agreement carries both signatures; until then
  // the brand sends the agreement and both sides sign it (also enforced on the server).
  const agreementSigned = !!(thread.agreement?.signedBrandAt && thread.agreement?.signedCreatorAt);
  const iSigned = viewerRole === "brand" ? !!thread.agreement?.signedBrandAt : !!thread.agreement?.signedCreatorAt;
  const agreementSent = !!thread.agreement?.sentAt;
  const campaignHref = thread.campaignId ? (viewerRole === "brand" ? "/brand/campaigns" : `/creator/campaigns/${thread.campaignId}`) : null;
  const isClosed = CLOSED_STAGES.has(thread.stage);
  // Signed by both, but a paid deal's chat waits for the brand to secure the payment (barter opens on signing).
  const paymentPending = agreementSigned && !isClosed && Number(thread.amount ?? 0) > 0 && !FUNDED_STAGES.has(thread.stage);
  const chatOpen = agreementSigned && !paymentPending;
  // "Within N days of the visit / product": no countdown until that day is set.
  const waitingKickoff = !!thread.kickoff?.days && !thread.kickoff.dueAt;
  const payButton =
    paymentPending && viewerRole === "brand" ? (
      <EscrowActionButton
        action={fundEscrow.bind(null, thread.collaborationId)}
        review={previewSecureFunds.bind(null, thread.collaborationId)}
        label="Secure Payment & Open Chat"
        pendingLabel="Securing payment…"
        className="btn btn-gold btn-sm"
      />
    ) : null;
  const router = useRouter();
  const [panelOpen, setPanelOpen] = useState(true);
  // Phones: the profile / progress panel is a full-screen sheet opened from the header.
  const [sheetOpen, setSheetOpen] = useState(false);
  const pathname = usePathname();
  const listHref = pathname.replace(/\/chat\/.*$/, "/chat");
  const [replyTarget, setReplyTarget] = useState<ReplyTarget | null>(null);
  const [showSendAgreement, setShowSendAgreement] = useState(false);
  // The full campaign brief, opened from the campaign card, the top strip or the side panel.
  const [showCampaign, setShowCampaign] = useState(false);
  const [messages, addOptimisticMessage] = useOptimistic<OptimisticChatMessageRow[], OptimisticChatMessageRow>(
    thread.messages,
    (state, newMessage) => [...state, newMessage],
  );
  const bottomRef = useRef<HTMLDivElement>(null);

  // Jump to the newest message whenever the log grows — a new message sent
  // (including the optimistic one that appears instantly) or received via
  // revalidation. Instant, not smooth: a chat log should open already
  // scrolled to the bottom, not visibly animate there on every load.
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: "end" });
  }, [messages.length]);

  // Live updates: a new message, an edit to an offer's status, a
  // soft-delete, or the other party's read-receipt timestamp all land
  // here — router.refresh() re-runs the server component's data fetch
  // (getChatThreadDetail), so the same real query + RLS scoping that
  // rendered the page the first time is what refreshes it, instead of
  // hand-reconstructing a message row on the client from the raw payload.
  useEffect(() => {
    if (!thread.threadId) return;
    const supabase = createClient();
    const channel = supabase
      .channel(`chat-thread-${thread.threadId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "chat_messages", filter: `thread_id=eq.${thread.threadId}` }, () => router.refresh())
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "chat_threads", filter: `id=eq.${thread.threadId}` }, () => router.refresh())
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [thread.threadId, router]);

  // Step by step: the brand's offer, then the creator accepts, rejects or negotiates.
  // Only once the terms are accepted can the brand send the agreement (the server checks this too).
  const invitationOpen = thread.stage === "invitation";
  const counterOffered = invitationOpen && viewerRole === "brand" && messages.some((m) => m.type === "offer" && m.sender_id !== viewerId);
  const brandCanSendAgreement = viewerRole === "brand" && !invitationOpen;

  let lastDay = "";

  // The campaign this deal is about, pinned as the first card of the chat (like the
  // agreement card), so the creator sees what was offered without leaving the chat.
  const brief = thread.campaignBrief;
  const briefBarter = brief?.campaignType === "barter";
  const briefVisits = brief ? visitLines(brief.visitSlots ?? [], brief.schedule ?? null) : [];
  const briefDeliverables = brief ? (brief.contentRequirements?.length ? brief.contentRequirements.map((r) => r.format).join(", ") : brief.deliverablesSummary) : null;
  const campaignCard = brief && (
    <div className={`chat-bubble-row${viewerRole === "brand" ? " mine" : ""}`}>
      <div className="chat-bubble-wrap">
        <div className="campaign-details-card">
          <div className="campaign-details-header">
            <Icon name="campaigns" size={13} />
            <span>{viewerRole === "brand" ? "Campaign sent" : `Campaign from ${thread.otherPartyName}`}</span>
          </div>
          <div className="campaign-details-title">{brief.title}</div>
          <table className="campaign-details-table">
            <tbody>
              <tr>
                <th>{briefBarter ? "In exchange" : "Offer"}</th>
                <td>{briefBarter ? brief.barterOffer || "Product / service" : fmtCurrencyLocalized(thread.amount, country)}</td>
              </tr>
              <tr>
                <th>Deliverables</th>
                <td>{briefDeliverables || "—"}</td>
              </tr>
              <tr>
                <th>Dates</th>
                <td>{scheduleShort(brief.schedule ?? null) ?? (brief.startDate ? `From ${fmtDate(brief.startDate)}` : "Agreed with the brand")}</td>
              </tr>
              {brief.executionMode === "onsite" && (
                <tr>
                  <th>Visit</th>
                  <td>
                    {briefVisits.length ? (
                      <span className="cdm-visits">
                        {briefVisits.map((v) => (
                          <span key={v}>{v}</span>
                        ))}
                      </span>
                    ) : (
                      brief.visitTime || "To be scheduled"
                    )}
                  </td>
                </tr>
              )}
              <tr>
                <th>Deadline</th>
                <td>{thread.deadline ? fmtDate(thread.deadline) : brief.applicationDeadline ? fmtDate(brief.applicationDeadline) : "TBD"}</td>
              </tr>
            </tbody>
          </table>
          <button type="button" className="btn btn-gold btn-sm campaign-details-open" onClick={() => setShowCampaign(true)}>
            <Icon name="eye" size={13} /> View Campaign Details
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <>
      <div className="chat-thread">
        <div className="chat-thread-header">
          <Link href={listHref} className="chat-thread-back" aria-label="Back to chats">
            <Icon name="chevronLeft" size={22} />
          </Link>
          <button
            type="button"
            className="chat-thread-header-main"
            onClick={() => {
              setPanelOpen(true);
              setSheetOpen(true);
            }}
            aria-label={`${thread.otherPartyName} — deal details`}
          >
            <div className="avatar sz-36">
              {thread.otherPartyAvatarUrl ? <Image src={thread.otherPartyAvatarUrl} alt={thread.otherPartyName} fill sizes="36px" /> : <Icon name="creators" size={16} />}
            </div>
            <div>
              <div className="chat-thread-title">{thread.otherPartyName}</div>
              <div className="chat-online-status">
                <span className="chat-online-dot" /> {thread.campaignTitle ? thread.campaignTitle : "Online"}
              </div>
            </div>
          </button>
          <div className="chat-thread-header-actions">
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
              <b>{thread.campaignBrief?.campaignType === "barter" ? "Barter" : fmtCurrencyLocalized(thread.amount, country)}</b>
            </div>
            <div>
              <span>Deadline</span>
              <b>{thread.deadline ? fmtDate(thread.deadline) : "TBD"}</b>
            </div>
            {thread.deadline && paymentPending && (
              <div className="chat-due">
                <span>Content due in</span>
                <b>Starts after payment</b>
              </div>
            )}
            {thread.deadline && !DUE_CLOSED_STAGES.has(thread.stage) && !paymentPending && !BEFORE_PAYMENT_STAGES.has(thread.stage) && (
              <div className="chat-due">
                <span>Content due in</span>
                <b>
                  {waitingKickoff ? (thread.kickoff!.kind === "product" ? "Starts when received" : "Starts on the visit day") : <DeadlineCountdown to={thread.kickoff?.dueAt ?? thread.deadline} compact label="" endedLabel="Past due" />}
                </b>
              </div>
            )}
          </div>
          {brief ? (
            <button type="button" className="card-link chat-context-campaign-btn" onClick={() => setShowCampaign(true)}>
              View Campaign <Icon name="chevronRight" size={11} />
            </button>
          ) : (
            campaignHref && (
              <Link href={campaignHref} className="card-link">
                View Campaign <Icon name="chevronRight" size={11} />
              </Link>
            )
          )}
        </div>

        {chatOpen && !isClosed && thread.kickoff && (
          <KickoffPanel kickoff={thread.kickoff} stage={thread.stage} viewerRole={viewerRole} partnerName={thread.otherPartyName} collaborationId={thread.collaborationId} />
        )}

        <div className="chat-log">
          {campaignCard}
          {messages.length === 0 ? (
            <div className="text-sm text-muted" style={{ padding: "12px 0" }}>
              No messages yet — say hello to {thread.otherPartyName}.
            </div>
          ) : (
            messages.map((m, i) => {
              const mine = m.sender_id === viewerId;
              const dayLabel = dayLabelFor(m.created_at);
              const showDivider = dayLabel !== lastDay;
              lastDay = dayLabel;

              // Consecutive messages from the same sender (same day, no
              // system note between) sit closer together — a "burst" of
              // messages, like a real chat app, instead of every single
              // message carrying identical spacing. Each still keeps its
              // own time + tick footer (WhatsApp shows both on every
              // message, not just the last of a run).
              const prevM = messages[i - 1];
              const grouped = !showDivider && !!prevM && prevM.sender_id === m.sender_id && prevM.type !== "system" && m.type !== "system";

              if (m.type === "system") {
                return (
                  <Fragment key={m.id}>
                    {showDivider && <div className="chat-date-divider">{dayLabel}</div>}
                    <div className="chat-system-note-row">
                      <div className="chat-system-note">
                        <span className="chat-system-note-icon">
                          <Icon name="checkCircle" size={11} />
                        </span>
                        <span>{m.body}</span>
                      </div>
                    </div>
                  </Fragment>
                );
              }

              if (m.deletedAt) {
                return (
                  <Fragment key={m.id}>
                    {showDivider && <div className="chat-date-divider">{dayLabel}</div>}
                    <div className={`chat-bubble-row${mine ? " mine" : ""}${grouped ? " grouped" : ""}`} id={`msg-${m.id}`}>
                      <div>
                        <div className="chat-bubble-deleted">
                          <Icon name="clock" size={12} /> This message was deleted
                        </div>
                        <div className="chat-bubble-time">{fmtRelativeTime(m.created_at)}</div>
                      </div>
                    </div>
                  </Fragment>
                );
              }

              const messageActions = !m.pending && (
                <div className="chat-bubble-actions">
                  <button
                    type="button"
                    className="chat-bubble-action-btn"
                    title="Reply"
                    onClick={() => setReplyTarget({ id: m.id, senderLabel: mine ? "You" : thread.otherPartyName, snippet: snippetForRow(m, mine) })}
                  >
                    <Icon name="reply" size={13} />
                  </button>
                  {mine && (
                    <form action={deleteChatMessage.bind(null, m.id)}>
                      <button type="submit" className="chat-bubble-action-btn danger" title="Delete">
                        <Icon name="trash" size={13} />
                      </button>
                    </form>
                  )}
                </div>
              );

              const replyQuote = m.replyTo && (
                <button
                  type="button"
                  className="chat-reply-quote"
                  onClick={() => document.getElementById(`msg-${m.replyTo!.id}`)?.scrollIntoView({ behavior: "smooth", block: "center" })}
                >
                  <span className="chat-reply-quote-sender">{m.replyTo.senderLabel}</span>
                  <span className="chat-reply-quote-snippet">{m.replyTo.snippet}</span>
                </button>
              );

              const seen = mine && !m.pending && !!thread.otherPartyLastReadAt && m.created_at <= thread.otherPartyLastReadAt;
              const ticks = mine && (
                <span className={`chat-read-receipt${seen ? " seen" : ""}`} title={m.pending ? "Sending" : seen ? "Seen" : "Delivered"}>
                  {m.pending ? "✓" : "✓✓"}
                </span>
              );
              const timeContent = (
                <>
                  {!m.pending && fmtRelativeTime(m.created_at)}
                  {ticks}
                </>
              );
              // WhatsApp's own trick for a plain-text bubble: float:right so
              // the footer tucks against the last line of text (wrapping
              // the text around it) instead of sitting on its own caption
              // line below the bubble. Cards with block-level content
              // (offers, files, audio) have no text for it to hug, so they
              // get the plain non-floated caption instead.
              const timeFooter = <span className="chat-bubble-time-inline">{timeContent}</span>;
              const timeFooterBlock = <div className="chat-bubble-time">{timeContent}</div>;

              let body: ReactNode;
              let embedTimeInBody = false;
              if (m.type === "offer" && m.offer) {
                const o = m.offer;
                const respondable = o.status === "pending" && !mine;
                embedTimeInBody = true;
                body = (
                  <div className="chat-offer-card">
                    <div className="chat-offer-label">{mine ? "Your Offer" : "Offer Received"}</div>
                    <div className="chat-offer-rows">
                      <div>
                        <span>Budget</span>
                        <b>{fmtCurrencyLocalized(o.amount, country)}</b>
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
                    {timeFooterBlock}
                  </div>
                );
              } else if (m.type === "campaign_details" && m.campaignSnapshot) {
                const cs = m.campaignSnapshot;
                const perCreatorBudget = cs.budget != null ? Math.round(cs.budget / Math.max(1, cs.creatorSlots)) : null;
                embedTimeInBody = true;
                body = (
                  <div className="campaign-details-card">
                    <div className="campaign-details-header">
                      <Icon name="campaigns" size={13} />
                      <span>Campaign Details</span>
                    </div>
                    <div className="campaign-details-title">{cs.title}</div>
                    <table className="campaign-details-table">
                      <tbody>
                        <tr>
                          <th>Category</th>
                          <td>{cs.category || "—"}</td>
                        </tr>
                        <tr>
                          <th>Platforms</th>
                          <td>{cs.platforms.length ? cs.platforms.join(", ") : "—"}</td>
                        </tr>
                        <tr>
                          <th>Follower Tier</th>
                          <td>{cs.followerTier ? FOLLOWER_LABEL[cs.followerTier] ?? cs.followerTier : "Any"}</td>
                        </tr>
                        <tr>
                          <th>Execution Mode</th>
                          <td>{cs.executionMode ? EXECUTION_LABEL[cs.executionMode] ?? cs.executionMode : "—"}</td>
                        </tr>
                        <tr>
                          <th>Location</th>
                          <td>{cs.location || "—"}</td>
                        </tr>
                        <tr>
                          <th>Deliverables</th>
                          <td>
                            {cs.deliverablesSummary ? (
                              <div className="campaign-deliverables-list">
                                {cs.deliverablesSummary.split("; ").map((line, i) => {
                                  const match = line.match(/^(.+?) \((.+)\)$/);
                                  return (
                                    <div className="campaign-deliverable-item" key={i}>
                                      <b>{match ? match[1] : line}</b>
                                      {match && <span>{match[2]}</span>}
                                    </div>
                                  );
                                })}
                              </div>
                            ) : (
                              "—"
                            )}
                          </td>
                        </tr>
                        <tr>
                          <th>Total Budget</th>
                          <td>{fmtCurrencyLocalized(cs.budget, country)}</td>
                        </tr>
                        <tr>
                          <th>Per Creator</th>
                          <td>{perCreatorBudget != null ? fmtCurrencyLocalized(perCreatorBudget, country) : "—"}</td>
                        </tr>
                        <tr>
                          <th>Creator Slots</th>
                          <td>{cs.creatorSlots}</td>
                        </tr>
                        <tr>
                          <th>Deadline</th>
                          <td>{cs.applicationDeadline ? fmtDate(cs.applicationDeadline) : "TBD"}</td>
                        </tr>
                      </tbody>
                    </table>
                    {brief && (
                      <button type="button" className="btn btn-secondary btn-sm campaign-details-open" onClick={() => setShowCampaign(true)}>
                        <Icon name="eye" size={13} /> View Campaign Details
                      </button>
                    )}
                    {timeFooterBlock}
                  </div>
                );
              } else if (m.type === "agreement" && m.agreementId) {
                embedTimeInBody = true;
                const reviewHref = `${viewerRole === "brand" ? "/brand/agreements" : "/creator/agreements"}/${m.agreementId}`;
                body = (
                  <div className="chat-agreement-card">
                    <div className="chat-agreement-card-label">
                      <Icon name="agreement" size={13} /> Collaboration Agreement
                    </div>
                    <div className="chat-agreement-card-amount">{m.body}</div>
                    <Link href={reviewHref} className="btn btn-gold btn-sm">
                      Review &amp; Sign
                    </Link>
                    {timeFooterBlock}
                  </div>
                );
              } else if (m.type === "file" && m.file?.type?.startsWith("audio/")) {
                body = <AudioMessagePlayer src={m.file.url} mine={mine} />;
              } else if (m.type === "file" && m.file?.type?.startsWith("image/")) {
                body = (
                  <a href={m.file.url} target="_blank" rel="noreferrer" className="chat-image-message">
                    <Image src={m.file.url} alt={m.file.name} fill sizes="220px" style={{ objectFit: "cover" }} />
                  </a>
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
                    <a
                      href={m.file.url}
                      target="_blank"
                      rel="noreferrer"
                      className="icon-btn chat-file-message-download"
                      title="Download"
                      style={{ width: 30, height: 30 }}
                    >
                      <Icon name="download" size={14} />
                    </a>
                  </div>
                );
              } else {
                embedTimeInBody = true;
                body = (
                  <div className="chat-bubble">
                    {m.body}
                    {timeFooter}
                  </div>
                );
              }

              return (
                <Fragment key={m.id}>
                  {showDivider && <div className="chat-date-divider">{dayLabel}</div>}
                  <div className={`chat-bubble-row${mine ? " mine" : ""}${grouped ? " grouped" : ""}${m.pending ? " pending" : ""}`} id={`msg-${m.id}`}>
                    <div className="chat-bubble-wrap">
                      {messageActions}
                      {replyQuote}
                      {body}
                      {!embedTimeInBody && timeFooterBlock}
                    </div>
                  </div>
                </Fragment>
              );
            })
          )}
          <div ref={bottomRef} />
        </div>

        {isClosed ? (
          <div className="chat-closed-banner">
            <Icon name="lock" size={14} /> This collaboration is complete — the chat is now read-only.
          </div>
        ) : (
          <>
            {contactLock?.hidden && (
              <div className="chat-contact-lock">
                <Icon name="shield" size={14} />
                <span>
                  Phone numbers, e-mails, links and @handles are hidden in this chat to keep the deal protected on BrandGills.
                </span>
                {contactLock.canUnlock && (
                  <UnlockButton
                    action={unlockChatContact.bind(null, thread.collaborationId)}
                    credits={contactLock.credits}
                    label="Allow contact sharing"
                    what="contact sharing in this chat (for both of you)"
                    className="btn btn-secondary btn-sm"
                  />
                )}
              </div>
            )}
            <div className="chat-quick-actions-row">
              {chatOpen && thread.campaignBrief && (
                <form action={shareCampaignSnapshot.bind(null, thread.collaborationId)}>
                  <button type="submit" className="btn btn-secondary btn-sm">
                    <Icon name="campaigns" size={13} /> Share Campaign Details
                  </button>
                </form>
              )}
              {viewerRole === "creator" && invitationOpen && (
                <>
                  <form action={respondToInvitation.bind(null, thread.collaborationId, true)}>
                    <button type="submit" className="btn btn-gold btn-sm">
                      <Icon name="check" size={13} /> Accept
                    </button>
                  </form>
                  <form action={respondToInvitation.bind(null, thread.collaborationId, false)}>
                    <button type="submit" className="btn btn-secondary btn-sm">
                      <Icon name="close" size={13} /> Decline
                    </button>
                  </form>
                  <ChatOfferForm
                    collaborationId={thread.collaborationId}
                    currencySymbol={currencySymbol}
                    campaignBrief={thread.campaignBrief}
                    suggestedAmount={thread.amount}
                    suggestedDeadline={thread.deadline}
                    country={country}
                    label="Send Counter Offer"
                  />
                </>
              )}
              {counterOffered && (
                <ChatOfferForm
                  collaborationId={thread.collaborationId}
                  currencySymbol={currencySymbol}
                  campaignBrief={thread.campaignBrief}
                  suggestedAmount={thread.amount}
                  suggestedDeadline={thread.deadline}
                  country={country}
                  label="Send New Offer"
                />
              )}
              {viewerRole === "brand" && inviteCampaigns && inviteCampaigns.length > 0 && (
                <ChatCampaignInvite creatorId={thread.otherPartyId} creatorName={thread.otherPartyName} campaigns={inviteCampaigns} />
              )}
              {brandCanSendAgreement && (
                <button type="button" className={`btn btn-sm ${agreementSigned ? "btn-secondary" : "btn-gold"}`} onClick={() => setShowSendAgreement(true)}>
                  <Icon name="agreement" size={13} /> {agreementSent && !agreementSigned ? "Edit & Resend Agreement" : "Send Agreement"}
                </button>
              )}
            </div>

            {paymentPending && (
              <div className="chat-pay-card">
                <span className="chat-pay-card-ic">
                  <Icon name="shield" size={18} />
                </span>
                <div className="chat-pay-card-text">
                  <b>{viewerRole === "brand" ? "Secure the payment to open the chat" : `Waiting for ${thread.otherPartyName} to secure the payment`}</b>
                  <span>
                    {viewerRole === "brand"
                      ? `The agreement is signed. Pay the agreed ${fmtCurrencyLocalized(thread.amount, country)} to BrandGills: it is held safely and released to ${thread.otherPartyName} only after you approve the content. The chat opens as soon as it's done.`
                      : `The agreement is signed. ${thread.otherPartyName} now secures the agreed ${fmtCurrencyLocalized(thread.amount, country)} with BrandGills, and the chat opens as soon as it's done. You'll get a notification.`}
                  </span>
                </div>
                {payButton}
              </div>
            )}
            {paymentPending ? (
              <ChatLockedComposer
                viewerRole={viewerRole}
                partnerName={thread.otherPartyName}
                waitingForPayment
                payAction={payButton}
                status={
                  viewerRole === "brand"
                    ? "BrandGills holds the payment and releases it to the creator after you approve the content."
                    : "BrandGills holds the payment for you, so it's safe to start once the chat opens."
                }
              />
            ) : !agreementSigned ? (
              <ChatLockedComposer
                viewerRole={viewerRole}
                partnerName={thread.otherPartyName}
                status={
                  viewerRole === "brand"
                    ? !brandCanSendAgreement
                      ? counterOffered
                        ? `${thread.otherPartyName} sent a counter offer. Accept it, reject it or send a new offer. You can send the agreement once the terms are accepted.`
                        : `Waiting for ${thread.otherPartyName} to accept, reject or negotiate your offer. You can send the agreement once it is accepted.`
                      : !agreementSent
                      ? "You haven't sent the agreement yet — send it to get started."
                      : iSigned
                        ? "You've signed — waiting for the creator to sign."
                        : "The agreement has been sent — sign it too. Chat opens once you both have signed."
                    : invitationOpen
                      ? "Reply to this offer first: accept, decline or send a counter offer. The brand sends the agreement after you accept."
                      : !agreementSent
                      ? "The brand hasn't sent the agreement yet. You'll be able to sign it as soon as they do."
                      : iSigned
                        ? "You've signed — waiting for the brand to sign."
                        : "The brand has sent you the agreement — review and sign it to open the chat."
                }
                agreementHref={agreementSent && !iSigned && thread.agreement ? `/${viewerRole}/agreements/${thread.agreement.id}` : null}
                onSendAgreement={brandCanSendAgreement ? () => setShowSendAgreement(true) : undefined}
                sendLabel={agreementSent ? "Edit & Resend Agreement" : "Send Agreement"}
              />
            ) : (
              <ChatComposer
                collaborationId={thread.collaborationId}
                replyTarget={replyTarget}
                onClearReply={() => setReplyTarget(null)}
                viewerId={viewerId}
                addOptimisticMessage={addOptimisticMessage}
                partnerName={thread.otherPartyName}
                conversation={messages
                  .filter((m) => !m.pending)
                  .slice(-8)
                  .map((m) => `${m.sender_id === viewerId ? "You" : thread.otherPartyName}: ${snippetForRow(m, m.sender_id === viewerId).slice(0, 300)}`)
                  .join("\n")}
              />
            )}
          </>
        )}
      </div>

      {showSendAgreement && (
        <SendAgreementModal
          collaborationId={thread.collaborationId}
          brandName={viewerRole === "brand" ? viewerName : thread.otherPartyName}
          creatorName={viewerRole === "brand" ? thread.otherPartyName : viewerName}
          campaignTitle={thread.campaignTitle}
          campaignBrief={thread.campaignBrief}
          agreement={thread.agreement}
          deadline={thread.deadline}
          country={country}
          onClose={() => setShowSendAgreement(false)}
        />
      )}

      {showCampaign && brief && (
        <CampaignDetailsModal
          brief={brief}
          brandName={viewerRole === "brand" ? viewerName : thread.otherPartyName}
          amount={thread.amount}
          deadline={thread.deadline}
          country={country}
          onClose={() => setShowCampaign(false)}
        />
      )}

      {panelOpen ? (
      <div className={`chat-context-panel${sheetOpen ? " is-sheet" : ""}`}>
        <button
          type="button"
          className="chat-context-collapse-btn"
          onClick={() => {
            setPanelOpen(false);
            setSheetOpen(false);
          }}
          title="Minimize profile panel"
          aria-label="Minimize profile panel"
        >
          <Icon name="chevronRight" size={13} />
        </button>
        <div className="chat-context-banner" style={thread.campaignCoverUrl ? { backgroundImage: `url('${thread.campaignCoverUrl}')` } : undefined} />
        <div className="chat-context-body">
          <div className="chat-context-profile">
            <div className="avatar sz-64">
              {thread.otherPartyAvatarUrl ? <Image src={thread.otherPartyAvatarUrl} alt={thread.otherPartyName} fill sizes="64px" /> : <Icon name="creators" size={28} />}
            </div>
            <div className="chat-context-profile-name">
              {thread.otherPartyName} <Icon name="checkCircle" size={13} />
            </div>
            {thread.otherPartyCategory && <div className="text-xs text-muted">{thread.otherPartyCategory}</div>}
            <Link href={`${collabBasePath}/${thread.collaborationId}`} className="btn btn-secondary btn-sm chat-context-view-profile">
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
              <b style={{ marginLeft: "auto" }}>{thread.campaignBrief?.campaignType === "barter" ? "Barter" : fmtCurrencyLocalized(thread.amount, country)}</b>
            </div>
            <div className="chat-progress-step done">
              <span>Deadline</span>
              <b style={{ marginLeft: "auto" }}>{thread.deadline ? fmtDate(thread.deadline) : "TBD"}</b>
            </div>
          </div>

          {brief ? (
            <button
              type="button"
              className="btn btn-gold btn-sm chat-context-view-campaign"
              onClick={() => {
                setSheetOpen(false);
                setShowCampaign(true);
              }}
            >
              View Full Campaign <Icon name="eye" size={12} />
            </button>
          ) : (
            campaignHref && (
              <Link href={campaignHref} className="btn btn-gold btn-sm chat-context-view-campaign">
                View Full Campaign <Icon name="external" size={12} />
              </Link>
            )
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
        </div>
      </div>
      ) : (
        <button
          type="button"
          className="chat-context-collapsed"
          onClick={() => setPanelOpen(true)}
          title="Expand profile panel"
          aria-label="Expand profile panel"
        >
          <Icon name="chevronLeft" size={14} />
          <div className="avatar sz-28">
            {thread.otherPartyAvatarUrl ? <Image src={thread.otherPartyAvatarUrl} alt={thread.otherPartyName} fill sizes="28px" /> : <Icon name="creators" size={13} />}
          </div>
        </button>
      )}
    </>
  );
}
