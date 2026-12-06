import Link from "next/link";
import { CREATOR_REQUESTS_LINK } from "@/lib/notification-links";
import { Icon } from "@/components/icons/Icon";
import { StageBadge } from "./StageBadge";
import { StageTimeline } from "./StageTimeline";
import { ActivityTimeline } from "./ActivityTimeline";
import { EscrowActionButton } from "./EscrowActionButton";
import { SubmissionLinkButton } from "./SubmissionLinkButton";
import { CancelCollabForm } from "./CancelCollabForm";
import { DeliverableAttachments } from "./DeliverableAttachments";
import { DeadlineCountdown } from "@/components/campaigns/DeadlineCountdown";
import { respondToInvitation, fundEscrow, previewSecureFunds, releasePayout } from "@/lib/actions/collaboration";
import { fmtCurrencyLocalized } from "@/lib/currency";
import { fmtDate } from "@/lib/format";
import { parseDeliverableTypes } from "@/lib/deliverables";
import type { CollabStage } from "@brandgills/shared";
import type { CollabDetail } from "@/lib/collaboration-data";

// Before the payment is secured either side can cancel; after it only the creator can ask BrandGills (mirrors the server actions).
const CANCELLABLE_STAGES = new Set<CollabStage>(["agreement", "scheduling"]);
const CANCEL_REQUEST_STAGES = new Set<CollabStage>(["escrow_funded", "content_creation", "content_submission", "review", "revision"]);

// The content clock runs only from the brand's payment until the content is approved.
const CLOCK_STAGES = new Set<CollabStage>(["escrow_funded", "content_creation", "content_submission", "review", "revision"]);
const BEFORE_PAYMENT = new Set<CollabStage>(["invitation", "application", "negotiation", "agreement", "scheduling"]);

