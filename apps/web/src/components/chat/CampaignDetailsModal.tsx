"use client";

import { useEffect } from "react";
import { Icon } from "@/components/icons/Icon";
import { RichText } from "@/components/ui/RichText";
import { fmtDate } from "@/lib/format";
import { fmtCurrencyLocalized } from "@/lib/currency";
import { scheduleLine, visitLines } from "@/lib/campaign-schedule";
import { CONTENT_FORMAT_FIELDS, EXECUTION_MODES, FOLLOWER_TIERS } from "@brandgills/shared";
import type { ChatCampaignBrief } from "@/lib/chat-data";

const FOLLOWER_LABEL = Object.fromEntries(FOLLOWER_TIERS.map((t) => [t.value, t.label]));
const EXECUTION_LABEL = Object.fromEntries(EXECUTION_MODES.map((m) => [m.value, m.label]));

/** Each deliverable as "Reel" + "Duration: 30 sec, Count: 1". */
function deliverableRows(brief: ChatCampaignBrief): { name: string; details: string }[] {
  const reqs = brief.contentRequirements ?? [];
  if (reqs.length) {
    return reqs.map((req) => {
      const fields = CONTENT_FORMAT_FIELDS[req.format as keyof typeof CONTENT_FORMAT_FIELDS] ?? [];
      return { name: req.format, details: fields.map((f) => `${f.label}: ${req[f.key] ?? f.defaultValue}`).join(", ") };
    });
  }
  return (brief.deliverablesSummary ?? "")
    .split(/; |, /)
    .filter(Boolean)
    .map((line) => {
      const m = line.match(/^(.+?) \((.+)\)$/);
      return { name: m ? m[1] : line, details: m ? m[2] : "" };
    });
}

interface CampaignDetailsProps {
  brief: ChatCampaignBrief;
  brandName: string;
  /** This deal's offer (per creator), not the campaign's total budget. */
  amount: number | null;
  deadline: string | null;
  country: string | null;
  /** Shown instead of `amount` when it is already a formatted label (Create Campaign's preview). */
  amountLabel?: string;
}

