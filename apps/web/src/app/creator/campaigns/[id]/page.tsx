import Link from "next/link";
import { RichText } from "@/components/ui/RichText";
import { plainText } from "@/lib/markdown-lite";
import { notFound } from "next/navigation";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { getCampaignDetailForCreator } from "@/lib/creator-campaigns-data";
import { getBrandTrust, getCampaignFit, getSimilarCampaigns, type FitState } from "@/lib/campaign-insights";
import { StatusBadge } from "@/components/campaigns/CampaignBrowseBoard";
import { PlatformBadge } from "@/components/creator/PlatformBadge";
import { DeadlineCountdown } from "@/components/campaigns/DeadlineCountdown";
import { UnlockButton } from "@/components/access/UnlockButton";
import { FeatureGate } from "@/components/access/FeatureGate";
import { unlockCampaignBrand } from "@/lib/actions/access";
import { Icon, type IconName } from "@/components/icons/Icon";
import { fmtDate, fmtRelativeTime } from "@/lib/format";
import { fmtCurrencyLocalized } from "@/lib/currency";
import { readSchedule, readVisitSlots, scheduleLine, scheduleShort, visitLines } from "@/lib/campaign-schedule";
import { applicationsClosed } from "@/lib/campaign-deadline";
import { followerTierLabels } from "@/lib/follower-tiers";
import { getFollowerTiers } from "@/lib/follower-tiers-server";
import { deadlineRuleText, EXECUTION_MODES, CAMPAIGN_TYPE_META } from "@brandgills/shared";

const EXECUTION_LABEL = Object.fromEntries(EXECUTION_MODES.map((m) => [m.value, m.label]));
const FIT_ICON: Record<FitState, IconName> = { pass: "checkCircle", fail: "close", unknown: "info" };
const PRETTY_KEY = (k: string) => k.replace(/_/g, " ").replace(/\b\w/g, (m) => m.toUpperCase());

// The full brief is its own function in Access Control / the plans: it can be free, cost credits once, or be left out of a plan (shown locked).
export default async function CampaignDetailPage(props: { params: Promise<{ id: string }> }) {
  return (
    <FeatureGate featureKey="creator.campaign_details">
      <CampaignDetailContent {...props} />
    </FeatureGate>
  );
}

