import type { CSSProperties } from "react";
import type { AgeBand } from "@brandgills/shared";
import { EmptyState } from "@/components/ui/EmptyState";

const SEGMENT_COLORS = ["age-segment-0", "age-segment-1", "age-segment-2", "age-segment-3"];

export function AudienceInsights({ genderFemalePct, ageBands }: { genderFemalePct: number | null; ageBands: AgeBand[] | null }) {
  const hasGender = genderFemalePct !== null;
  const hasAge = !!ageBands && ageBands.length > 0;

  if (!hasGender && !hasAge) {
    return (
      <div className="card">
        <EmptyState
          icon="reports"
          title="No audience insights yet"
          desc="Add your gender split and age bands from your profile settings so brands can see who you reach."
          compact
        />
      </div>
    );
  }

  const female = genderFemalePct ?? 0;
  const male = 100 - female;
  const genderHeadline = female >= 60 ? "Strong female audience" : male >= 60 ? "Strong male audience" : "Balanced audience";

  const under35 = hasAge ? (ageBands ?? []).filter((b) => b.k === "18-24" || b.k === "25-34").reduce((s, b) => s + b.v, 0) : 0;

  return (
    <div className="audience-story-grid">
      <div className="card audience-story-card">
        <div className="insight-card-head">
          <div>
            <span>Gender affinity</span>
            <h3>{hasGender ? genderHeadline : "Not added yet"}</h3>
          </div>
          {hasGender && <span className="insight-confidence">Self-reported</span>}
        </div>
        {hasGender ? (
          <>
            <div className="gender-insight-body">
              <div className="gender-donut" style={{ "--female": female } as CSSProperties}>
                <div>
                  <b>{female}%</b>
                  <span>Female</span>
                </div>
              </div>
              <div className="gender-legend">
                <div>
                  <i className="female" />
                  <span>Female</span>
                  <b>{female}%</b>
                </div>
                <div>
                  <i className="male" />
                  <span>Male</span>
                  <b>{male}%</b>
                </div>
              </div>
            </div>
            <p className="insight-explainer">
              Use this split to help brands see whether their target audience matches yours before they reach out.
            </p>
          </>
        ) : (
          <div className="text-sm text-muted mt-16">Add your gender split from your profile settings.</div>
        )}
      </div>
      <div className="card audience-story-card">
        <div className="insight-card-head">
          <div>
            <span>Age concentration</span>
            <h3>{hasAge ? `${Math.round(under35)}% are under 35` : "Not added yet"}</h3>
          </div>
          {hasAge && <span className="insight-confidence">Self-reported</span>}
        </div>
        {hasAge ? (
          <div className="age-distribution">
            <div className="age-segments">
              {(ageBands ?? []).map((b, i) => (
                <i key={b.k} className={`age-segment ${SEGMENT_COLORS[i % SEGMENT_COLORS.length]}`} style={{ width: `${b.v}%` }} title={`${b.k}: ${b.v}%`} />
              ))}
            </div>
            {(ageBands ?? []).map((b) => (
              <div className="audience-age-row" key={b.k}>
                <span>{b.k}</span>
                <div className="age-meter">
                  <i style={{ width: `${b.v}%` }} />
                </div>
                <b>{b.v}%</b>
              </div>
            ))}
          </div>
        ) : (
          <div className="text-sm text-muted mt-16">Add your age band split from your profile settings.</div>
        )}
      </div>
    </div>
  );
}
