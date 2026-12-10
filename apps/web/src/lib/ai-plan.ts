// The AI Studio campaign plan: its shape and a safe reader for the AI's JSON answer.
// Client-safe (no server imports): the Library re-opens saved plans with it.

export interface AiCampaignPlan {
  ideas: { title: string; detail: string }[];
  persona: { name: string; age: string; summary: string; activeTimes: string };
  pillars: { name: string; share: number }[];
  schedule: { day: number; platform: string; format: string; time: string; topic: string }[];
  tips: string[];
}

const clipStr = (v: unknown, n: number) => String(v ?? "").trim().slice(0, n);

/** Reads the plan out of the AI's answer; null when it isn't usable. */
export function parseCampaignPlan(raw: string): AiCampaignPlan | null {
  const m = /\{[\s\S]*\}/.exec(raw);
  if (!m) return null;
  let j: Record<string, unknown>;
  try {
    j = JSON.parse(m[0]);
  } catch {
    return null;
  }
  const arr = (v: unknown) => (Array.isArray(v) ? v : []) as Record<string, unknown>[];
  const ideas = arr(j.ideas)
    .map((i) => ({ title: clipStr(i.title, 80), detail: clipStr(i.detail, 300) }))
    .filter((i) => i.title)
    .slice(0, 5);
  const p = (j.persona ?? {}) as Record<string, unknown>;
  const pillars = arr(j.pillars)
    .map((x) => ({ name: clipStr(x.name, 60), share: Math.max(0, Math.min(100, Math.round(Number(x.share) || 0))) }))
    .filter((x) => x.name)
    .slice(0, 4);
  const schedule = arr(j.schedule)
    .map((s) => ({ day: Math.round(Number(s.day) || 0), platform: clipStr(s.platform, 20), format: clipStr(s.format, 24), time: clipStr(s.time, 12), topic: clipStr(s.topic, 90) }))
    .filter((s) => s.day >= 1 && s.day <= 31 && s.platform)
    .slice(0, 40);
  const tips = (Array.isArray(j.tips) ? j.tips : []).map((t) => clipStr(t, 200)).filter(Boolean).slice(0, 6);
  if (!ideas.length || !schedule.length) return null;
  return {
    ideas,
    persona: { name: clipStr(p.name, 60), age: clipStr(p.age, 20), summary: clipStr(p.summary, 400), activeTimes: clipStr(p.activeTimes, 80) },
    pillars,
    schedule,
    tips,
  };
}
