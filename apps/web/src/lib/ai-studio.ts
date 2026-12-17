import { createAdminClient } from "@/lib/supabase/admin";
import { aiAvailability } from "@/lib/ai";
import { settleMyVideoJobs } from "@/lib/ai-jobs";
import { AI_TOOLS, aiToolFeatureKey, featureCost, type AiTool, type FeatureConfig, type FeaturePortal, type PlatformSettings, type Profile } from "@brandgills/shared";

// Shared server logic for the AI Content Studio: which tools a portal gets,
// what each costs right now, and the user's free monthly allowance.

export function portalOf(profile: Profile): FeaturePortal {
  return profile.account_type === "creator" ? "creator" : "brand";
}

export interface AiAllowance {
  /** Free generations per month; null = unlimited (membership without a cap). */
  limit: number | null;
  used: number;
  /** Where the limit comes from, for the UI. */
  source: "membership" | "free";
}

/**
 * AI uses that are free and outside the AI Content Studio: inline writing help, the
 * content planner, WhatsApp AI replies and Google review replies. They are logged in
 * ai_usage_logs (so Admin → AI Usage sees the cost) but never use up the studio's
 * monthly allowance and never show in the studio's Library or Usage tab.
 */
export const FREE_AI_TOOL_PREFIXES = ["writing_assist", "content_plan", "whatsapp_ai", "review_reply"] as const;

/** Adds "not one of the free tools" to an ai_usage_logs query. */
export function withoutFreeTools<Q extends { not: (column: string, operator: string, value: string) => Q }>(q: Q): Q {
  return FREE_AI_TOOL_PREFIXES.reduce((acc, prefix) => acc.not("tool", "like", `${prefix}.%`), q);
}

export function monthStartIso(): string {
  const d = new Date();
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1)).toISOString();
}

/** Free generations this month: the member's plan limit, else the platform's free limit. */
export async function getAiAllowance(profile: Profile, settings: PlatformSettings): Promise<AiAllowance> {
  const admin = createAdminClient();
  const activeMember = !!profile.membership_plan && !!profile.membership_expires_at && new Date(profile.membership_expires_at).getTime() > Date.now();
  const [{ count }, plan] = await Promise.all([
    withoutFreeTools(admin.from("ai_usage_logs").select("id", { count: "exact", head: true }).eq("profile_id", profile.id).in("status", ["success", "pending"])).gte(
      "created_at",
      monthStartIso(),
    ),
    activeMember
      ? admin.from("membership_plans").select("ai_monthly_limit").eq("name", profile.membership_plan!).maybeSingle()
      : Promise.resolve({ data: null }),
  ]);
  if (activeMember && plan.data) {
    const cap = plan.data.ai_monthly_limit as number | null;
    return { limit: cap, used: count ?? 0, source: "membership" };
  }
  return { limit: Math.max(0, settings.ai.free_monthly_limit), used: count ?? 0, source: "free" };
}

export function freeLeft(a: AiAllowance): number | null {
  return a.limit === null ? null : Math.max(0, a.limit - a.used);
}

export interface StudioTool extends AiTool {
  featureKey: string;
  /** Off in Access Control → hidden. */
  off: boolean;
  /** Credits per generation once the free allowance is used up. */
  credits: number;
  available: boolean;
  unavailableReason?: string;
}

export function studioTools(portal: FeaturePortal, settings: PlatformSettings, plan: Record<string, FeatureConfig> = {}): StudioTool[] {
  return AI_TOOLS.filter((t) => t.portals.includes(portal)).map((t) => {
    const featureKey = aiToolFeatureKey(portal, t.id);
    // The member's plan can reprice or switch off a tool; otherwise the platform-wide setting applies.
    const f = plan[featureKey] ?? settings.features[featureKey];
    const avail = aiAvailability(settings, t.kind);
    return { ...t, featureKey, off: f?.mode === "off", credits: featureCost(f), available: avail.ok, unavailableReason: avail.reason };
  });
}

export interface AiHistoryItem {
  id: string;
  tool: string;
  prompt: string | null;
  output: string | null;
  credits_used: number;
  status: "success" | "pending";
  created_at: string;
}

