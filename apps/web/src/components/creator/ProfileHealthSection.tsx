import { MetricCard } from "@/components/dashboard/MetricCard";
import type { HealthCheck, HealthStatus, ProfileHealth } from "@/lib/profile-health";

// Creator → Reports → Profile Health, in exactly the same metric cards as the
// rest of the report: the overall score, one card per stage a brand goes
// through (Discover → Trust → Book → Convince), checks done, points still
// available and the fix worth the most.

const STAGE: Record<string, string> = { basics: "Discover", reach: "Trust", commercial: "Book", showcase: "Convince" };
const credit = (s: HealthStatus) => (s === "done" ? 1 : s === "warn" ? 0.5 : 0);

export function ProfileHealthSection({ health }: { health: ProfileHealth }) {
  const all = health.groups.flatMap((g) => g.checks);
  const totalWeight = all.reduce((n, c) => n + c.weight, 0) || 1;
  const gain = (c: HealthCheck) => Math.max(1, Math.round(((c.weight * (1 - credit(c.status))) / totalWeight) * 100));
  const open = all.filter((c) => c.status !== "done");
  const pointsLeft = open.reduce((n, c) => n + gain(c), 0);
  const top = [...open].sort((a, b) => gain(b) - gain(a))[0];
  const stage = (key: string) => health.groups.find((g) => g.key === key);
  const leftIn = (key: string) => stage(key)?.checks.filter((c) => c.status !== "done").length ?? 0;
  const stageCard = (key: string) => {
    const g = stage(key);
    if (!g) return null;
    const left = leftIn(key);
    return <MetricCard key={key} label={`${STAGE[key]} · ${g.title}`} value={`${g.score}%`} icon={g.icon} note={left ? `${left} to fix` : "All done"} />;
  };

  return (
    <section id="profile-health">
      <div className="grid grid-4 mb-16">
        <MetricCard label="Profile health" value={`${health.score} / 100`} icon="shield" note={health.grade} />
        {stageCard("basics")}
        {stageCard("reach")}
        {stageCard("commercial")}
      </div>
      <div className="grid grid-4 mb-16">
        {stageCard("showcase")}
        <MetricCard label="Checks complete" value={`${health.done} / ${health.total}`} icon="checkCircle" note={open.length ? `${open.length} left to fix` : "Everything done"} />
        <MetricCard label="Points available" value={`+${pointsLeft}`} icon="trendUp" note={pointsLeft ? "Fix all to reach 100" : "Top score reached"} />
        <MetricCard label="Top fix" value={top ? `+${gain(top)} pts` : "—"} icon="target" note={top ? top.label : "Nothing left to fix"} />
      </div>
    </section>
  );
}