/** The whole campaign brief, opened from the chat (same document look as the agreement popup). */
export function CampaignDetailsModal({ onClose, ...details }: CampaignDetailsProps & { onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="agr-modal-backdrop" onClick={onClose}>
      <div className="agr-modal" role="dialog" aria-modal="true" aria-label={`${details.brief.title}: campaign details`} onClick={(e) => e.stopPropagation()}>
        <button type="button" className="agr-modal-close" onClick={onClose} aria-label="Close">
          <Icon name="close" size={16} />
        </button>
        <div className="agr-modal-body">
          <CampaignDetailsDoc {...details} />
        </div>
        <div className="agr-modal-footer">
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

/** The brief as a document: used by the chat popup and Create Campaign's full-page preview. */
export function CampaignDetailsDoc({ brief, brandName, amount, deadline, country, amountLabel }: CampaignDetailsProps) {
  const isBarter = brief.campaignType === "barter";
  const onsite = brief.executionMode === "onsite";
  const schedule = brief.schedule ?? null;
  const runs = scheduleLine(schedule, brief.startDate ?? null, deadline ?? brief.applicationDeadline);
  const visits = visitLines(brief.visitSlots ?? [], schedule);
  const deliverables = deliverableRows(brief);
  const dueBy = deadline ?? brief.applicationDeadline;
  const money = amountLabel ?? fmtCurrencyLocalized(amount, country);
  const followers =
    brief.minFollowers || brief.maxFollowers
      ? `${brief.minFollowers ? brief.minFollowers.toLocaleString("en-IN") : "0"} – ${brief.maxFollowers ? brief.maxFollowers.toLocaleString("en-IN") : "any"}`
      : null;

  return (
    <>
      <div className="agr-doc-brand">BrandGills · Campaign Details</div>
      <div className="agr-doc-title">
        <div>
          <h2>{brief.title}</h2>
          <div className="text-sm text-muted">
            {brandName}
            {brief.category ? ` · ${brief.category}` : ""}
            {` · ${isBarter ? "Barter campaign" : "Paid campaign"}`}
          </div>
        </div>
        <div className="agr-doc-ref">
          {isBarter ? "In exchange" : "Offer"}
          <b>{isBarter ? brief.barterOffer || "Product / service" : money}</b>
        </div>
      </div>

      {brief.coverUrl && (
        // eslint-disable-next-line @next/next/no-img-element
        <img className="cdm-cover" src={brief.coverUrl} alt="" />
      )}

      <div className="agr-section">
        <div className="agr-section-num">01</div>
        <div className="agr-section-body">
          <h3>About the Campaign</h3>
          {brief.description ? <RichText text={brief.description} className="cdm-text" /> : <p>The brand hasn&apos;t added a description.</p>}
        </div>
      </div>

      <div className="agr-section">
        <div className="agr-section-num">02</div>
        <div className="agr-section-body">
          <h3>Deliverables</h3>
          {brief.platforms.length > 0 && (
            <div className="agr-modal-facts">
              {brief.platforms.map((p) => (
                <span key={p}>
                  <Icon name="social" size={11} /> {p}
                </span>
              ))}
            </div>
          )}
          {deliverables.length ? (
            <div className="campaign-deliverables-list cdm-gap">
              {deliverables.map((d, i) => (
                <div className="campaign-deliverable-item" key={i}>
                  <b>{d.name}</b>
                  {d.details && <span>{d.details}</span>}
                </div>
              ))}
            </div>
          ) : (
            <p>Not specified yet.</p>
          )}
        </div>
      </div>

      <div className="agr-section">
        <div className="agr-section-num">03</div>
        <div className="agr-section-body">
          <h3>Dates {onsite ? "& Visit" : "& Delivery"}</h3>
          <table className="campaign-details-table cdm-gap">
            <tbody>
              <tr>
                <th>How it runs</th>
                <td>{runs ?? (brief.startDate && dueBy ? `${fmtDate(brief.startDate)} to ${fmtDate(dueBy)}` : "Dates agreed with the brand")}</td>
              </tr>
              {brief.startDate && (
                <tr>
                  <th>Starts</th>
                  <td>{fmtDate(brief.startDate)}</td>
                </tr>
              )}
              <tr>
                <th>Deadline</th>
                <td>{dueBy ? fmtDate(dueBy) : "TBD"}</td>
              </tr>
              <tr>
                <th>Execution</th>
                <td>{brief.executionMode ? (EXECUTION_LABEL[brief.executionMode] ?? brief.executionMode) : "—"}</td>
              </tr>
              {onsite && (
                <tr>
                  <th>Venue</th>
                  <td>{brief.visitLocation || brief.location || "Shared by the brand"}</td>
                </tr>
              )}
              {onsite && (
                <tr>
                  <th>Visit times</th>
                  <td>
                    {visits.length ? (
                      <div className="cdm-visits">
                        {visits.map((v) => (
                          <span key={v}>
                            <Icon name="clock" size={12} /> {v}
                          </span>
                        ))}
                      </div>
                    ) : brief.visitDate || brief.visitTime ? (
                      [brief.visitDate ? fmtDate(brief.visitDate) : null, brief.visitTime].filter(Boolean).join(" · ")
                    ) : (
                      "To be scheduled with the brand"
                    )}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="agr-section">
        <div className="agr-section-num">04</div>
        <div className="agr-section-body">
          <h3>Payment</h3>
          {isBarter ? (
            <p>Barter: no money changes hands.{brief.barterOffer ? ` In exchange: ${brief.barterOffer}` : ""}</p>
          ) : (
            <p>
              {money && money !== "—" ? `${money} for this collaboration.` : "Paid collaboration: the amount shows here once the budget is set."} The brand secures it with BrandGills before work starts, and it is released after the content is approved.
            </p>
          )}
        </div>
      </div>

      <div className="agr-section">
        <div className="agr-section-num">05</div>
        <div className="agr-section-body">
          <h3>Who Can Join</h3>
          <table className="campaign-details-table cdm-gap">
            <tbody>
              <tr>
                <th>Follower tier</th>
                <td>{brief.followerTier ? (FOLLOWER_LABEL[brief.followerTier] ?? brief.followerTier) : "Any"}</td>
              </tr>
              {followers && (
                <tr>
                  <th>Followers</th>
                  <td>{followers}</td>
                </tr>
              )}
              {brief.minEngagement != null && (
                <tr>
                  <th>Engagement</th>
                  <td>{brief.minEngagement}% or more</td>
                </tr>
              )}
              {!!brief.languages?.length && (
                <tr>
                  <th>Languages</th>
                  <td>{brief.languages.join(", ")}</td>
                </tr>
              )}
              <tr>
                <th>Location</th>
                <td>{brief.location || "Any"}</td>
              </tr>
              {!!brief.audienceLocations?.length && (
                <tr>
                  <th>Audience in</th>
                  <td>{brief.audienceLocations.join(", ")}</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
