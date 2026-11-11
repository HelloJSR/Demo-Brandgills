"use client";

import { useRef, useState } from "react";
import { RichText } from "@/components/ui/RichText";
import { createPortal } from "react-dom";
import { Icon } from "@/components/icons/Icon";
import { payForClientFeature } from "@/lib/actions/features";
import { PlatformBadge } from "@/components/creator/PlatformBadge";
import { fmtCurrencyLocalized } from "@/lib/currency";
import { fmtNumber } from "@/lib/format";
import type { CreatorService } from "@brandgills/shared";

export interface MediaKitPdfData {
  name: string;
  avatarUrl: string | null;
  verified: boolean;
  handle: string | null;
  location: string | null;
  bio: string | null;
  phone: string | null;
  email: string | null;
  country: string | null;
  availability: string;
  priceFrom: number | null;
  categories: string[];
  languages: string[];
  topCities: string[];
  totalFollowers: number;
  onTimeRate: { pct: number | null; total: number };
  engagementPct: number;
  avgRating: number;
  ratingCount: number;
  socialAccounts: { platform: string; handle: string | null; followers: number; engagement: number }[];
  services: CreatorService[];
  portfolioItems: { brand_name: string; campaign_name: string | null; platform: string | null; result_text: string | null; cover_url: string | null }[];
  reviews: { rating: number; comment: string | null; reviewerName: string }[];
}

function slugify(name: string) {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "") || "creator";
}

