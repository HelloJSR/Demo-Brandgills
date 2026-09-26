import Link from "next/link";
import { Icon } from "@/components/icons/Icon";
import type { InfluencerScore } from "@/lib/influencer-score";

const PART_LINK: Record<string, string> = {
  reach: "/creator/social",
  engagement: "/creator/social",
  profile: "/creator/profile/edit",
  verified: "/creator/profile",
  experience: "/creator/campaigns",
  rating: "/creator/collaborations",
  ontime: "/creator/deliverables",
};

/** BrandGills Influencer Score: gauge, breakdown, awards and the next step. */
export function InfluencerScoreCard({ data, compact = false, publicView = false }: { data: InfluencerScore; compact?: boolean; publicView?: boolean }) {
  const r = 52;
  const c = 2 * Math.PI * r;
  const dash = (Math.min(100, data.score) / 100) * c;

  return (
    <section className={`isc${compact ? " compact" : ""}`}>
      <div className="isc-top">
        <div className="isc-gauge" aria-label={`Influencer score ${data.score} out of 100`}>
          <svg viewBox="0 0 120 120">
            <defs>
              <linearGradient id="isc-grad" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#fbe3a0" />
                <stop offset="55%" stopColor="#e0b35c" />
                <stop offset="100%" stopColor="#b3822f" />
              </linearGradient>
            </defs>
            <circle cx="60" cy="60" r={r} className="isc-track" />
            <circle cx="60" cy="60" r={r} className="isc-value" strokeDasharray={`${dash} ${c}`} transform="rotate(-90 60 60)" />
          </svg>
          <div className="isc-num">
            <b>{data.score}</b>
            <small>/ 100</small>
          </div>
        </div>
        <div className="isc-head">
          <span className="isc-eyebrow">BrandGills Influencer Score</span>
          <b className={`isc-tier tier-${data.tier.toLowerCase()}`}>{data.tier}</b>
          <p>
            {publicView
              ? "Calculated by BrandGills from connected channel stats, brand ratings and collaboration history."
              : "Brands see this on your media kit. It's built only from your real stats and collaboration history."}
          </p>
          {!publicView && data.nextStep && (
            <Link href={PART_LINK[data.nextStep.key] ?? "/creator/profile"} className="isc-next">
              <Icon name="trendUp" size={13} /> Boost it: {data.nextStep.hint}
            </Link>
          )}
        </div>
      </div>

      {!compact && (
        <div className="isc-parts">
          {data.parts.map((p) => (
            <div className="isc-part" key={p.key}>
              <div className="isc-part-top">
                <span>{p.label}</span>
                <b>
                  {Math.round(p.points)}/{p.max}
                </b>
              </div>
              <div className="isc-bar">
                <i style={{ width: `${(p.points / p.max) * 100}%` }} />
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="isc-awards">
        <span className="isc-eyebrow">Awards</span>
        {data.awards.length === 0 ? (
          <p className="isc-none">{publicView ? "No awards yet." : "Complete your first collaboration to earn your first award."}</p>
        ) : (
          <div className="isc-award-list">
            {data.awards.map((a) => (
              <span className="isc-award" key={a.key} title={a.description}>
                <Icon name={a.icon} size={13} /> {a.title}
              </span>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
