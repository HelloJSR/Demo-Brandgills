import Link from "next/link";
import { notFound } from "next/navigation";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { getCampaignDetailForCreator } from "@/lib/creator-campaigns-data";
import { StatusBadge } from "@/components/campaigns/CampaignBrowseBoard";
import { PlatformBadge } from "@/components/creator/PlatformBadge";
import { mockMatchScore } from "@/lib/campaign-match";
import { UnlockButton } from "@/components/access/UnlockButton";
import { unlockCampaignBrand } from "@/lib/actions/access";
import { Icon } from "@/components/icons/Icon";
import { fmtDate, initialsOf } from "@/lib/format";
import { fmtCurrencyLocalized } from "@/lib/currency";
import { FOLLOWER_TIERS, EXECUTION_MODES, CAMPAIGN_TYPE_META } from "@brandgills/shared";

const FOLLOWER_LABEL = Object.fromEntries(FOLLOWER_TIERS.map((t) => [t.value, t.label]));
const EXECUTION_LABEL = Object.fromEntries(EXECUTION_MODES.map((m) => [m.value, m.label]));

export default async function CampaignDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const profile = await getCurrentProfile();
  const item = await getCampaignDetailForCreator(id, profile.id);
  if (!item) notFound();

  const c = item.campaign;
  const payoutPerCreator = c.budget ? Math.round(Number(c.budget) / Math.max(1, c.creator_slots)) : null;
  const match = mockMatchScore(c.id, Number(c.budget ?? 0));

  return (
    <div>
      <div className="breadcrumb">
        <Link className="bc-link" href="/creator/campaigns">
          Find Collaborations
        </Link>
        <Icon name="chevronRight" size={11} />
        <span>{c.title}</span>
      </div>

      <div className="camp-detail-hero" style={c.cover_url ? { backgroundImage: `url('${c.cover_url}')` } : undefined}>
        {!c.cover_url && (
          <span className="camp-detail-hero-fallback">
            <span className="camp-detail-hero-fallback-badge">{item.brandLocked ? <Icon name="lock" size={22} /> : initialsOf(item.brandName)}</span>
          </span>
        )}
        <div className="camp-detail-hero-top">
          {c.category && <span className="camp-media-tag">{c.category}</span>}
          <StatusBadge status={item.status} stage={item.collabStage} />
        </div>
        <div className="camp-detail-hero-bottom">
          <div>
            <div className={`camp-brand-name${item.brandLocked ? " locked" : ""}`}>
              {item.brandLocked && <Icon name="lock" size={12} />} {item.brandName}
            </div>
            <div className="camp-title">{c.title}</div>
            {c.platforms.length > 0 && (
              <div className="camp-platforms" style={{ marginTop: 8 }}>
                {c.platforms.map((p) => (
                  <PlatformBadge name={p} key={p} />
                ))}
              </div>
            )}
          </div>
          <span className="badge badge-gold-outline camp-match-badge">
            <Icon name="ai" size={10} /> {match}% match
          </span>
        </div>
      </div>

      <div className="camp-detail-statrow">
        <div>
          <span>Your Payout</span>
          <b>{fmtCurrencyLocalized(payoutPerCreator, profile.country)}</b>
        </div>
        <div>
          <span>Applicants</span>
          <b>{item.applicantCount}</b>
        </div>
        <div>
          <span>Application Deadline</span>
          <b>{c.application_deadline ? fmtDate(c.application_deadline) : "Rolling"}</b>
        </div>
        <div>
          <span>Collaboration Window</span>
          <b>
            {c.start_date ? fmtDate(c.start_date) : "TBD"}
            {c.application_deadline ? ` – ${fmtDate(c.application_deadline)}` : ""}
          </b>
        </div>
      </div>

      <div className="camp-detail-layout">
        <div className="camp-detail-main">
          <div className="card">
            <div className="camp-section-eyebrow">01 · Collaboration Brief</div>
            <div className="camp-section-title">What the brand is looking for</div>
            <p className="camp-desc">{c.description || "No additional brief was provided for this collaboration."}</p>
          </div>

          <div className="card">
            <div className="camp-section-eyebrow">02 · Scope of Work</div>
            <div className="camp-section-title">Deliverables & content requirements</div>
            {c.content_requirements.length > 0 ? (
              c.content_requirements.map((req, i) => {
                const details = Object.entries(req)
                  .filter(([k]) => k !== "format")
                  .map(([, v]) => v)
                  .join(" · ");
                return (
                  <div className="camp-req-chip" key={i}>
                    <b>{req.format}</b>
                    {details && <span>{details}</span>}
                  </div>
                );
              })
            ) : (
              <p className="camp-desc">{c.deliverables.join(", ") || "Not specified yet."}</p>
            )}
          </div>
        </div>

        <div className="camp-detail-sidebar">
          <div className="card">
            <div className="camp-opportunity-payout">{fmtCurrencyLocalized(payoutPerCreator, profile.country)}</div>
            <div className="camp-opportunity-sub">Estimated payout per creator</div>
            <div className="camp-detail-grid">
              <div>
                <span>Collaboration Type</span>
                <b>{CAMPAIGN_TYPE_META[c.campaign_type]?.label ?? c.campaign_type}</b>
              </div>
              <div>
                <span>Follower Tier</span>
                <b>{c.follower_tier ? FOLLOWER_LABEL[c.follower_tier] : "Any"}</b>
              </div>
              <div>
                <span>Execution</span>
                <b>{c.execution_mode ? (EXECUTION_LABEL[c.execution_mode] ?? c.execution_mode) : "—"}</b>
              </div>
              <div>
                <span>Slots</span>
                <b>{c.creator_slots}</b>
              </div>
              <div>
                <span>Location</span>
                <b>{c.location || "Remote / Any"}</b>
              </div>
            </div>

            {item.status === "open" &&
              (item.brandLocked ? (
                <div className="camp-sidebar-cta access-lock-box">
                  <div className="text-xs text-muted mb-8">Unlock the brand to see who posted this collaboration and apply.</div>
                  <UnlockButton
                    action={unlockCampaignBrand.bind(null, c.id)}
                    credits={item.brandUnlockCost}
                    label="Unlock brand & apply"
                    what="the brand behind this collaboration"
                    className="btn btn-gold btn-block"
                  />
                </div>
              ) : (
                <Link href={`/creator/campaigns/${c.id}/apply`} className="btn btn-gold camp-sidebar-cta">
                  <Icon name="send" size={15} /> Apply to This Collaboration
                </Link>
              ))}
            {(item.status === "active" || item.status === "completed") && item.collaborationId && (
              <Link href={`/creator/collaborations/${item.collaborationId}`} className="btn btn-secondary camp-sidebar-cta">
                View Collaboration
              </Link>
            )}
            {item.status === "applied" && <div className="badge badge-info camp-sidebar-status">Application Submitted</div>}
            {item.status === "rejected" && <div className="badge badge-neutral camp-sidebar-status">Not Selected</div>}
          </div>

          <div className="card">
            <div className="camp-section-eyebrow">About the Brand</div>
            <div className="camp-brand-about-name">
              {item.brandLocked && <Icon name="lock" size={13} />} {item.brandName}
            </div>
            {item.brandCategory && <p className="camp-desc" style={{ margin: "0 0 10px" }}>{item.brandCategory}</p>}
            {item.brandLocked && <p className="text-xs text-muted">The brand&apos;s name is revealed once you unlock this collaboration.</p>}
            <span className="text-muted text-xs">
              {item.brandCampaignCount} campaign{item.brandCampaignCount === 1 ? "" : "s"} run on BrandGills
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