export function CollaborationDetail({
  collab,
  viewerId,
  viewerRole,
  currencyCountry,
}: {
  collab: CollabDetail;
  viewerId: string;
  viewerRole: "creator" | "brand";
  currencyCountry: string | null;
  /** Platform fees: passed by the pages but never shown here (they show at checkout and on withdrawal only). */
  feePct?: number;
  brandFeePct?: number;
}) {
  const isBrand = viewerRole === "brand";
  const otherParty = isBrand
    ? collab.creator?.full_name || collab.creator?.username || "Creator"
    : collab.brand?.business_name || collab.brand?.full_name || "Brand";

  const amount = Number(collab.amount ?? 0);
  const paid = amount > 0;
  const stage = collab.stage as CollabStage;
  const paymentLabel = !paid
    ? "Barter: no payment"
    : BEFORE_PAYMENT.has(stage)
      ? isBrand
        ? "Awaiting your payment"
        : "Awaiting the brand's payment"
      : stage === "payment" || stage === "completion" || stage === "rating"
        ? "Released"
        : stage === "cancelled" || stage === "declined"
          ? "Cancelled"
          : "Secured by BrandGills";

  const myRating = collab.reviews.find((r) => r.reviewer_id === viewerId);
  const theirRating = collab.reviews.find((r) => r.reviewer_id !== viewerId);

  const iSigned = isBrand ? !!collab.agreement?.signed_brand_at : !!collab.agreement?.signed_creator_at;
  const theySigned = isBrand ? !!collab.agreement?.signed_creator_at : !!collab.agreement?.signed_brand_at;

  const basePath = isBrand ? "/brand/collaborations" : "/creator/collaborations";

  const expectedDeliverableTypes = parseDeliverableTypes(collab.agreement?.deliverables_text ?? null);
  const submittedDeliverableTypes = new Set(collab.deliverables.map((d) => d.type));
  const pendingDeliverableTypes = expectedDeliverableTypes.filter((t) => !submittedDeliverableTypes.has(t));

  return (
    <div>
      <div className="breadcrumb">
        {!isBrand && collab.stage === "invitation" ? (
          <Link className="bc-link" href={CREATOR_REQUESTS_LINK}>
            Requests
          </Link>
        ) : (
          <Link className="bc-link" href={basePath}>
            Collaborations
          </Link>
        )}
        <Icon name="chevronRight" size={11} />
        <span>{otherParty}</span>
      </div>

      <div className="card mb-16">
        <div className="flex justify-between items-center" style={{ flexWrap: "wrap", gap: 12 }}>
          <div>
            <h2 style={{ marginBottom: 4 }}>{otherParty}</h2>
            <div className="text-sm text-muted">
              {collab.campaign ? (
                <>
                  Campaign:{" "}
                  <Link href={`/${isBrand ? "brand" : "creator"}/campaigns/${collab.campaign.id}`} className="collab-camp-link">
                    {collab.campaign.title}
                  </Link>
                  {" · "}
                </>
              ) : null}
              {collab.platform || "No platform set"}
              {collab.deadline ? ` · Due ${fmtDate(collab.deadline)}` : ""}
            </div>
          </div>
          <div className="collab-head-right">
            {collab.deadline && CLOCK_STAGES.has(stage) && (
              <div className="collab-due">
                <span>Content due in</span>
                <DeadlineCountdown to={collab.deadline} endedLabel="Past due" />
              </div>
            )}
            {collab.deadline && paid && BEFORE_PAYMENT.has(stage) && stage !== "invitation" && (
              <div className="collab-due">
                <span>Content due in</span>
                <span className="collab-due-wait">Starts after the payment</span>
              </div>
            )}
            <StageBadge stage={collab.stage} />
            {collab.campaign && (
              <Link href={`/${isBrand ? "brand" : "creator"}/campaigns/${collab.campaign.id}`} className="btn btn-secondary btn-sm">
                <Icon name="eye" size={13} /> View campaign
              </Link>
            )}
            <Link
              href={`/${viewerRole}/support?collab=${collab.id}&category=dispute&subject=${encodeURIComponent(isBrand ? `Refund / dispute: ${otherParty}` : `Problem with ${otherParty}`)}`}
              className="btn btn-secondary btn-sm collab-report"
            >
              <Icon name="flag" size={13} /> {isBrand ? "Refund or dispute" : "Report a problem"}
            </Link>
          </div>
        </div>
        <div className="mt-16">
          <StageTimeline stage={collab.stage} paid={paid} />
        </div>
      </div>

      <div className="escrow-strip">
        <div>
          <span>{paid ? "Offer Amount" : "Collaboration"}</span>
          <b>{paid ? fmtCurrencyLocalized(amount, currencyCountry) : "Barter"}</b>
        </div>
        <div>
          <span>Payment</span>
          <b>{paymentLabel}</b>
        </div>
        <div>
          <span>Content Deadline</span>
          <b>{collab.deadline ? fmtDate(collab.deadline) : "To be agreed"}</b>
        </div>
      </div>

      <div className="grid grid-12 gap-16 mb-16">
        <div className="col-span-8">
          <div className="card mb-16">
            <div className="card-header">
              <h3>Next Step</h3>
            </div>
            <StageActions
              collab={collab}
              isBrand={isBrand}
              basePath={basePath}
              iSigned={iSigned}
              theySigned={theySigned}
              myRating={myRating}
            />
            {CANCELLABLE_STAGES.has(stage) && <CancelCollabForm collaborationId={collab.id} mode={isBrand ? "brand" : "creator"} otherParty={otherParty} />}
            {!isBrand && CANCEL_REQUEST_STAGES.has(stage) && <CancelCollabForm collaborationId={collab.id} mode="request" otherParty={otherParty} />}
          </div>

          {collab.agreement && (
            <div className="card mb-16">
              <div className="card-header">
                <h3>Agreement</h3>
                <span className={`badge badge-${collab.agreement.status === "signed" ? "success" : "warning"}`}>
                  {collab.agreement.status === "signed" ? "Signed" : "Pending signature"}
                </span>
              </div>
              <div className="grid grid-2 gap-16">
                <div>
                  <div className="text-xs text-muted mb-4">Deliverables</div>
                  <div className="text-sm">{collab.agreement.deliverables_text || "Not specified"}</div>
                </div>
                <div>
                  <div className="text-xs text-muted mb-4">Payment Terms</div>
                  <div className="text-sm">{collab.agreement.payment_terms || "Not specified"}</div>
                </div>
                <div>
                  <div className="text-xs text-muted mb-4">Usage Rights</div>
                  <div className="text-sm">{collab.agreement.usage_rights || "Not specified"}</div>
                </div>
                <div>
                  <div className="text-xs text-muted mb-4">Signatures</div>
                  <div className="text-sm">
                    Brand: {collab.agreement.signed_brand_at ? `Signed ${fmtDate(collab.agreement.signed_brand_at)}` : "Pending"}
                    <br />
                    Creator: {collab.agreement.signed_creator_at ? `Signed ${fmtDate(collab.agreement.signed_creator_at)}` : "Pending"}
                  </div>
                </div>
              </div>
            </div>
          )}

          {(collab.deliverables.length > 0 || pendingDeliverableTypes.length > 0) && (
            <div className="card">
              <div className="card-header">
                <h3>Deliverables</h3>
              </div>
              {collab.deliverables.map((d) => (
                <div className="partner-row" key={d.id}>
                  <div style={{ minWidth: 0 }}>
                    <div className="pr-id">{d.type}</div>
                    <div className="pr-name">{d.submission_url ? <SubmissionLinkButton url={d.submission_url} /> : "—"}</div>
                    <DeliverableAttachments files={d.attachments} />
                    {d.creator_notes && <div className="text-xs text-muted mt-8">Note: {d.creator_notes}</div>}
                    {d.feedback && <div className="text-xs text-muted mt-8">Feedback: {d.feedback}</div>}
                  </div>
                  <span className={`badge badge-${d.status === "approved" ? "success" : d.status === "revision_requested" ? "warning" : "info"}`}>
                    {d.status.replace("_", " ")}
                  </span>
                </div>
              ))}
              {pendingDeliverableTypes.map((type) => (
                <div className="partner-row" key={type}>
                  <div style={{ minWidth: 0 }}>
                    <div className="pr-id">{type}</div>
                    <div className="pr-name text-muted">
                      {isBrand ? `${otherParty} hasn't submitted this deliverable yet.` : "Not submitted yet."}
                    </div>
                  </div>
                  <span className="badge badge-neutral">not submitted</span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="col-span-4">
          <ActivityTimeline
            collab={collab}
            brandName={collab.brand?.business_name || collab.brand?.full_name || "Brand"}
            creatorName={collab.creator?.full_name || collab.creator?.username || "Creator"}
            viewerRole={viewerRole}
          />
          {theirRating && (
            <div className="card mt-16">
              <div className="card-header">
                <h3>Their Rating of You</h3>
              </div>
              <div className="flex items-center gap-8">
                <span style={{ fontSize: 22, fontWeight: 700 }}>{theirRating.rating}</span>
                <Icon name="star" size={16} />
              </div>
              {theirRating.comment && <p className="text-sm text-muted mt-8">{theirRating.comment}</p>}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function StageActions({
  collab,
  isBrand,
  basePath,
  iSigned,
  theySigned,
  myRating,
}: {
  collab: CollabDetail;
  isBrand: boolean;
  basePath: string;
  iSigned: boolean;
  theySigned: boolean;
  myRating?: { rating: number; comment: string | null };
}) {
  // A barter carries no money: the funding and payout steps only move the deal on.
  const noMoney = !(Number(collab.amount ?? 0) > 0);
  const stage: CollabStage = collab.stage;

  if (stage === "declined") return <p className="text-sm text-muted">This invitation was declined.</p>;
  if (stage === "cancelled") return <p className="text-sm text-muted">This collaboration was cancelled.</p>;

  if (stage === "invitation") {
    if (!isBrand) {
      return (
        <div className="flex gap-10">
          <form action={respondToInvitation.bind(null, collab.id, true)}>
            <button className="btn btn-gold" type="submit">
              Accept Invitation
            </button>
          </form>
          <form action={respondToInvitation.bind(null, collab.id, false)}>
            <button className="btn btn-secondary" type="submit">
              Decline
            </button>
          </form>
          <Link href={`/creator/chat/${collab.id}`} className="btn btn-secondary">
            Send Counter Offer
          </Link>
        </div>
      );
    }
    return <p className="text-sm text-muted">Waiting for the creator to accept, reject or negotiate your offer. You can send the agreement once it is accepted.</p>;
  }

  if (stage === "agreement") {
    if (iSigned) return <p className="text-sm text-muted">You&apos;ve signed — waiting for the other party to sign.</p>;
    // The creator can't review/sign anything until the brand has actually
    // sent it (edited the terms, signed their own side, then sent via
    // chat) — before that the agreement is still a draft only the brand
    // can see.
    if (!isBrand && !collab.agreement?.sent_at) {
      return <p className="text-sm text-muted">Waiting for the brand to send the agreement for your review.</p>;
    }
    return (
      <div>
        <p className="text-sm text-muted mb-12">Review the agreement terms, then sign to move forward.</p>
        {collab.agreement && (
          <Link href={`${basePath}/agreements/${collab.agreement.id}`} className="btn btn-gold">
            {theySigned ? "Sign & Finalize Agreement" : "Review & Sign Agreement"}
          </Link>
        )}
      </div>
    );
  }

  if (stage === "scheduling") {
    if (isBrand) {
      return (
        <div>
          <p className="text-sm text-muted mb-12">
            {noMoney
              ? "This is a barter: there is nothing to secure. Let the creator start when you're ready to give the product or service."
              : "Secure the funds so the creator can start work — they are held securely until you approve the content. If this campaign's budget is already secured, this collaboration is paid from it and nothing more is deducted from your wallet."}
          </p>
          <EscrowActionButton action={fundEscrow.bind(null, collab.id)} review={noMoney ? undefined : previewSecureFunds.bind(null, collab.id)} label={noMoney ? "Let the Creator Start" : "Secure Funds"} pendingLabel={noMoney ? "Starting…" : "Funding…"} />
        </div>
      );
    }
    return <p className="text-sm text-muted">{noMoney ? "Waiting for the brand to let you start." : "Waiting for the brand to secure the funds before you start."}</p>;
  }

  if (stage === "escrow_funded") {
    if (!isBrand) {
      return (
        <Link href={`${basePath}/${collab.id}/submit`} className="btn btn-gold">
          Submit Deliverable
        </Link>
      );
    }
    return <p className="text-sm text-muted">Funds are secured — waiting for the creator to submit content.</p>;
  }

  if (stage === "content_submission" || stage === "review") {
    if (isBrand) {
      return (
        <Link href={`${basePath}/${collab.id}/review`} className="btn btn-gold">
          Review Submission
        </Link>
      );
    }
    // One deliverable being approved doesn't mean there's nothing left to
    // do — with 3 required and only 1 submitted so far, the creator still
    // owes the other 2 and shouldn't be told to just sit and wait.
    const expectedTypes = parseDeliverableTypes(collab.agreement?.deliverables_text ?? null);
    const submittedTypes = new Set(collab.deliverables.map((d) => d.type));
    const pendingTypes = expectedTypes.filter((t) => !submittedTypes.has(t));
    if (pendingTypes.length > 0) {
      return (
        <div>
          <p className="text-sm text-muted mb-12">
            {submittedTypes.size > 0
              ? `Still owed: ${pendingTypes.join(", ")} — submit the rest to keep this collaboration moving.`
              : "Submit your content for review."}
          </p>
          <Link href={`${basePath}/${collab.id}/submit`} className="btn btn-gold">
            Submit Deliverable
          </Link>
        </div>
      );
    }
    return <p className="text-sm text-muted">Your submission is with the brand for review.</p>;
  }

  if (stage === "revision") {
    if (!isBrand) {
      return (
        <div>
          <p className="text-sm text-muted mb-12">The brand asked for changes — see feedback below, then resubmit.</p>
          <Link href={`${basePath}/${collab.id}/submit`} className="btn btn-gold">
            Resubmit Deliverable
          </Link>
        </div>
      );
    }
    return <p className="text-sm text-muted">Waiting for the creator to resubmit.</p>;
  }

  if (stage === "approval") {
    if (isBrand) {
      return (
        <div>
          <p className="text-sm text-muted mb-12">{noMoney ? "Content approved — mark this barter collaboration as complete." : "Content approved — release the payout to complete this collaboration."}</p>
          <EscrowActionButton action={releasePayout.bind(null, collab.id)} label={noMoney ? "Mark as Complete" : "Release Payout"} pendingLabel={noMoney ? "Completing…" : "Releasing…"} />
        </div>
      );
    }
    return <p className="text-sm text-muted">{noMoney ? "Your content was approved — the brand will mark the collaboration complete." : "Your content was approved — payout is on its way."}</p>;
  }

  if (stage === "payment" || stage === "completion" || stage === "rating") {
    if (!myRating) {
      return (
        <Link href={`${basePath}/${collab.id}/rate`} className="btn btn-gold">
          Rate This Collaboration
        </Link>
      );
    }
    return (
      <div className="flex items-center gap-8">
        <span style={{ fontSize: 20, fontWeight: 700 }}>{myRating.rating}</span>
        <Icon name="star" size={15} />
        <span className="text-sm text-muted">You rated this collaboration.</span>
      </div>
    );
  }

  return <p className="text-sm text-muted">In progress — {stage.replace("_", " ")}.</p>;
}
