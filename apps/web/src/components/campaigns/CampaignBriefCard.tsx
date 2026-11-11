import Link from "next/link";
import Image from "next/image";
import { Icon } from "@/components/icons/Icon";
import { PlatformBadgesRow } from "@/components/campaigns/PlatformBadgesRow";

export interface CampaignBriefCardEligibility {
  languages?: string | null;
  minEngagement?: string | null;
  audience?: string | null;
}

export interface CampaignBriefCardCta {
  href: string;
  label: string;
}

/** The one campaign-brief card design, shared by the wizard's live preview
    and the brand's own campaign list — so a brief looks the same wherever a
    brand sees it, instead of the two drifting apart over time. */
export function CampaignBriefCard({
  variant = "full",
  hideCover = false,
  coverUrl,
  editableCoverInputId,
  brandName,
  brandWebsite,
  brandLogoUrl,
  typeLabel,
  visibilityLabel,
  title,
  location,
  description,
  deliverablesLabel,
  creatorRequirementLabel,
  payoutLabel,
  payoutTitle = "Payout per Creator",
  timelineLabel,
  platforms,
  eligibility,
  slotsLabel,
  statusLabel,
  statusTone = "muted",
  cta,
}: {
  variant?: "full" | "compact";
  /** Leave the banner photo out (the brand's campaign list grid). */
  hideCover?: boolean;
  coverUrl: string | null;
  editableCoverInputId?: string;
  brandName: string;
  brandWebsite?: string | null;
  brandLogoUrl?: string | null;
  typeLabel: string;
  /** e.g. "Invite Only" / "Private" — omitted for public briefs. */
  visibilityLabel?: string;
  title: string;
  location?: string | null;
  description?: string | null;
  deliverablesLabel: string;
  creatorRequirementLabel: string;
  payoutLabel: string;
  /** Tile heading; a barter shows what is exchanged instead of a payout. */
  payoutTitle?: string;
  timelineLabel: string;
  platforms: string[];
  eligibility?: CampaignBriefCardEligibility | null;
  slotsLabel: string;
  statusLabel: string;
  statusTone?: "muted" | "success" | "warning" | "gold" | "danger" | "info" | "neutral";
  /** Omit for the wizard's decorative, non-interactive preview button. */
  cta?: CampaignBriefCardCta | null;
}) {
  const hasEligibility = !!(eligibility && (eligibility.languages || eligibility.minEngagement || eligibility.audience));

  return (
    <div className={`campaign-brief-card${variant === "compact" ? " cbc-compact" : ""}`}>
      {!hideCover && (
        <div className={`cbc-cover${coverUrl ? "" : " cbc-cover-empty"}`} style={coverUrl ? { backgroundImage: `url('${coverUrl}')` } : undefined}>
          {editableCoverInputId && (
            <label htmlFor={editableCoverInputId} className="cbc-edit-cover">
              <Icon name="image" size={12} /> Edit Cover
            </label>
          )}
        </div>
      )}

      <div className="cbc-brand-row">
        <div className="avatar sz-40 cbc-brand-avatar">
          {brandLogoUrl ? <Image src={brandLogoUrl} alt={brandName} fill sizes="40px" /> : <Icon name="creators" size={18} />}
        </div>
        <div className="cbc-brand-identity">
          <div className="cbc-brand-name">{brandName}</div>
          {brandWebsite && <div className="cbc-brand-website">{brandWebsite.replace(/^https?:\/\//, "")}</div>}
        </div>
        <span className="badge badge-gold cbc-type-badge">{typeLabel}</span>
        {visibilityLabel && <span className="badge badge-neutral">{visibilityLabel}</span>}
      </div>

      <div className="cbc-identity">
        <div className="cbc-title">{title}</div>
      </div>
      {description && <div className="cbc-desc">{description}</div>}

      <div className="cbc-stat-grid">
        <div className="cbc-stat-tile">
          <Icon name="campaigns" size={14} />
          <div>
            <span>Deliverables</span>
            <b>{deliverablesLabel}</b>
          </div>
        </div>
        <div className="cbc-stat-tile">
          <Icon name="users" size={14} />
          <div>
            <span>Creator Requirement</span>
            <b>{creatorRequirementLabel}</b>
          </div>
        </div>
        <div className="cbc-stat-tile">
          <Icon name="wallet" size={14} />
          <div>
            <span>{payoutTitle}</span>
            <b>{payoutLabel}</b>
          </div>
        </div>
        <div className="cbc-stat-tile">
          <Icon name="calendar" size={14} />
          <div>
            <span>Campaign Timeline</span>
            <b>{timelineLabel}</b>
          </div>
        </div>
      </div>

      <div className="cbc-platform-location-row">
        <div>
          <span className="cbc-eligibility-label">Platforms</span>
          <div className="cbc-badges">
            <PlatformBadgesRow platforms={platforms} />
          </div>
        </div>
        {location && (
          <div>
            <span className="cbc-eligibility-label">Location</span>
            <div className="cbc-location-value">
              <Icon name="globe" size={12} /> {location}
            </div>
          </div>
        )}
      </div>

      {hasEligibility && (
        <div className="cbc-eligibility">
          <div className="cbc-eligibility-label">
            <Icon name="filter" size={11} /> Eligibility Filters
          </div>
          <div className="cbc-eligibility-rows">
            {eligibility?.languages && (
              <div>
                <span>Languages</span>
                <b>{eligibility.languages}</b>
              </div>
            )}
            {eligibility?.minEngagement && (
              <div>
                <span>Min. Engagement</span>
                <b>{eligibility.minEngagement}</b>
              </div>
            )}
            {eligibility?.audience && (
              <div>
                <span>Audience</span>
                <b>{eligibility.audience}</b>
              </div>
            )}
          </div>
        </div>
      )}

      <div className="cbc-footer">
        <span>{slotsLabel}</span>
        <span className={statusTone === "muted" ? "text-muted" : `badge badge-${statusTone}`}>{statusLabel}</span>
      </div>

      <div className="cbc-preview-cta-row">
        {cta ? (
          <Link href={cta.href} className="btn btn-gold cbc-preview-cta cbc-cta-active">
            {cta.label} <Icon name="arrowRight" size={14} />
          </Link>
        ) : (
          <>
            <span className="btn btn-gold cbc-preview-cta" aria-hidden="true">
              Apply for Campaign <Icon name="arrowRight" size={14} />
            </span>
            <span className="icon-btn cbc-preview-save" aria-hidden="true">
              <Icon name="loyalty" size={14} />
            </span>
          </>
        )}
      </div>
      {!cta && <div className="cbc-preview-tagline">Be authentic. Create. Inspire. Make an impact.</div>}
    </div>
  );
}
