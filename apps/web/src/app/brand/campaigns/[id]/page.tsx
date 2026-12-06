import Link from "next/link";
import { RichText } from "@/components/ui/RichText";
import { notFound } from "next/navigation";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { getBrandCampaignById } from "@/lib/campaign-data";
import { PageHeader } from "@/components/ui/PageHeader";
import { MetricCard } from "@/components/dashboard/MetricCard";
import { Icon } from "@/components/icons/Icon";
import { PlatformBadge } from "@/components/creator/PlatformBadge";
import { CampaignManageActions } from "@/components/campaigns/CampaignManageActions";
import { fmtCurrencyLocalized } from "@/lib/currency";
import { fmtDate } from "@/lib/format";
import { readSchedule, readVisitSlots, scheduleLine, visitLines } from "@/lib/campaign-schedule";
import { followerTierLabels } from "@/lib/follower-tiers";
import { getFollowerTiers } from "@/lib/follower-tiers-server";
import { deadlineRuleText, EXECUTION_MODES, CAMPAIGN_TYPE_META, CAMPAIGN_VISIBILITY_META, CONTENT_FORMAT_FIELDS } from "@brandgills/shared";

const EXECUTION_LABEL = Object.fromEntries(EXECUTION_MODES.map((m) => [m.value, m.label]));

const STATUS_TONE: Record<string, string> = {
  draft: "neutral",
  published: "info",
  applications_open: "success",
  paused: "neutral",
  creator_selection: "warning",
  negotiation: "warning",
  agreement_pending: "warning",
  in_progress: "warning",
  content_review: "warning",
  completed: "gold",
  cancelled: "danger",
  archived: "neutral",
};

