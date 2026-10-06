import { Icon, type IconName } from "@/components/icons/Icon";

// Creator → Reports → "Creator Profile Health" banner: photo, verdict, the
// overall score ring, five scored areas with a status mark, and a short note.

export interface HealthMetric {
  label: string;
  icon: IconName;
  /** 0–100 */
  value: number;
}

function verdict(score: number) {
  if (score >= 85) return { badge: "Excellent Performance", cheer: "Outstanding — you're in top shape.", title: "Outstanding!", note: "Your profile is complete and trusted. Keep it fresh to stay at the top of brand searches.", tone: "great" };
  if (score >= 65) return { badge: "Good Performance", cheer: "Keep going! You're doing great.", title: "Great progress!", note: "Your profile is performing well. Keep creating amazing content to reach even bigger opportunities!", tone: "good" };
  if (score >= 40) return { badge: "Needs Attention", cheer: "A few fixes will make a big difference.", title: "Almost there!", note: "Work on the areas marked in yellow and red — complete, active profiles get shortlisted by brands far more often.", tone: "mid" };
  return { badge: "Getting Started", cheer: "Let's build your profile up.", title: "Let's get started!", note: "Add your photo, niche, social accounts and rates, and take your first collaborations so brands can find and book you.", tone: "low" };
}

type Mark = "ok" | "warn" | "bad";
const mark = (v: number): Mark => (v >= 75 ? "ok" : v >= 50 ? "warn" : "bad");
const MARK_LABEL: Record<Mark, string> = { ok: "Good", warn: "Could be better", bad: "Needs work" };
const MARK_ICON: Record<Mark, IconName> = { ok: "check", warn: "warning", bad: "close" };

export function ProfileHealthBanner({ name, avatarUrl, score, metrics }: { name: string; avatarUrl: string | null; score: number; metrics: HealthMetric[] }) {
  const v = verdict(score);
  const R = 52;
  const C = 2 * Math.PI * R;
  return (
    <section className={`phb is-${v.tone}`} id="profile-health" aria-label="Creator profile health">
      <span className="phb-glow" aria-hidden />

      <div className="phb-who">
        <span className="phb-avatar" style={avatarUrl ? { backgroundImage: `url('${avatarUrl}')` } : undefined}>
          {!avatarUrl && (name.trim().slice(0, 1).toUpperCase() || "?")}
        </span>
        <div>
          <h3>
            <span className="phb-heart">
              <Icon name="heart" size={16} />
            </span>
            Creator Profile Health
          </h3>
          <p>Your overall profile performance at a glance</p>
          <div className="phb-status">
            <span className="phb-badge">
              <Icon name="trendUp" size={12} /> {v.badge}
            </span>
            <span>{v.cheer}</span>
          </div>
        </div>
      </div>

      <div className="phb-ring">
        <svg viewBox="0 0 128 128" aria-hidden>
          <defs>
            <linearGradient id="phb-g" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="var(--color-gold-light)" />
              <stop offset="100%" stopColor="var(--color-gold)" />
            </linearGradient>
          </defs>
          <circle cx="64" cy="64" r={R} className="phb-ring-bg" />
          <circle cx="64" cy="64" r={R} className="phb-ring-fg" stroke="url(#phb-g)" strokeDasharray={`${((score / 100) * C).toFixed(1)} ${C.toFixed(1)}`} transform="rotate(-90 64 64)" />
        </svg>
        <span className="phb-ring-num">
          <b>{score}%</b>
          <small>Profile Health</small>
        </span>
      </div>

      <ul className="phb-metrics">
        {metrics.map((m) => {
          const k = mark(m.value);
          return (
            <li key={m.label}>
              <span className="phb-m-ic">
                <Icon name={m.icon} size={15} />
              </span>
              <span className="phb-m-label">{m.label}</span>
              <b>{m.value}%</b>
              <span className={`phb-m-mark is-${k}`} aria-label={MARK_LABEL[k]} title={MARK_LABEL[k]}>
                <Icon name={MARK_ICON[k]} size={10} />
              </span>
            </li>
          );
        })}
      </ul>

      <div className="phb-note">
        <span className="phb-crown">
          <Icon name="heart" size={20} />
        </span>
        <b>{v.title}</b>
        <p>{v.note}</p>
      </div>
    </section>
  );
}
