import Link from "next/link";
import Image from "next/image";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { createClient } from "@/lib/supabase/server";
import { Icon, type IconName } from "@/components/icons/Icon";
import { EmptyState } from "@/components/ui/EmptyState";
import { CountrySettingCard } from "@/components/account/CountrySettingCard";
import { GalleryPanel } from "@/components/brand-profile/GalleryPanel";
import { DocumentsPanel } from "@/components/brand-profile/DocumentsPanel";
import { BrandVerificationCard } from "@/components/verification/BrandVerificationCard";
import { ProfileTabs } from "@/components/brand-profile/ProfileTabs";
import type { BrandProfile, BrandDocument } from "@brandgills/shared";
import { initialsOf, fmtDate } from "@/lib/format";
import { getBrandCampaigns, summarizeCampaigns } from "@/lib/campaign-data";

const STATUS_LABEL: Record<string, string> = {
  active: "Verified Account",
  pending_approval: "Pending Approval",
  suspended: "Suspended",
  rejected: "Rejected",
  deactivated: "Deactivated",
};

// Only these platforms ship a real brand icon image (apps/web/public/icons) —
// the rest fall back to a plain colored initials tile so the row never
// breaks if a brand connects a platform we don't have artwork for.
const SOCIAL_ICON_FILES: Record<string, string> = {
  instagram: "instagram.png",
  facebook: "facebook.png",
  youtube: "youtube.png",
  tiktok: "tiktok.png",
};
const SOCIAL_FALLBACK_COLOR: Record<string, string> = {
  linkedin: "#0A66C2",
  twitter: "#000000",
};
const SOCIAL_FALLBACK_LABEL: Record<string, string> = {
  linkedin: "in",
  twitter: "X",
};