/** The user's recent generations (needs migration 0038 for prompt/output). Hidden ones (0099) are left out. */
export async function getAiHistory(profileId: string, limit = 60): Promise<AiHistoryItem[]> {
  // A video the user didn't wait for: finish (or fail and refund) it now, so the Library is current.
  await settleMyVideoJobs(profileId).catch(() => 0);
  const query = (withHidden: boolean) => {
    let q = withoutFreeTools(
      createAdminClient().from("ai_usage_logs").select("id, tool, prompt, output, credits_used, status, created_at").eq("profile_id", profileId).in("status", ["success", "pending"]),
    );
    if (withHidden) q = q.is("hidden_at", null);
    return q.order("created_at", { ascending: false }).limit(limit);
  };
  let { data, error } = await query(true);
  // Before migration 0099 there's no hidden_at column: show everything.
  if (error) ({ data, error } = await query(false));
  if (error) return [];
  // A "pending" row without output is a text / image use still being answered (its
  // place in the allowance is held, see beginAiRun); only video jobs carry a job id.
  return ((data ?? []) as AiHistoryItem[]).filter((r) => r.status === "success" || !!r.output);
}

// ---- Library: the images and videos the user made (writing isn't kept there) ----

/** ai_usage_logs.tool values for pictures and videos ("brand.image", "creator.video"…). */
export const AI_IMAGE_TOOLS = AI_TOOLS.filter((t) => t.kind === "image").flatMap((t) => t.portals.map((p) => `${p}.${t.id}`));
export const AI_VIDEO_TOOLS = AI_TOOLS.filter((t) => t.kind === "video").flatMap((t) => t.portals.map((p) => `${p}.${t.id}`));
export const AI_MEDIA_PAGE = 36;

export type AiMediaKind = "all" | "image" | "video";
export interface AiMediaQuery {
  kind?: AiMediaKind;
  /** Words from what the user asked for. */
  q?: string;
  /** "any", "7", "30" (days) or a month "2026-11". */
  when?: string;
  sort?: "new" | "old";
  offset?: number;
}
export interface AiMediaPage {
  items: AiHistoryItem[];
  more: boolean;
  /** Everything in the Library, whatever the filters. */
  counts: { image: number; video: number };
  /** Months that have something in them, newest first ("2026-11"). */
  months: string[];
}

export const mediaKindOf = (tool: string): "image" | "video" => (AI_VIDEO_TOOLS.includes(tool) ? "video" : "image");

/** The created_at window for a "when" filter (months are calendar months in UTC). */
export function mediaWhenRange(when: string | undefined, now = Date.now()): { from?: string; to?: string } {
  if (when === "7" || when === "30") return { from: new Date(now - Number(when) * 86_400_000).toISOString() };
  const m = /^(\d{4})-(\d{2})$/.exec(when ?? "");
  if (!m) return {};
  const y = Number(m[1]);
  const mo = Number(m[2]) - 1;
  return { from: new Date(Date.UTC(y, mo, 1)).toISOString(), to: new Date(Date.UTC(y, mo + 1, 1)).toISOString() };
}

/** Months (newest first) and per-kind counts, from created_at + tool of every visible creation. */
export function mediaSummary(rows: { tool: string; created_at: string }[]): Pick<AiMediaPage, "counts" | "months"> {
  const counts = { image: 0, video: 0 };
  const months = new Set<string>();
  for (const r of rows) {
    counts[mediaKindOf(r.tool)]++;
    months.add(String(r.created_at).slice(0, 7));
  }
  return { counts, months: Array.from(months).sort().reverse() };
}

/**
 * One page of the user's images and videos, newest first by default. A row counts once
 * it has an output: the picture's link, or a video job still being made. Hidden ones
 * (deleted from the Library, migration 0099) are left out.
 */
