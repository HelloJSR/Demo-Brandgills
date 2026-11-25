import Link from "next/link";
import { RichText } from "@/components/ui/RichText";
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
import { fmtDate } from "@/lib/format";
import { COUNTRY_OPTIONS, fmtCurrencyLocalized } from "@/lib/currency";
import { getPublicProfilesByIds } from "@/lib/collaboration-data";
import { missingRequired, requirementsFor, uploadedDocs } from "@/lib/verification";
import { getBrandCampaigns, summarizeCampaigns } from "@/lib/campaign-data";
import { orgLabel } from "@/lib/portal";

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
  const [{ data: collabRows }, { data: reviewRows }, verifReqs, verifDocs] = await Promise.all([
    supabase.from("collaborations").select("id, creator_id, stage, amount, created_at").eq("brand_id", profile.id).order("created_at", { ascending: false }).limit(500),
    supabase.from("reviews").select("rating").eq("reviewee_id", profile.id).limit(500),
    requirementsFor("brand", profile.country),
    uploadedDocs(profile.id, "brand"),
  ]);
  const collabs = (collabRows ?? []) as { id: string; creator_id: string; stage: string; amount: number | null; created_at: string }[];
  const DONE = new Set(["completion", "rating"]);
  const CLOSED = new Set(["completion", "rating", "cancelled", "declined"]);
  const creatorsWorkedWith = new Set(collabs.map((c) => c.creator_id)).size;
  const paidToCreators = collabs.filter((c) => DONE.has(c.stage)).reduce((a, c) => a + Number(c.amount ?? 0), 0);
  const activeCollabs = collabs.filter((c) => !CLOSED.has(c.stage)).length;
  const ratings = ((reviewRows ?? []) as { rating: number }[]).map((x) => Number(x.rating));
  const avgRating = ratings.length ? Math.round((ratings.reduce((a, b) => a + b, 0) / ratings.length) * 10) / 10 : null;
  const recentCollabs = collabs.slice(0, 5);
  const creatorNames = await getPublicProfilesByIds(recentCollabs.map((c) => c.creator_id));
  const verificationMissing = missingRequired(verifReqs, verifDocs).length;
  const countryName = COUNTRY_OPTIONS.find((c) => c.code === profile.country)?.label ?? null;

  const name = profile.business_name || profile.full_name || profile.username || orgLabel(profile);
  const org = orgLabel(profile);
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
  const strength: { label: string; done: boolean; href: string }[] = [
    { label: "Logo", done: !!brandProfile?.logo_url, href: "/brand/profile/edit#brand-identity" },
    { label: "Cover photo", done: !!brandProfile?.cover_url, href: "/brand/profile/edit#brand-identity" },
    { label: "Tagline", done: !!brandProfile?.tagline, href: "/brand/profile/edit#company-details" },
    { label: "Company story", done: !!brandProfile?.description, href: "/brand/profile/edit#company-details" },
    { label: "Website", done: !!brandProfile?.website, href: "/brand/profile/edit#company-details" },
    { label: "Headquarters", done: !!brandProfile?.headquarters, href: "/brand/profile/edit#company-details" },
    { label: "Social links", done: socialEntries.length > 0, href: "/brand/profile/edit#social-links" },
    { label: `${org} highlights`, done: highlights.length > 0, href: "/brand/profile/edit#brand-guidelines" },
    { label: `${org} guidelines`, done: !!brandProfile?.brand_voice, href: "/brand/profile/edit#brand-guidelines" },
    { label: "Gallery", done: gallery.length > 0, href: "/brand/profile" },
    { label: "Verification documents", done: verificationMissing === 0 && verifDocs.length > 0, href: "/brand/profile#documents" },
  ];
  const strengthPct = Math.round((strength.filter((x) => x.done).length / strength.length) * 100);

  return (
    <div>
      <div className="creator-profile-shell">
        <div className={`creator-cover${hasCoverPhoto ? "" : " creator-cover-fallback"}`} style={coverStyle}>
          {profile.status === "active" && (
            <div className="cover-badge">
              <Icon name="checkCircle" size={12} /> Verified {org}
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
                  <div className="avatar"><Icon name="creators" size={40} /></div>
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

          <div className="bp-stats">
            {[
              { icon: "campaigns" as IconName, value: String(campaigns.length), label: `Campaigns · ${campaignCount} live` },
              { icon: "collab" as IconName, value: String(collabCount ?? 0), label: `Collaborations · ${activeCollabs} active` },
              { icon: "creators" as IconName, value: String(creatorsWorkedWith), label: "Creators worked with" },
              { icon: "wallet" as IconName, value: fmtCurrencyLocalized(paidToCreators, profile.country), label: "Paid to creators" },
              { icon: "star" as IconName, value: avgRating != null ? `${avgRating} ★` : "—", label: ratings.length ? `${ratings.length} creator review${ratings.length === 1 ? "" : "s"}` : "No reviews yet" },
              { icon: "shield" as IconName, value: STATUS_LABEL[profile.status] ?? profile.status, label: `Member since ${fmtDate(profile.created_at)}`, tone: "success" },
            ].map((st) => (
              <div className="bp-stat" key={st.label}>
                <span className={`brand-stat-icon${st.tone ? ` ${st.tone}` : ""}`}>
                  <Icon name={st.icon} size={16} />
                </span>
                <span>
                  <b>{st.value}</b>
                  <small>{st.label}</small>
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className={`bp-overview${isPreview ? " preview" : ""}`}>
        {!isPreview && (
          <div className="card bp-strength">
            <div className="card-header">
              <h3>Profile strength</h3>
              <b className="bp-strength-pct">{strengthPct}%</b>
            </div>
            <div className="bp-strength-bar">
              <span style={{ width: `${strengthPct}%` }} />
            </div>
            <p className="text-xs text-muted mt-8">
              {strengthPct === 100 ? "Everything creators look for is filled in." : "Complete profiles get more applications from creators."}
            </p>
            <ul className="bp-checklist">
              {strength.map((x) => (
                <li key={x.label} className={x.done ? "done" : ""}>
                  <Icon name={x.done ? "checkCircle" : "plus"} size={13} />
                  {x.done ? (
                    <span>{x.label}</span>
                  ) : (
                    <Link href={x.href}>{x.label}</Link>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}
        <div className="card bp-glance">
          <div className="card-header">
            <h3>At a glance</h3>
          </div>
          <dl className="bp-facts">
            <div>
              <dt>
                <Icon name="globe" size={13} /> Website
              </dt>
              <dd>
                {brandProfile?.website ? (
                  <a className="link" href={brandProfile.website} target="_blank" rel="noreferrer noopener">
                    {brandProfile.website.replace(/^https?:\/\//, "")}
                  </a>
                ) : (
                  "—"
                )}
              </dd>
            </div>
            <div>
              <dt>
                <Icon name="building" size={13} /> Headquarters
              </dt>
              <dd>{brandProfile?.headquarters || "—"}</dd>
            </div>
            <div>
              <dt>
                <Icon name="flag" size={13} /> Country
              </dt>
              <dd>{countryName ?? "—"}</dd>
            </div>
            <div>
              <dt>
                <Icon name="brands" size={13} /> Industry
              </dt>
              <dd>{profile.category || "—"}</dd>
            </div>
            <div>
              <dt>
                <Icon name="calendar" size={13} /> Member since
              </dt>
              <dd>{fmtDate(profile.created_at)}</dd>
            </div>
            <div>
              <dt>
                <Icon name="shield" size={13} /> Verification
              </dt>
              <dd>{verifDocs.length === 0 ? "Documents not uploaded" : verificationMissing ? `${verificationMissing} required document${verificationMissing === 1 ? "" : "s"} missing` : "Documents uploaded"}</dd>
            </div>
          </dl>
          {socialEntries.length > 0 && (
            <div className="bp-socials">
              {socialEntries.map(([platform, url]) => (
                <a key={platform} href={url} target="_blank" rel="noreferrer noopener" className="bp-social">
                  {platform}
                </a>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="creator-profile-layout creator-profile-layout-full">
        <div className="creator-profile-content">
          <ProfileTabs
            org={org}
            panels={{
              about: (
                <div className="profile-rich-stack brand-profile-stack">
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
                    {brandProfile?.description ? <RichText text={brandProfile.description} className="profile-lead" /> : <p className="profile-lead">Add a company description from your profile settings.</p>}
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
                          <h3>{org} Highlights</h3>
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

                  <div className="grid grid-2 gap-16">
                    <div className="card">
                      <div className="card-header">
                        <div className="brand-card-header-title">
                          <span className="brand-card-header-icon">
                            <Icon name="campaigns" size={15} />
                          </span>
                          <h3>Recent campaigns</h3>
                        </div>
                        {!isPreview && (
                          <Link href="/brand/campaigns" className="card-link">
                            All campaigns
                          </Link>
                        )}
                      </div>
                      {campaigns.length === 0 ? (
                        <div className="hint">No campaigns yet.</div>
                      ) : (
                        <table className="dtable bp-table">
                          <thead>
                            <tr>
                              <th>Campaign</th>
                              <th>Status</th>
                              <th>Posted</th>
                            </tr>
                          </thead>
                          <tbody>
                            {campaigns.slice(0, 5).map((c) => (
                              <tr key={c.id}>
                                <td>{isPreview ? c.title : <Link className="link" href={`/brand/campaigns/${c.id}`}>{c.title}</Link>}</td>
                                <td>
                                  <span className="badge badge-neutral" style={{ textTransform: "capitalize" }}>
                                    {c.status.replace(/_/g, " ")}
                                  </span>
                                </td>
                                <td>{fmtDate(c.created_at)}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      )}
                    </div>
                    <div className="card">
                      <div className="card-header">
                        <div className="brand-card-header-title">
                          <span className="brand-card-header-icon">
                            <Icon name="collab" size={15} />
                          </span>
                          <h3>Recent collaborations</h3>
                        </div>
                        {!isPreview && (
                          <Link href="/brand/collaborations" className="card-link">
                            All collaborations
                          </Link>
                        )}
                      </div>
                      {recentCollabs.length === 0 ? (
                        <div className="hint">No collaborations yet.</div>
                      ) : (
                        <table className="dtable bp-table">
                          <thead>
                            <tr>
                              <th>Creator</th>
                              <th>Stage</th>
                              <th>Amount</th>
                            </tr>
                          </thead>
                          <tbody>
                            {recentCollabs.map((c) => {
                              const cr = creatorNames.get(c.creator_id);
                              const nm = cr?.full_name || cr?.username || "Creator";
                              return (
                                <tr key={c.id}>
                                  <td>{isPreview ? nm : <Link className="link" href={`/brand/collaborations/${c.id}`}>{nm}</Link>}</td>
                                  <td style={{ textTransform: "capitalize" }}>{c.stage.replace(/_/g, " ")}</td>
                                  <td>{fmtCurrencyLocalized(Number(c.amount ?? 0), profile.country)}</td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      )}
                    </div>
                  </div>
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
                    {/* E-mail and phone are private: only the account and the BrandGills team see them, never creators. */}
                    {!isPreview && (
                      <div className="card social-profile-card">
                        <div className="flex items-center gap-8">
                          <span className="brand-contact-icon-box">
                            <Icon name="mail" size={15} />
                          </span>
                          <span className="text-xs text-muted">Email · private</span>
                        </div>
                        <div className="social-handle">{userData.user?.email || "—"}</div>
                      </div>
                    )}
                    {!isPreview && (
                      <div className="card social-profile-card">
                        <div className="flex items-center gap-8">
                          <span className="brand-contact-icon-box">
                            <Icon name="phone" size={15} />
                          </span>
                          <span className="text-xs text-muted">Phone · private</span>
                        </div>
                        <div className="social-handle">
                          {profile.mobile ? (
                            profile.mobile
                          ) : (
                            <>
                              — <Link href={editLink("#contact-details")!}>Add Phone</Link>
                            </>
                          )}
                        </div>
                      </div>
                    )}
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
                      <h3>{org} Guidelines</h3>
                    </div>
                    {!isPreview && (
                      <Link href={editLink("#brand-guidelines")!} className="card-link">
                        <Icon name="edit" size={13} /> Edit
                      </Link>
                    )}
                  </div>
                  <div className="profile-facts" style={{ borderLeft: "none", paddingLeft: 0, display: "grid", gap: 16 }}>
                    <div>
                      <span>{org} Voice</span>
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
                      <span>{org} Colors</span>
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
