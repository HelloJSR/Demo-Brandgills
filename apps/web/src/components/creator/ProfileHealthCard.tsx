import Link from "next/link";
import { Icon } from "@/components/icons/Icon";
import type { HealthStatus, ProfileHealth } from "@/lib/profile-health";

// Creator → Reports → Profile Health: overall score ring, the top fixes, and
// every check grouped by area with a direct link to fix it.

const STATUS_LABEL: Record<HealthStatus, string> = { done: "Done", warn: "Needs work", missing: "Missing" };

function Ring({ score }: { score: number }) {
  const R = 46;
  const C = 2 * Math.PI * R;
  const tone = score >= 85 ? "great" : score >= 65 ? "good" : score >= 40 ? "mid" : "low";
  return (
    <div className={`ph-ring is-${tone}`}>
      <svg viewBox="0 0 110 110" width="132" height="132" aria-hidden>
        <circle cx="55" cy="55" r={R} className="ph-ring-bg" />
        <circle cx="55" cy="55" r={R} className="ph-ring-fg" strokeDasharray={`${((score / 100) * C).toFixed(1)} ${C.toFixed(1)}`} transform="rotate(-90 55 55)" />
      </svg>
      <span className="ph-ring-num">
        <b>{score}</b>
        <small>/ 100</small>
      </span>
    </div>
  );
}

function StatusDot({ status }: { status: HealthStatus }) {
  return (
    <span className={`phx-dot is-${status}`} aria-label={STATUS_LABEL[status]}>
      <Icon name={status === "done" ? "check" : status === "warn" ? "warning" : "plus"} size={11} />
    </span>
  );
}

export function ProfileHealthCard({ health }: { health: ProfileHealth }) {
  const todo = health.total - health.done;
  return (
    <section className="phx card" id="profile-health">
      <div className="phx-top">
        <Ring score={health.score} />
        <div className="phx-summary">
          <span className="phx-eyebrow">
            <Icon name="shield" size={12} /> Profile Health
          </span>
          <h3>
            Your profile is <em className={`phx-grade is-${health.grade.replace(/\s+/g, "-").toLowerCase()}`}>{health.grade}</em>
          </h3>
          <p>
            {health.done} of {health.total} checks complete
            {todo > 0 ? ` — fix ${todo === 1 ? "the last one" : `the remaining ${todo}`} to get shortlisted more by brands.` : " — brands see a complete, trusted profile."}
          </p>
          <div className="phx-groups">
            {health.groups.map((g) => (
              <a key={g.key} href={`#ph-${g.key}`} className="phx-gbar">
                <span>
                  <Icon name={g.icon} size={12} /> {g.title}
                </span>
                <i>
                  <b style={{ width: `${g.score}%` }} />
                </i>
                <em>{g.score}%</em>
              </a>
            ))}
          </div>
        </div>

        <div className="phx-prio">
          <div className="phx-prio-head">
            <Icon name="target" size={13} /> Top fixes
          </div>
          {health.priorities.length ? (
            <ol>
              {health.priorities.map((p, i) => (
                <li key={p.key}>
                  <span className="phx-prio-n">{i + 1}</span>
                  <span className="phx-prio-main">
                    <b>{p.label}</b>
                    <small>{p.detail}</small>
                  </span>
                  <Link href={p.href} className="btn btn-gold btn-sm">
                    {p.cta}
                  </Link>
                </li>
              ))}
            </ol>
          ) : (
            <div className="phx-allset">
              <Icon name="checkCircle" size={22} />
              <b>Everything is in place</b>
              <small>Keep your stats synced and add new work as you go.</small>
            </div>
          )}
        </div>
      </div>

      <div className="phx-grid">
        {health.groups.map((g) => (
          <div className="phx-group" key={g.key} id={`ph-${g.key}`}>
            <div className="phx-group-head">
              <span className="phx-group-ic">
                <Icon name={g.icon} size={14} />
              </span>
              <b>{g.title}</b>
              <em>{g.score}%</em>
            </div>
            <ul>
              {g.checks.map((ch) => (
                <li key={ch.key} className={`is-${ch.status}`}>
                  <StatusDot status={ch.status} />
                  <span className="phx-check">
                    <b>{ch.label}</b>
                    <small>{ch.detail}</small>
                  </span>
                  {ch.status !== "done" && (
                    <Link href={ch.href} className="phx-fix">
                      {ch.cta} <Icon name="chevronRight" size={11} />
                    </Link>
                  )}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </section>
  );
}