export async function getAiMedia(profileId: string, query: AiMediaQuery = {}): Promise<AiMediaPage> {
  const offset = Math.max(0, Math.floor(query.offset ?? 0));
  if (offset === 0) await settleMyVideoJobs(profileId).catch(() => 0);
  const admin = createAdminClient();
  const tools = query.kind === "image" ? AI_IMAGE_TOOLS : query.kind === "video" ? AI_VIDEO_TOOLS : [...AI_IMAGE_TOOLS, ...AI_VIDEO_TOOLS];
  const base = (cols: string, list: string[], withHidden: boolean) => {
    let q = admin.from("ai_usage_logs").select(cols).eq("profile_id", profileId).in("tool", list).in("status", ["success", "pending"]).not("output", "is", null);
    if (withHidden) q = q.is("hidden_at", null);
    return q;
  };
  const page = (withHidden: boolean) => {
    let q = base("id, tool, prompt, output, credits_used, status, created_at", tools, withHidden);
    const term = (query.q ?? "").trim().slice(0, 80).replace(/[%_\\]/g, (c) => `\\${c}`);
    if (term) q = q.ilike("prompt", `%${term}%`);
    const { from, to } = mediaWhenRange(query.when);
    if (from) q = q.gte("created_at", from);
    if (to) q = q.lt("created_at", to);
    return q.order("created_at", { ascending: query.sort === "old" }).range(offset, offset + AI_MEDIA_PAGE);
  };
  const run = async (withHidden: boolean) =>
    Promise.all([offset === 0 ? base("tool, created_at", [...AI_IMAGE_TOOLS, ...AI_VIDEO_TOOLS], withHidden).limit(10000) : Promise.resolve({ data: [], error: null }), page(withHidden)]);
  let [all, rows] = await run(true);
  // Before migration 0099 there's no hidden_at column: show everything.
  if (all.error || rows.error) [all, rows] = await run(false);
  if (rows.error) return { items: [], more: false, counts: { image: 0, video: 0 }, months: [] };
  const list = (rows.data ?? []) as unknown as AiHistoryItem[];
  return {
    items: list.slice(0, AI_MEDIA_PAGE),
    more: list.length > AI_MEDIA_PAGE,
    ...mediaSummary((all.data ?? []) as unknown as { tool: string; created_at: string }[]),
  };
}

/** One AI use for the Usage tab: when, which tool, credits. */
export interface AiUsageRow {
  tool: string;
  credits_used: number;
  created_at: string;
}

/** The user's AI uses in the last `days` days (all of them, hidden or not). */
export async function getAiUsage(profileId: string, days = 30): Promise<AiUsageRow[]> {
  const since = new Date(Date.now() - days * 86_400_000).toISOString();
  const { data, error } = await withoutFreeTools(
    createAdminClient().from("ai_usage_logs").select("tool, credits_used, created_at").eq("profile_id", profileId).in("status", ["success", "pending"]),
  )
    .gte("created_at", since)
    .order("created_at", { ascending: false })
    .limit(2000);
  if (error) return [];
  return (data ?? []).map((r) => ({ tool: String(r.tool), credits_used: Number(r.credits_used) || 0, created_at: String(r.created_at) }));
}

/** How the brand sounds: the AI adds this to everything it writes for the brand. */
export interface BrandVoice {
  voice: string;
  audience: string;
  avoid: string;
}

export const EMPTY_VOICE: BrandVoice = { voice: "", audience: "", avoid: "" };

export function cleanVoice(v: unknown): BrandVoice {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const s = (x: unknown, n: number) => String(x ?? "").trim().slice(0, n);
  return { voice: s(o.voice, 120), audience: s(o.audience, 160), avoid: s(o.avoid, 160) };
}

/** The brand's saved voice (empty before migration 0099 or when never set). */
export async function getBrandVoice(profileId: string): Promise<BrandVoice> {
  const { data } = await createAdminClient().from("brand_profiles").select("*").eq("profile_id", profileId).maybeSingle();
  return cleanVoice((data as Record<string, unknown> | null)?.ai_voice);
}

/** The voice as lines for the AI's instructions ("" when nothing is set). */
export function voiceInstruction(brandName: string, v: BrandVoice): string {
  const lines = [
    brandName ? `Brand: ${brandName}.` : "",
    v.voice ? `Brand voice: ${v.voice}.` : "",
    v.audience ? `Audience: ${v.audience}.` : "",
    v.avoid ? `Never use these words or ideas: ${v.avoid}.` : "",
  ].filter(Boolean);
  return lines.join("\n");
}