export default async function BrandCampaignDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const profile = await getCurrentProfile();
  const c = await getBrandCampaignById(profile.id, id);
  if (!c) notFound();
  const FOLLOWER_LABEL = followerTierLabels(await getFollowerTiers());

  const payoutPerCreator = c.budget ? Math.round(Number(c.budget) / Math.max(1, c.creator_slots)) : null;
  const schedule = readSchedule(c.eligibility?.schedule);
  const runs = scheduleLine(schedule, c.start_date, c.end_date ?? c.application_deadline);
  const visits = visitLines(readVisitSlots(c.eligibility?.visit_slots), schedule);
  const hasEligibilityExtras =
    !!c.eligibility.languages?.length ||
    c.eligibility.min_engagement != null ||
    c.eligibility.audience_min_female_pct != null ||
    !!c.eligibility.audience_age_bands?.length ||
    !!c.eligibility.audience_locations?.length;
  const followerRange =
    c.eligibility.min_followers || c.eligibility.max_followers
      ? `${c.eligibility.min_followers?.toLocaleString() ?? "0"} – ${c.eligibility.max_followers?.toLocaleString() ?? "∞"} followers`
      : null;

  return (
    <div>
      <div className="breadcrumb">
        <Link className="bc-link" href="/brand/campaigns">
          Campaign Briefs
        </Link>
        <Icon name="chevronRight" size={11} />
        <span>{c.title}</span>
      </div>

      <PageHeader
        title={c.title}
        sub={`${CAMPAIGN_TYPE_META[c.campaign_type]?.label ?? c.campaign_type} · Posted ${fmtDate(c.created_at)}`}
        actions={
          <>
            <Link href="/brand/campaigns/applications" className="btn btn-secondary">
              <Icon name="users" size={15} /> View Applications
            </Link>
            <Link href="/brand/discovery" className="btn btn-gold">
              <Icon name="discovery" size={15} /> Find Creators
            </Link>
          </>
        }
      />
      <CampaignManageActions campaignId={c.id} status={c.status} archived={!!c.archived_at} canArchive={["draft", "completed", "cancelled"].includes(c.status)} />

      <div
        className={`campaign-detail-cover mb-16${c.cover_url ? " banner-fit" : " cbc-cover-empty"}`}
        style={c.cover_url ? { ["--banner" as string]: `url('${c.cover_url}')` } : undefined}
      />

      <div className="flex items-center gap-8 mb-16" style={{ flexWrap: "wrap" }}>
        {c.platforms.map((p) => (
          <PlatformBadge name={p} key={p} />
        ))}
        <span className={`badge badge-${STATUS_TONE[c.status] ?? "neutral"}`}>{c.status.replace(/_/g, " ")}</span>
        {c.archived_at && <span className="badge badge-neutral">Archived {fmtDate(c.archived_at)}</span>}
        {c.visibility !== "public" && <span className="badge badge-neutral">{CAMPAIGN_VISIBILITY_META[c.visibility].label}</span>}
        {c.category && <span className="badge badge-neutral">{c.category}</span>}
        {c.location && (
          <span className="badge badge-neutral">
            <Icon name="globe" size={11} /> {c.location}
          </span>
        )}
      </div>

      <div className="grid grid-4 mb-16">
        <MetricCard label={c.campaign_type === "barter" ? "Payment" : "Total Budget"} value={c.campaign_type === "barter" ? "Barter" : fmtCurrencyLocalized(c.budget, profile.country)} icon="wallet" />
        <MetricCard label="Payout per Creator" value={payoutPerCreator ? fmtCurrencyLocalized(payoutPerCreator, profile.country) : "—"} icon="coin" />
        <MetricCard label="Creator Slots" value={c.eligibility?.open_slots ? "No limit" : c.creator_slots} icon="users" />
        <MetricCard label="Application Deadline" value={c.application_deadline ? fmtDate(c.application_deadline) : "TBD"} icon="calendar" />
      </div>

      <div className="grid grid-12 gap-16">
        <div className="col-span-8">
          {c.description && (
            <div className="card mb-16">
              <div className="card-header">
                <h3>Campaign Brief</h3>
              </div>
              <RichText text={c.description} className="text-sm" />
            </div>
          )}

          <div className="card mb-16">
            <div className="card-header">
              <h3>Requirements</h3>
            </div>
            <div className="cbc-meta" style={{ marginBottom: 16 }}>
              <div>
                <span>Content Formats</span>
                <b>{c.deliverables.length ? c.deliverables.join(", ") : "—"}</b>
              </div>
              <div>
                <span>Execution Mode</span>
                <b>{c.execution_mode ? EXECUTION_LABEL[c.execution_mode] ?? c.execution_mode : "—"}</b>
              </div>
              <div>
                <span>Follower Requirement</span>
                <b>{followerRange ?? (c.follower_tier ? (FOLLOWER_LABEL[c.follower_tier] ?? c.follower_tier) : "Any")}</b>
              </div>
              <div>
                <span>Campaign Type</span>
                <b>{CAMPAIGN_TYPE_META[c.campaign_type]?.label ?? c.campaign_type}</b>
              </div>
            </div>

            {c.content_requirements.length > 0 && (
              <div>
                {c.content_requirements.map((req, i) => {
                  const fields = CONTENT_FORMAT_FIELDS[req.format as keyof typeof CONTENT_FORMAT_FIELDS] ?? [];
                  return (
                    <div className="format-detail-block" key={i}>
                      <div className="fdb-title">{req.format} Details</div>
                      <div className="input-row" style={{ flexWrap: "wrap" }}>
                        {fields.map((f) => (
                          <div key={f.key} style={{ minWidth: 140 }}>
                            <div className="text-xs text-muted">{f.label}</div>
                            <div className="fw-600 text-sm">{req[f.key] ?? "—"}</div>
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {hasEligibilityExtras && (
            <div className="card">
              <div className="card-header">
                <h3>Eligibility Filters</h3>
              </div>
              <div className="cbc-meta">
                {!!c.eligibility.languages?.length && (
                  <div>
                    <span>Languages</span>
                    <b>{c.eligibility.languages.join(", ")}</b>
                  </div>
                )}
                {c.eligibility.min_engagement != null && (
                  <div>
                    <span>Min. Engagement</span>
                    <b>{c.eligibility.min_engagement}%</b>
                  </div>
                )}
                {c.eligibility.audience_min_female_pct != null && (
                  <div>
                    <span>Min. Female Audience</span>
                    <b>{c.eligibility.audience_min_female_pct}%</b>
                  </div>
                )}
                {!!c.eligibility.audience_age_bands?.length && (
                  <div>
                    <span>Audience Age Bands</span>
                    <b>{c.eligibility.audience_age_bands.join(", ")}</b>
                  </div>
                )}
                {!!c.eligibility.audience_locations?.length && (
                  <div>
                    <span>Audience Locations</span>
                    <b>{c.eligibility.audience_locations.join(", ")}</b>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        <div className="col-span-4">
          <div className="card">
            <div className="card-header">
              <h3>Timeline</h3>
            </div>
            <div className="profile-facts" style={{ borderLeft: "none", paddingLeft: 0, display: "grid", gap: 14 }}>
              <div>
                <span>Start Date</span>
                <b>{c.start_date ? fmtDate(c.start_date) : "TBD"}</b>
              </div>
              <div>
                <span>Deliverable Deadline</span>
                <b>{c.eligibility?.deadline_rule || c.application_deadline ? deadlineRuleText(c.eligibility?.deadline_rule, c.application_deadline, fmtDate) : "TBD"}</b>
              </div>
              {runs && (
                <div>
                  <span>How It Runs</span>
                  <b>{runs}</b>
                </div>
              )}
              <div>
                <span>Posted On</span>
                <b>{fmtDate(c.created_at)}</b>
              </div>
            </div>
          </div>

          {c.execution_mode === "onsite" && (
            <div className="card mt-16">
              <div className="card-header">
                <h3>Visit Details</h3>
              </div>
              <div className="profile-facts" style={{ borderLeft: "none", paddingLeft: 0, display: "grid", gap: 14 }}>
                <div>
                  <span>Venue</span>
                  <b>{c.visit_location || "—"}</b>
                </div>
                <div>
                  <span>{visits.length ? "When Creators Can Visit" : "Date & Time"}</span>
                  <b>
                    {visits.length ? (
                      <span className="cdm-visits">
                        {visits.map((v) => (
                          <span key={v}>{v}</span>
                        ))}
                      </span>
                    ) : (
                      <>
                        {c.visit_date ? fmtDate(c.visit_date) : "—"}
                        {c.visit_time ? ` · ${c.visit_time}` : ""}
                      </>
                    )}
                  </b>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