async function CampaignDetailContent({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const profile = await getCurrentProfile();
  const item = await getCampaignDetailForCreator(id, profile.id);
  if (!item) notFound();

  const c = item.campaign;
  const [fit, trust, similar, tiers] = await Promise.all([getCampaignFit(c, profile.id), getBrandTrust(c, item.brandLocked), getSimilarCampaigns(c, profile.id), getFollowerTiers()]);
  const FOLLOWER_LABEL = followerTierLabels(tiers);
  const payoutPerCreator = c.budget ? Math.round(Number(c.budget) / Math.max(1, c.creator_slots)) : null;
  const money = (n: number | null) => fmtCurrencyLocalized(n, profile.country);
  const isPaid = c.campaign_type === "paid";
  const barterOffer = (c.eligibility as { barter_offer?: string } | null)?.barter_offer ?? null;
  const onsite = c.execution_mode === "onsite";
  // How it runs (one day / chosen dates / weekly) and when the brand can host a visit.
  const schedule = readSchedule(c.eligibility?.schedule);
  const runs = scheduleLine(schedule, c.start_date, c.end_date ?? c.application_deadline);
  const visits = visitLines(readVisitSlots(c.eligibility?.visit_slots), schedule);
  const typeMeta = CAMPAIGN_TYPE_META[c.campaign_type];
  // Not applied yet, but the brand closed it or its "Applications close" date has passed: no Apply button.
  const closed = item.status === "open" && applicationsClosed(c);
  const canApply = item.status === "open" && !closed;

  const steps: { icon: IconName; title: string; sub: string }[] = [
    { icon: "send", title: "Apply", sub: c.application_deadline ? `By ${fmtDate(c.application_deadline)}` : "Applications are rolling" },
    { icon: "users", title: "Brand shortlists", sub: c.eligibility?.open_slots ? "Open to any number of creators" : `${c.creator_slots} creator${c.creator_slots === 1 ? "" : "s"} will be selected` },
    { icon: "agreement", title: "Agreement", sub: isPaid ? "Sign digitally — payment is secured by BrandGills" : "Sign digitally with the brand" },
    { icon: "video", title: "Create content", sub: c.eligibility?.deadline_rule?.mode === "after" ? `Deliver ${deadlineRuleText(c.eligibility.deadline_rule, null, fmtDate).toLowerCase()}` : c.start_date ? `From ${fmtDate(c.start_date)}` : "Dates agreed with the brand" },
    { icon: "wallet", title: isPaid ? "Get paid" : "Get rewarded", sub: isPaid ? "Released to your wallet after approval" : (typeMeta?.sub ?? "As agreed") },
  ];

  return (
    <div className="cd">
      <div className="breadcrumb">
        <Link className="bc-link" href="/creator/campaigns">
          Find Collaborations
        </Link>
        <Icon name="chevronRight" size={11} />
        <span>{c.title}</span>
      </div>

      {/* ---- Hero ---- */}
      <div className={`camp-detail-hero${c.cover_url ? " banner-fit" : ""}`} style={c.cover_url ? { ["--banner" as string]: `url('${c.cover_url}')` } : undefined}>
        {!c.cover_url && (
          <span className="camp-detail-hero-fallback">
            <span className="camp-detail-hero-fallback-badge">{item.brandLocked ? <Icon name="lock" size={22} /> : <Icon name="creators" size={26} />}</span>
          </span>
        )}
        <div className="camp-detail-hero-top">
          {c.category && <span className="camp-media-tag">{c.category}</span>}
          <span className="camp-media-tag">{typeMeta?.label ?? c.campaign_type}</span>
          <StatusBadge status={item.status} stage={item.collabStage} awaitingAgreement={item.awaitingAgreement} />
        </div>
        <div className="camp-detail-hero-bottom">
          <div>
            <div className={`camp-brand-name${item.brandLocked ? " locked" : ""}`}>
              {item.brandLocked && <Icon name="lock" size={12} />} {item.brandName}
            </div>
            <div className="camp-title">{c.title}</div>
            <div className="cd-hero-meta">
              <span>
                <Icon name="clock" size={12} /> Posted {fmtRelativeTime(c.created_at)}
              </span>
              <span>
                <Icon name="users" size={12} /> {item.applicantCount} applied
              </span>
              {c.location && (
                <span>
                  <Icon name="globe" size={12} /> {c.location}
                </span>
              )}
            </div>
          </div>
          {fit.score !== null && (
            <span className={`cd-fit-pill${fit.score >= 75 ? " good" : fit.score >= 50 ? " ok" : " low"}`}>
              <Icon name="ai" size={11} /> {fit.score}% fit
            </span>
          )}
        </div>
      </div>

      {/* ---- Key numbers ---- */}
      <div className="cd-stats">
        <div className="cd-stat gold">
          <span>{isPaid ? "Your payout" : "In exchange"}</span>
          <b>{isPaid ? money(payoutPerCreator) : (barterOffer ?? typeMeta?.sub ?? "—")}</b>
          <small>per creator</small>
        </div>
        <div className="cd-stat">
          <span>Applications close</span>
          <b>{c.application_deadline ? <DeadlineCountdown to={c.application_deadline} compact /> : "Rolling"}</b>
          <small>{c.application_deadline ? fmtDate(c.application_deadline) : "No fixed deadline"}</small>
        </div>
        <div className="cd-stat">
          <span>Starts</span>
          <b>{c.start_date ? fmtDate(c.start_date) : "TBD"}</b>
          <small>{scheduleShort(schedule) ?? (onsite ? "On-site visit" : "Remote / shipped")}</small>
        </div>
        <div className="cd-stat">
          <span>Creator slots</span>
          <b>{c.eligibility?.open_slots ? "No limit" : c.creator_slots}</b>
          <small>{item.applicantCount} applicant{item.applicantCount === 1 ? "" : "s"} so far</small>
        </div>
      </div>

      <div className="camp-detail-layout">
        <div className="camp-detail-main">
          {/* Brief */}
          <section className="card cd-section">
            <div className="camp-section-eyebrow">01 · Collaboration brief</div>
            <div className="camp-section-title">What the brand is looking for</div>
            {c.description ? <RichText text={c.description} className="camp-desc" /> : <p className="camp-desc cd-pre">No additional brief was provided for this collaboration.</p>}
          </section>

          {/* Scope */}
          <section className="card cd-section">
            <div className="camp-section-eyebrow">02 · Scope of work</div>
            <div className="camp-section-title">Deliverables &amp; content requirements</div>
            {c.platforms.length > 0 && (
              <div className="camp-platforms cd-gap">
                {c.platforms.map((p) => (
                  <PlatformBadge name={p} key={p} />
                ))}
              </div>
            )}
            {c.content_requirements.length > 0 ? (
              <div className="cd-deliv-grid">
                {c.content_requirements.map((req, i) => (
                  <div className="cd-deliv" key={i}>
                    <div className="cd-deliv-head">
                      <span className="cd-deliv-ic">
                        <Icon name="video" size={14} />
                      </span>
                      <b>{req.format}</b>
                    </div>
                    <dl>
                      {Object.entries(req)
                        .filter(([k, v]) => k !== "format" && v)
                        .map(([k, v]) => (
                          <div key={k}>
                            <dt>{PRETTY_KEY(k.replace(new RegExp(`^${req.format.split(" ")[0].toLowerCase()}_`), ""))}</dt>
                            <dd>{v}</dd>
                          </div>
                        ))}
                    </dl>
                  </div>
                ))}
              </div>
            ) : (
              <p className="camp-desc">{c.deliverables.join(", ") || "Not specified yet."}</p>
            )}
          </section>

          {/* Eligibility + fit */}
          <section className="card cd-section">
            <div className="camp-section-eyebrow">03 · Who can apply</div>
            <div className="cd-fit-head">
              <div className="camp-section-title">Requirements &amp; your fit</div>
              {fit.checks.length > 0 && (
                <span className="cd-fit-summary">
                  You meet <b>{fit.passCount}</b> of {fit.checks.length}
                </span>
              )}
            </div>
            {fit.checks.length === 0 ? (
              <p className="camp-desc">The brand is open to all creators — no specific requirements.</p>
            ) : (
              <div className="cd-fit-list">
                {fit.checks.map((chk) => (
                  <div className={`cd-fit-row ${chk.state}`} key={chk.key}>
                    <span className="cd-fit-ic">
                      <Icon name={FIT_ICON[chk.state]} size={14} />
                    </span>
                    <div className="cd-fit-label">
                      <b>{chk.label}</b>
                      <span>Needs: {chk.required}</span>
                    </div>
                    <div className="cd-fit-yours">
                      <small>You</small>
                      <b>{chk.yours}</b>
                    </div>
                    {chk.fixHref && chk.state !== "pass" && (
                      <Link href={chk.fixHref} className="cd-fit-fix">
                        {chk.state === "unknown" ? "Add" : "Update"} <Icon name="chevronRight" size={11} />
                      </Link>
                    )}
                  </div>
                ))}
              </div>
            )}
            {fit.failCount > 0 && (
              <p className="cd-note">
                <Icon name="info" size={13} /> You can still apply — brands sometimes pick creators outside their exact requirements, but a strong pitch helps.
              </p>
            )}
          </section>

          {/* Execution */}
          <section className="card cd-section">
            <div className="camp-section-eyebrow">04 · Execution</div>
            <div className="camp-section-title">{onsite ? "On-site visit" : c.execution_mode ? (EXECUTION_LABEL[c.execution_mode] ?? c.execution_mode) : "How the content gets made"}</div>
            {onsite ? (
              <div className="cd-visit">
                <div>
                  <Icon name="building" size={15} />
                  <span>Venue</span>
                  <b>{item.brandLocked ? "Shown after you unlock the brand" : c.visit_location || c.location || "Shared by the brand"}</b>
                </div>
                <div>
                  <Icon name="calendar" size={15} />
                  <span>Dates</span>
                  <b>{runs ?? (c.visit_date ? fmtDate(c.visit_date) : "To be scheduled")}</b>
                </div>
                <div>
                  <Icon name="clock" size={15} />
                  <span>When you can visit</span>
                  <b>
                    {visits.length ? (
                      <span className="cdm-visits">
                        {visits.map((v) => (
                          <span key={v}>{v}</span>
                        ))}
                      </span>
                    ) : (
                      c.visit_time || "To be scheduled"
                    )}
                  </b>
                </div>
              </div>
            ) : (
              <p className="camp-desc">
                {runs && (
                  <>
                    <b>Dates:</b> {runs}.{" "}
                  </>
                )}
                Create from anywhere — the brand ships any product you need, or shares assets online. Addresses and timelines are confirmed in the agreement.</p>
            )}
          </section>

          {/* How it works */}
          <section className="card cd-section">
            <div className="camp-section-eyebrow">05 · How it works</div>
            <div className="camp-section-title">From application to payout</div>
            <ol className="cd-steps">
              {steps.map((s, i) => (
                <li key={s.title}>
                  <span className="cd-step-dot">
                    <Icon name={s.icon} size={14} />
                  </span>
                  <div>
                    <b>
                      {i + 1}. {s.title}
                    </b>
                    <span>{s.sub}</span>
                  </div>
                </li>
              ))}
            </ol>
          </section>
        </div>

        {/* ---- Sidebar ---- */}
        <div className="camp-detail-sidebar">
          <div className="card cd-cta-card">
            <div className="camp-opportunity-payout">{isPaid ? money(payoutPerCreator) : (typeMeta?.label ?? "Collaboration")}</div>
            <div className="camp-opportunity-sub">{isPaid ? "Estimated payout per creator" : (barterOffer ?? typeMeta?.sub ?? "")}</div>
            {c.application_deadline && canApply && (
              <div className="cd-countdown">
                <span>Applications close in</span>
                <DeadlineCountdown to={c.application_deadline} />
              </div>
            )}
            <div className="camp-detail-grid">
              <div>
                <span>Type</span>
                <b>{typeMeta?.label ?? c.campaign_type}</b>
              </div>
              <div>
                <span>Follower tier</span>
                <b>{c.follower_tier ? (FOLLOWER_LABEL[c.follower_tier] ?? c.follower_tier) : "Any"}</b>
              </div>
              <div>
                <span>Execution</span>
                <b>{c.execution_mode ? (EXECUTION_LABEL[c.execution_mode] ?? c.execution_mode) : "—"}</b>
              </div>
              <div>
                <span>Location</span>
                <b>{c.location || "Remote / Any"}</b>
              </div>
            </div>

            {closed && (
              <div className="cd-closed">
                <Icon name="lock" size={14} />
                <div>
                  <b>Applications closed</b>
                  <span>{c.application_deadline ? `This collaboration stopped taking applications on ${fmtDate(c.application_deadline)}.` : "The brand is no longer taking applications."}</span>
                </div>
              </div>
            )}
            {canApply &&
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
                  <Icon name="send" size={15} /> Apply to this collaboration
                </Link>
              ))}
            {(item.status === "active" || item.status === "completed") && item.collaborationId && (
              <Link href={`/creator/collaborations/${item.collaborationId}`} className="btn btn-secondary camp-sidebar-cta">
                View collaboration
              </Link>
            )}
            {item.awaitingAgreement && (
              <Link href="/creator/agreements" className="btn btn-gold camp-sidebar-cta">
                Review &amp; sign agreement
              </Link>
            )}
            {item.status === "applied" && !item.awaitingAgreement && <div className="badge badge-info camp-sidebar-status">Application submitted</div>}
            {item.status === "rejected" && <div className="badge badge-neutral camp-sidebar-status">Not selected</div>}
          </div>

          {/* Brand */}
          <div className="card cd-brand">
            <div className="camp-section-eyebrow">About the brand</div>
            <div className="cd-brand-head">
              <span className="cd-brand-logo">
                {trust.logoUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={trust.logoUrl} alt="" />
                ) : item.brandLocked ? (
                  <Icon name="lock" size={16} />
                ) : (
                  <Icon name="creators" size={20} />
                )}
              </span>
              <div>
                <b>{item.brandName}</b>
                <span>{trust.tagline || item.brandCategory || (item.brandLocked ? "Identity hidden until unlocked" : "Brand on BrandGills")}</span>
              </div>
            </div>
            {trust.escrowFunded && (
              <div className="cd-escrow">
                <Icon name="shield" size={14} /> Budget secured by BrandGills
              </div>
            )}
            <div className="cd-brand-stats">
              <div>
                <b>{trust.rating.count ? `★ ${trust.rating.avg}` : "New"}</b>
                <span>{trust.rating.count ? `${trust.rating.count} review${trust.rating.count === 1 ? "" : "s"}` : "No reviews yet"}</span>
              </div>
              <div>
                <b>{trust.completedCollabs}</b>
                <span>Completed collabs</span>
              </div>
              <div>
                <b>{trust.creatorsWorkedWith}</b>
                <span>Creators paid</span>
              </div>
              <div>
                <b>{item.brandCampaignCount}</b>
                <span>Campaigns posted</span>
              </div>
            </div>
            {trust.description && <p className="camp-desc cd-clamp">{plainText(trust.description)}</p>}
            {(trust.website || trust.socialLinks.length > 0) && (
              <div className="cd-brand-links">
                {trust.website && (
                  <a href={trust.website} target="_blank" rel="noreferrer noopener">
                    <Icon name="globe" size={12} /> Website
                  </a>
                )}
                {trust.socialLinks.map((l) => (
                  <a key={l.url} href={l.url} target="_blank" rel="noreferrer noopener">
                    <Icon name="external" size={12} /> {l.label}
                  </a>
                ))}
              </div>
            )}
            <div className="cd-brand-foot">
              {trust.memberSince && <span>On BrandGills since {new Date(trust.memberSince).toLocaleDateString("en-IN", { month: "short", year: "numeric" })}</span>}
              {trust.activeCollabs > 0 && <span>{trust.activeCollabs} collaboration{trust.activeCollabs === 1 ? "" : "s"} in progress</span>}
            </div>
            {item.brandLocked && <p className="text-xs text-muted">Logo, website and name are revealed once you unlock this collaboration.</p>}
          </div>

          {/* Similar */}
          {similar.length > 0 && (
            <div className="card cd-similar">
              <div className="camp-section-eyebrow">Similar collaborations</div>
              {similar.map((s) => (
                <Link href={`/creator/campaigns/${s.id}`} key={s.id} className="cd-similar-row">
                  <span className="cd-similar-cover" style={s.coverUrl ? { backgroundImage: `url('${s.coverUrl}')` } : undefined}>
                    {!s.coverUrl && (s.brandLocked ? <Icon name="lock" size={13} /> : <Icon name="creators" size={16} />)}
                  </span>
                  <span className="cd-similar-text">
                    <b>{s.title}</b>
                    <small>
                      {s.brandName} · {s.payoutPerCreator ? money(s.payoutPerCreator) : (CAMPAIGN_TYPE_META[s.campaignType as keyof typeof CAMPAIGN_TYPE_META]?.label ?? s.campaignType)}
                    </small>
                  </span>
                  {s.deadline && (
                    <span className="cd-similar-due">
                      <DeadlineCountdown to={s.deadline} compact label="" />
                    </span>
                  )}
                </Link>
              ))}
              <Link href="/creator/campaigns" className="cd-similar-all">
                Browse all collaborations <Icon name="arrowRight" size={12} />
              </Link>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