export function MediaKitPdfPreview({ data, onClose }: { data: MediaKitPdfData; onClose: () => void }) {
  const docRef = useRef<HTMLDivElement>(null);
  const [downloading, setDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  async function handleDownload() {
    if (!docRef.current) return;
    setDownloading(true);
    setDownloadError(null);
    try {
      // Access Control: the PDF may be turned off or cost credits — checked
      // (and charged) on the server before anything is generated.
      const gate = await payForClientFeature("creator.media_kit_pdf");
      if (!gate.ok) {
        setDownloadError(gate.error);
        return;
      }
      const [{ default: html2canvas }, { jsPDF }] = await Promise.all([import("html2canvas"), import("jspdf")]);
      const canvas = await html2canvas(docRef.current, { scale: 2, useCORS: true, backgroundColor: "#050505" });
      const imgData = canvas.toDataURL("image/png");

      // A single page sized to the document's own height, not fixed A4 pages
      // sliced up — this is a one-pager media kit, so pagination math would
      // either cut content mid-section or leave a near-blank trailing page
      // whenever the content doesn't land exactly on an A4 boundary.
      const PX_TO_PT = 0.75; // 1 CSS px = 1/96in = 0.75pt
      const pageWidthPt = docRef.current.offsetWidth * PX_TO_PT;
      const pageHeightPt = docRef.current.offsetHeight * PX_TO_PT;

      const pdf = new jsPDF({ unit: "pt", format: [pageWidthPt, pageHeightPt] });
      pdf.addImage(imgData, "PNG", 0, 0, pageWidthPt, pageHeightPt);
      pdf.save(`MediaKit-${slugify(data.name)}.pdf`);
    } finally {
      setDownloading(false);
    }
  }

  const deliverableLinesOf = (s: CreatorService) =>
    (s.deliverables ?? "")
      .split(/[,\n]/)
      .map((d) => d.trim())
      .filter(Boolean);

  const primaryPlatform = data.socialAccounts.length > 0 ? [...data.socialAccounts].sort((a, b) => b.followers - a.followers)[0] : null;

  return createPortal(
    <div className="pdfkit-overlay" onClick={onClose}>
      <div className="pdfkit-shell" onClick={(e) => e.stopPropagation()}>
        <div className="pdfkit-toolbar">
          <div className="pdfkit-toolbar-title">
            <Icon name="mediakit" size={16} /> <span>Digital Media Kit Preview &amp; PDF Export</span>
          </div>
          <div className="pdfkit-toolbar-actions">
            <button className="btn btn-gold btn-sm" type="button" onClick={handleDownload} disabled={downloading}>
              <Icon name="download" size={14} /> {downloading ? "Preparing…" : "Download PDF"}
            </button>
            {downloadError && <span className="unlock-error">{downloadError}</span>}
            <button className="icon-btn" type="button" title="Close" onClick={onClose}>
              <Icon name="close" size={15} />
            </button>
          </div>
        </div>

        <div className="pdfkit-scroll">
          <div className="pdfkit-doc" ref={docRef}>
            {/* Identity */}
            <div className="pdfkit-doc-head">
              <div className="pdfkit-avatar" style={data.avatarUrl ? { backgroundImage: `url('${data.avatarUrl}')` } : undefined}>
                {!data.avatarUrl && <Icon name="creators" size={32} />}
              </div>
              <div className="pdfkit-identity">
                <div className="pdfkit-name-row">
                  <h2>{data.name}</h2>
                  {data.verified && (
                    <span className="pdfkit-verified">
                      <Icon name="checkCircle" size={11} /> <span>Verified</span>
                    </span>
                  )}
                  <span className="pdfkit-availability">{data.availability}</span>
                </div>
                <div className="pdfkit-handle-row">
                  {data.handle ? `@${data.handle}` : ""}
                  {data.location ? ` · ${data.location}` : ""}
                  {data.priceFrom ? ` · Starting at ${fmtCurrencyLocalized(data.priceFrom, data.country)}` : ""}
                </div>
                {data.bio && <p className="pdfkit-bio">{data.bio}</p>}
                <div className="pdfkit-contact-row">
                  {data.phone && (
                    <span>
                      <Icon name="phone" size={11} /> <span>{data.phone}</span>
                    </span>
                  )}
                  {data.email && (
                    <span>
                      <Icon name="mail" size={11} /> <span>{data.email}</span>
                    </span>
                  )}
                </div>
              </div>
              {primaryPlatform && (
                <div className="pdfkit-primary-platform">
                  <span>Primary Platform</span>
                  <b>{primaryPlatform.platform}</b>
                  <small>{fmtNumber(data.totalFollowers)} Total Audience</small>
                </div>
              )}
            </div>

            {/* Headline stats */}
            <div className="pdfkit-stats">
              <div>
                <span>Total Reach</span>
                <b>{fmtNumber(data.totalFollowers)}</b>
              </div>
              <div>
                <span>On-Time Posting Rate</span>
                <b className="pdfkit-stat-good">{data.onTimeRate.pct !== null ? `${data.onTimeRate.pct}%` : "—"}</b>
              </div>
              <div>
                <span>Engagement Rate</span>
                <b className="pdfkit-stat-gold">{data.engagementPct}%</b>
              </div>
              <div>
                <span>Avg. Brand Rating</span>
                <b className="pdfkit-stat-gold">{data.ratingCount > 0 ? `${data.avgRating.toFixed(1)} ★` : "—"}</b>
              </div>
            </div>

            {/* Focus / audience */}
            {(data.categories.length > 0 || data.languages.length > 0 || data.topCities.length > 0) && (
              <div className="pdfkit-focus-row">
                {data.categories.length > 0 && (
                  <div>
                    <span>Content Focus</span>
                    <b>{data.categories.join(", ")}</b>
                  </div>
                )}
                {data.languages.length > 0 && (
                  <div>
                    <span>Languages</span>
                    <b>{data.languages.join(", ")}</b>
                  </div>
                )}
                {data.topCities.length > 0 && (
                  <div>
                    <span>Top Audience Cities</span>
                    <b>{data.topCities.join(", ")}</b>
                  </div>
                )}
              </div>
            )}

            {/* Social channels */}
            {data.socialAccounts.length > 0 && (
              <>
                <div className="pdfkit-section-title">
                  <Icon name="social" size={13} /> <span>CONNECTED SOCIAL CHANNELS</span>
                </div>
                <div className="pdfkit-channel-grid">
                  {data.socialAccounts.map((a) => (
                    <div className="pdfkit-channel-tile" key={a.platform}>
                      <div className="pdfkit-channel-tile-top">
                        <span className="pdfkit-channel-icon">
                          <PlatformBadge name={a.platform} iconOnly />
                        </span>
                        <div className="pdfkit-channel-name-block">
                          <b>{a.platform}</b>
                          <span>{a.handle || "—"}</span>
                        </div>
                        {a.platform === primaryPlatform?.platform && <span className="pdfkit-channel-primary-badge">Primary</span>}
                      </div>
                      <div className="pdfkit-channel-followers">{fmtNumber(a.followers)}</div>
                      <div className="pdfkit-channel-sub">Followers</div>
                      <span className="pdfkit-channel-er">
                        <Icon name="trendUp" size={11} /> <span>{a.engagement}% Engagement</span>
                      </span>
                    </div>
                  ))}
                </div>
              </>
            )}

            {/* Rate card */}
            <div className="pdfkit-section-title">
              <Icon name="star" size={13} /> <span>OFFICIAL CAMPAIGN PACKAGES &amp; RATES</span>
            </div>
            {data.services.length === 0 ? (
              <p className="pdfkit-empty">No packages published yet.</p>
            ) : (
              <div className="pdfkit-package-grid">
                {data.services.map((s) => {
                  const deliverableLines = deliverableLinesOf(s);
                  return (
                    <div className="pdfkit-package" key={s.id}>
                      <div className="pdfkit-package-top">
                        {s.category ? <span className="pdfkit-package-tag">{s.category}</span> : <span />}
                        <b>{fmtCurrencyLocalized(s.price, data.country)}</b>
                      </div>
                      <div className="pdfkit-package-name">{s.name}</div>
                      {s.turnaround_days && <div className="pdfkit-package-turnaround">{s.turnaround_days} Day Delivery</div>}
                      {s.description && <RichText text={s.description} className="pdfkit-package-desc" />}
                      {deliverableLines.length > 0 && (
                        <ul>
                          {deliverableLines.map((d) => (
                            <li key={d}>
                              <Icon name="checkCircle" size={11} /> <span>{d}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                      {s.addon_label && (
                        <div className="pdfkit-package-addon">
                          +{s.addon_label} Addon{s.addon_price ? `: ${fmtCurrencyLocalized(s.addon_price, data.country)}` : ""}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {/* Selected work */}
            {data.portfolioItems.length > 0 && (
              <>
                <div className="pdfkit-section-title">
                  <Icon name="mediakit" size={13} /> <span>SELECTED BRAND WORK</span>
                </div>
                <div className="pdfkit-portfolio-grid">
                  {data.portfolioItems.slice(0, 4).map((p, i) => (
                    <div className="pdfkit-portfolio-item" key={i}>
                      <b>{p.campaign_name || p.brand_name}</b>
                      <span>
                        {p.brand_name}
                        {p.platform ? ` · ${p.platform}` : ""}
                      </span>
                      {p.result_text && <div className="pdfkit-portfolio-result">{p.result_text}</div>}
                    </div>
                  ))}
                </div>
              </>
            )}

            {/* Testimonials */}
            {data.reviews.length > 0 && (
              <>
                <div className="pdfkit-section-title">
                  <Icon name="chat" size={13} /> <span>BRAND TESTIMONIALS</span>
                </div>
                <div className="pdfkit-testimonial-grid">
                  {data.reviews.slice(0, 3).map((r, i) => (
                    <div className="pdfkit-testimonial" key={i}>
                      <div className="pdfkit-testimonial-top">
                        <b>{r.reviewerName}</b>
                        <span>{r.rating} ★</span>
                      </div>
                      {r.comment && <p>&ldquo;{r.comment}&rdquo;</p>}
                    </div>
                  ))}
                </div>
              </>
            )}

            <div className="pdfkit-footer pdfkit-brand-foot">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/brand/logo-light-text.png" alt="BrandGills AI" />
              <span>
                BrandGills Ventures F.Z.E. · brandgills.ai · {new Date().toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