export default async function BrandProfilePage({ searchParams }: { searchParams: Promise<{ preview?: string }> }) {
  const profile = await getCurrentProfile();
  const supabase = await createClient();
  const { preview } = await searchParams;
  const isPreview = preview === "1";

  const [{ data: brandProfile }, { data: userData }, campaigns, { count: collabCount }, { data: documents }, { data: teamInvites }] = await Promise.all([
    supabase.from("brand_profiles").select("*").eq("profile_id", profile.id).maybeSingle<BrandProfile>(),
    supabase.auth.getUser(),
    getBrandCampaigns(profile.id),
    supabase.from("collaborations").select("id", { count: "exact", head: true }).eq("brand_id", profile.id),
    supabase.from("brand_documents").select("*").eq("brand_id", profile.id).order("uploaded_at", { ascending: false }),
    supabase.from("brand_team_invites").select("*").eq("brand_id", profile.id).order("invited_at", { ascending: false }),
  ]);
  const campaignCount = summarizeCampaigns(campaigns).activeCount;

  const name = profile.business_name || profile.full_name || profile.username || "Brand";
  const social = brandProfile?.social_links ?? {};
  const socialEntries = (Object.entries(social) as [string, string | undefined][]).filter(([, v]) => !!v);
  const attributes = brandProfile?.attributes ?? [];
  const highlights = brandProfile?.highlights ?? [];
  const gallery = brandProfile?.gallery_urls ?? [];

  const hasCoverPhoto = !!brandProfile?.cover_url;
  const coverStyle = hasCoverPhoto
    ? {
        backgroundImage: `linear-gradient(90deg,rgba(7,7,8,.4),rgba(7,7,8,.15) 52%,rgba(7,7,8,.02)),url('${brandProfile!.cover_url}')`,
      }
    : undefined;

  const editLink = (hash: string) => (isPreview ? undefined : `/brand/profile/edit${hash}`);

  return (
    <div>
      <div className="creator-profile-shell">
        <div className={`creator-cover${hasCoverPhoto ? "" : " creator-cover-fallback"}`} style={coverStyle}>
          {profile.status === "active" && (
            <div className="cover-badge">
              <Icon name="checkCircle" size={12} /> Verified Brand
            </div>
          )}
        </div>
        <div className="creator-profile-main">
          <div className="flex justify-between creator-identity-row">
            <div className="flex gap-16 creator-identity">
              <div className="creator-photo">
                {brandProfile?.logo_url ? (
                  <Image src={brandProfile.logo_url} alt={name} fill sizes="132px" />
                ) : (
                  <div className="avatar">{initialsOf(name)}</div>
                )}
                {!isPreview && (
                  <Link href="/brand/profile/edit#brand-identity" className="brand-photo-edit-badge" aria-label="Change logo">
                    <Icon name="image" size={13} />
                  </Link>
                )}
              </div>
              <div>
                <div className="flex items-center gap-8">
                  <h2>{name}</h2>
                  {!isPreview && <span className="badge badge-gold">This is you</span>}
                </div>
                <div className="text-sm text-muted">
                  {profile.username ? `@${profile.username}` : ""}
                  {profile.category ? ` · ${profile.category}` : ""}
                </div>
                {brandProfile?.tagline && (
                  <div className="text-sm mt-8 flex items-center gap-6">
                    {brandProfile.tagline} <Icon name="star" size={13} />
                  </div>
                )}
              </div>
            </div>
            <div className="flex gap-10" style={{ alignItems: "flex-start" }}>
              {isPreview ? (
                <Link href="/brand/profile" className="btn btn-secondary">
                  <Icon name="close" size={15} /> Close Preview
                </Link>
              ) : (
                <>
                  <Link href="/brand/profile?preview=1" className="btn btn-secondary">
                    <Icon name="eye" size={15} /> Preview Profile
                  </Link>
                  <Link href="/brand/profile/edit" className="btn btn-gold">
                    <Icon name="edit" size={15} /> Edit Profile
                  </Link>
                </>
              )}
            </div>
          </div>

          <div className="brand-stat-pills">
            <div className="brand-stat-pill">
              <span className="brand-stat-icon">
                <Icon name="campaigns" size={16} />
              </span>
              <span>
                <b>{campaignCount}</b>
                <br />
                Active Campaigns
              </span>
            </div>
            <div className="brand-stat-pill">
              <span className="brand-stat-icon">
                <Icon name="collab" size={16} />
              </span>
              <span>
                <b>{collabCount ?? 0}</b>
                <br />
                Collaborations
              </span>
            </div>
            <div className="brand-stat-pill">
              <span className="brand-stat-icon success">
                <Icon name="shield" size={16} />
              </span>
              <span>
                <b>{STATUS_LABEL[profile.status] ?? profile.status}</b>
                <br />
                Account Status
              </span>
            </div>
            <div className="brand-stat-pill">
              <span className="brand-stat-icon">
                <Icon name="calendar" size={16} />
              </span>
              <span>
                <b>{fmtDate(profile.created_at)}</b>
                <br />
                Member Since
              </span>
            </div>
          </div>
        </div>
      </div>

      <div className="creator-profile-layout creator-profile-layout-full">
        <div className="creator-profile-content">
          <ProfileTabs
            panels={{
              about: (
                <div className="profile-rich-stack">
                  <div className="card">
                    <div className="card-header">
                      <div className="brand-card-header-title">
                        <span className="brand-card-header-icon">
                          <Icon name="mediakit" size={15} />
                        </span>
                        <h3>Company Story</h3>
                      </div>
                      {!isPreview && (
                        <Link href={editLink("#company-details")!} className="card-link">
                          <Icon name="edit" size={13} /> Edit
                        </Link>
                      )}
                    </div>
                    <p className="profile-lead">{brandProfile?.description || "Add a company description from your profile settings."}</p>
                    {attributes.length > 0 && (
                      <div className="brand-chip-row mt-12">
                        {attributes.map((a) => (
                          <span className="brand-chip" key={a}>
                            {a}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="grid grid-2 gap-16">
                    <div className="card">
                      <div className="card-header">
                        <div className="brand-card-header-title">
                          <span className="brand-card-header-icon tone-purple">
                            <Icon name="building" size={15} />
                          </span>
                          <h3>Industry &amp; Location</h3>
                        </div>
                        {!isPreview && (
                          <Link href={editLink("#company-details")!} className="card-link">
                            <Icon name="edit" size={13} /> Edit
                          </Link>
                        )}
                      </div>
                      <div className="input-row" style={{ flexDirection: "column", gap: 14 }}>
                        <div className="brand-fact-row">
                          <span className="brand-fact-icon">
                            <Icon name="brands" size={15} />
                          </span>
                          <div>
                            <div className="text-xs text-muted">Industry</div>
                            <div className="fw-600 text-sm">{profile.category || "—"}</div>
                          </div>
                        </div>
                        <div className="brand-fact-row">
                          <span className="brand-fact-icon">
                            <Icon name="globe" size={15} />
                          </span>
                          <div>
                            <div className="text-xs text-muted">Headquarters</div>
                            <div className="fw-600 text-sm">{brandProfile?.headquarters || "—"}</div>
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="card">
                      <div className="card-header">
                        <div className="brand-card-header-title">
                          <span className="brand-card-header-icon">
                            <Icon name="star" size={15} />
                          </span>
                          <h3>Brand Highlights</h3>
                        </div>
                        {!isPreview && (
                          <Link href={editLink("#brand-guidelines")!} className="card-link">
                            <Icon name="edit" size={13} /> Edit
                          </Link>
                        )}
                      </div>
                      {highlights.length === 0 ? (
                        <div className="hint">No highlights added yet.</div>
                      ) : (
                        <div className="brand-highlight-grid">
                          {highlights.map((h, i) => (
                            <div className={`brand-highlight-card tone-${i % 4}`} key={i}>
                              <span className="brand-highlight-icon">
                                <Icon name={h.icon as IconName} size={16} />
                              </span>
                              <div className="fw-600 text-sm">{h.title}</div>
                              <div className="text-xs text-muted">{h.sub}</div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  <GalleryPanel urls={gallery} />
                </div>
              ),
              contact: (
                <div className="card">
                  <div className="card-header">
                    <div className="brand-card-header-title">
                      <span className="brand-card-header-icon">
                        <Icon name="creators" size={15} />
                      </span>
                      <h3>Contact Details</h3>
                    </div>
                    {!isPreview && (
                      <Link href={editLink("#contact-details")!} className="card-link">
                        <Icon name="edit" size={13} /> Edit
                      </Link>
                    )}
                  </div>
                  <div className="grid grid-3 profile-social-grid">
                    <div className="card social-profile-card">
                      <div className="flex items-center gap-8">
                        <span className="brand-contact-icon-box">
                          <Icon name="mail" size={15} />
                        </span>
                        <span className="text-xs text-muted">Email</span>
                      </div>
                      <div className="social-handle">{userData.user?.email || "—"}</div>
                    </div>
                    <div className="card social-profile-card">
                      <div className="flex items-center gap-8">
                        <span className="brand-contact-icon-box">
                          <Icon name="phone" size={15} />
                        </span>
                        <span className="text-xs text-muted">Phone</span>
                      </div>
                      <div className="social-handle">
                        {profile.mobile ? (
                          profile.mobile
                        ) : (
                          <>
                            — {!isPreview && <Link href={editLink("#contact-details")!}>Add Phone</Link>}
                          </>
                        )}
                      </div>
                    </div>
                    <div className="card social-profile-card">
                      <div className="flex items-center gap-8">
                        <span className="brand-contact-icon-box">
                          <Icon name="globe" size={15} />
                        </span>
                        <span className="text-xs text-muted">Website</span>
                      </div>
                      <div className="social-handle">
                        {brandProfile?.website ? (
                          brandProfile.website
                        ) : (
                          <>
                            — {!isPreview && <Link href={editLink("#company-details")!}>Add Website</Link>}
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              ),
              social: (
                <div className="card">
                  <div className="card-header">
                    <div className="brand-card-header-title">
                      <span className="brand-card-header-icon">
                        <Icon name="link" size={15} />
                      </span>
                      <h3>Social Links</h3>
                    </div>
                    {!isPreview && (
                      <Link href={editLink("#social-links")!} className="card-link">
                        <Icon name="edit" size={13} /> Edit
                      </Link>
                    )}
                  </div>
                  {socialEntries.length === 0 ? (
                    <EmptyState icon="social" title="No social links yet" desc="Add your social channels from profile settings." compact />
                  ) : (
                    <div className="brand-social-icons-row">
                      {socialEntries.map(([platform, url]) => {
                        const iconFile = SOCIAL_ICON_FILES[platform];
                        return (
                          <a
                            className={`brand-social-icon-tile${iconFile ? "" : " fallback"}`}
                            href={url}
                            target="_blank"
                            rel="noreferrer"
                            key={platform}
                            title={platform}
                            style={iconFile ? undefined : { background: SOCIAL_FALLBACK_COLOR[platform] ?? "#666" }}
                          >
                            {iconFile ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img src={`/icons/${iconFile}`} alt={platform} />
                            ) : (
                              SOCIAL_FALLBACK_LABEL[platform] ?? platform.slice(0, 2).toUpperCase()
                            )}
                          </a>
                        );
                      })}
                      {!isPreview && (
                        <Link href={editLink("#social-links")!} className="brand-social-icon-tile add">
                          <Icon name="plus" size={13} /> Add
                        </Link>
                      )}
                    </div>
                  )}
                </div>
              ),
              documents: (
                <>
                  <BrandVerificationCard profileId={profile.id} country={profile.country} />
                  <div className="mt-16">
                    <DocumentsPanel documents={(documents ?? []) as BrandDocument[]} />
                  </div>
                </>
              ),
              guidelines: (
                <div className="card">
                  <div className="card-header">
                    <div className="brand-card-header-title">
                      <span className="brand-card-header-icon">
                        <Icon name="flag" size={15} />
                      </span>
                      <h3>Brand Guidelines</h3>
                    </div>
                    {!isPreview && (
                      <Link href={editLink("#brand-guidelines")!} className="card-link">
                        <Icon name="edit" size={13} /> Edit
                      </Link>
                    )}
                  </div>
                  <div className="profile-facts" style={{ borderLeft: "none", paddingLeft: 0, display: "grid", gap: 16 }}>
                    <div>
                      <span>Brand Voice</span>
                      <b>{brandProfile?.brand_voice || "—"}</b>
                    </div>
                    <div>
                      <span>Do&apos;s</span>
                      <b>{brandProfile?.brand_dos || "—"}</b>
                    </div>
                    <div>
                      <span>Don&apos;ts</span>
                      <b>{brandProfile?.brand_donts || "—"}</b>
                    </div>
                    <div>
                      <span>Brand Colors</span>
                      <b>{brandProfile?.brand_colors || "—"}</b>
                    </div>
                  </div>
                </div>
              ),
              team: (
                <div className="card">
                  <div className="card-header">
                    <h3>Team</h3>
                  </div>
                  <p className="text-sm text-muted mb-16">
                    Teammates now get their own login for this brand — Admin, Editor or Viewer. {teamInvites?.length ? `(${teamInvites.length} older invite${teamInvites.length === 1 ? "" : "s"} from before are listed there too.)` : ""}
                  </p>
                  <Link href="/brand/team" className="btn btn-gold btn-sm">
                    Manage team
                  </Link>
                </div>
              ),
              preferences: <CountrySettingCard country={profile.country} />,
            }}
          />
        </div>
      </div>
    </div>
  );
}
