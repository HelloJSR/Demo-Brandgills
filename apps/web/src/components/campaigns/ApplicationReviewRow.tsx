"use client";

import { useState, useTransition } from "react";
import { RichText } from "@/components/ui/RichText";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { reviewApplication } from "@/lib/actions/applications";
import { unlockCreatorForm } from "@/lib/actions/discovery";
import { UnlockButton } from "@/components/access/UnlockButton";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { Icon } from "@/components/icons/Icon";
import { VerifiedBadge } from "@/components/ui/VerifiedBadge";
import { fmtCurrencyLocalized } from "@/lib/currency";
import { APPLICATION_STATUS_LABEL, type ApplicationStatus } from "@brandgills/shared";

const STATUS_TONE: Record<ApplicationStatus, string> = {
  applied: "warning",
  under_review: "warning",
  selected: "success",
  rejected: "danger",
  withdrawn: "neutral",
};

export function ApplicationReviewRow({
  applicationId,
  creatorId,
  creatorName,
  nameLocked,
  unlockCost = 0,
  campaignTitle,
  quote,
  notes,
  status,
  appliedAt,
  avatarUrl,
  verified,
  profileHref,
  collaborationId,
  tags,
  country,
}: {
  applicationId: string;
  creatorId: string;
  creatorName: string;
  /** Access Control: creatorName is masked until the creator is unlocked. */
  nameLocked?: boolean;
  /** Credits approving spends to reveal this creator (0 = already revealed / free). */
  unlockCost?: number;
  campaignTitle: string;
  quote: string | null;
  notes: string | null;
  status: ApplicationStatus;
  appliedAt: string;
  avatarUrl: string | null;
  verified: boolean;
  profileHref: string | null;
  collaborationId: string | null;
  tags: string[];
  country: string | null;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  // The parent page only gets the fresh collaboration_id after its own
  // server data revalidates — that's not instant, so this holds the id the
  // action just returned in the meantime, letting "Open Chat" appear the
  // moment approval succeeds instead of waiting for a full page refetch.
  const [justApprovedChatId, setJustApprovedChatId] = useState<string | null>(null);
  const isPending = status === "applied" || status === "under_review";
  const chatId = collaborationId ?? justApprovedChatId;

  const [confirm, confirmDialog] = useConfirm();
  const revealsCreator = !!nameLocked && unlockCost > 0;

  async function act(decision: "select" | "reject") {
    setError(null);
    // Approving a creator whose identity is still hidden reveals it, so the credits are spent first.
    if (decision === "select" && revealsCreator) {
      const ok = await confirm({
        title: "Reveal the creator and approve?",
        message: `This creator's identity is still hidden. Approving unlocks it and spends ${unlockCost} credit${unlockCost === 1 ? "" : "s"}. Continue?`,
        confirmLabel: `Spend ${unlockCost} credit${unlockCost === 1 ? "" : "s"} & approve`,
        icon: "lock",
      });
      if (!ok) return;
    }
    startTransition(async () => {
      const result = await reviewApplication(applicationId, decision);
      if (result?.error) setError(result.error);
      else if (decision === "select" && result?.collaborationId) {
        setJustApprovedChatId(result.collaborationId);
        // Straight into Chat & Negotiation, where the brand sends the agreement.
        router.push(`/brand/chat/${result.collaborationId}`);
      }
    });
  }

  return (
    <div className="application-row">
      {confirmDialog}
      <div className="application-row-identity">
        <div className="avatar-badge-wrap">
          <div className="avatar sz-40">
            {avatarUrl ? <Image src={avatarUrl} alt={creatorName} fill sizes="40px" /> : <Icon name="creators" size={18} />}
          </div>
          {verified && (
            <span className="avatar-verified-badge">
              <VerifiedBadge size={16} title="Verified creator" />
            </span>
          )}
        </div>
        <div style={{ minWidth: 0 }}>
          <div className="fw-600">
            {nameLocked && <Icon name="lock" size={11} className="name-lock" />}
            {creatorName}
          </div>
          <div className="cr-meta">
            Applied to <b>{campaignTitle}</b>
          </div>
          <div className="application-row-date">
            <Icon name="calendar" size={11} /> {appliedAt}
          </div>
          {nameLocked && (
            <div className="mt-8">
              <UnlockButton
                action={unlockCreatorForm.bind(null, creatorId)}
                credits={unlockCost}
                label="Unlock name & profile"
                what="this creator's name and full profile"
                className="btn btn-secondary btn-sm"
              />
            </div>
          )}
        </div>
      </div>

      <div className="application-row-message">
        {notes && (
          <>
            <div className="application-message-label">
              <Icon name="chat" size={12} /> Creator&apos;s Message
            </div>
            <RichText text={notes} className="application-notes" />
          </>
        )}
        {tags.length > 0 && (
          <div className="application-tags">
            {tags.map((t, i) => (
              <span className={`application-tag${i === 0 ? " highlight" : ""}`} key={t}>
                {t}
              </span>
            ))}
          </div>
        )}
        {error && <div className="auth-error mt-8">{error}</div>}
      </div>

      <div className="application-rate">
        <div className="application-rate-label">
          <Icon name="wallet" size={12} /> Requested Rate
        </div>
        <b>{quote ? fmtCurrencyLocalized(Number(quote), country) : "—"}</b>
      </div>

      {justApprovedChatId ? (
        <div className="application-row-actions">
          <div className="alert-banner success application-approved-banner">
            <Icon name="checkCircle" size={16} />
            <div>
              <div className="ab-title">Creator approved — opening Chat &amp; Negotiation…</div>
              A conversation with {creatorName} has been created automatically.
              <div className="ab-actions">
                <Link href={`/brand/chat/${justApprovedChatId}`} className="btn btn-gold btn-sm">
                  <Icon name="chat" size={13} /> Open Chat
                </Link>
              </div>
            </div>
          </div>
        </div>
      ) : (
        isPending && (
          <div className="application-row-actions">
            <div className="application-row-actions-btns">
              <button className="btn btn-gold btn-sm" type="button" disabled={pending} onClick={() => act("select")} title={revealsCreator ? `Reveals the creator — ${unlockCost} credits` : undefined}>
                <Icon name="check" size={13} /> Approve{revealsCreator ? ` · ${unlockCost} credit${unlockCost === 1 ? "" : "s"}` : ""}
              </button>
              <button className="btn btn-secondary btn-sm" type="button" disabled={pending} onClick={() => act("reject")}>
                <Icon name="close" size={13} /> Reject
              </button>
            </div>
          </div>
        )
      )}

      <div className="application-row-footer">
        <span className={`badge badge-${STATUS_TONE[status]}`}>{APPLICATION_STATUS_LABEL[status]}</span>
        <div className="application-row-footer-links">
          {chatId && status !== "rejected" && (
            <Link href={`/brand/chat/${chatId}`} className="application-view-link">
              <Icon name="chat" size={12} /> Open Chat
            </Link>
          )}
          {profileHref && (
            <Link href={profileHref} className="application-view-link">
              <Icon name="eye" size={12} /> View Profile
            </Link>
          )}
        </div>
      </div>
    </div>
  );
}
