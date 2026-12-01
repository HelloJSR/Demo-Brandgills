import { createAdminClient } from "@/lib/supabase/admin";
import { aiAvailability } from "@/lib/ai";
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

function monthStartIso(): string {
  const d = new Date();
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1)).toISOString();
}

/** Free generations this month: the member's plan limit, else the platform's free limit. */
export async function getAiAllowance(profile: Profile, settings: PlatformSettings): Promise<AiAllowance> {
  const admin = createAdminClient();
  const activeMember = !!profile.membership_plan && !!profile.membership_expires_at && new Date(profile.membership_expires_at).getTime() > Date.now();
  const [{ count }, plan] = await Promise.all([
    admin
      .from("ai_usage_logs")
      .select("id", { count: "exact", head: true })
      .eq("profile_id", profile.id)
      .in("status", ["success", "pending"])
      .not("tool", "like", "writing_assist.%") // inline AiTextarea help is free, see lib/actions/ai-assist.ts
      .gte("created_at", monthStartIso()),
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
  const query = (withHidden: boolean) => {
    let q = createAdminClient()
      .from("ai_usage_logs")
      .select("id, tool, prompt, output, credits_used, status, created_at")
      .eq("profile_id", profileId)
      .in("status", ["success", "pending"])
      .not("tool", "like", "writing_assist.%");
    if (withHidden) q = q.is("hidden_at", null);
    return q.order("created_at", { ascending: false }).limit(limit);
  };
  let { data, error } = await query(true);
  // Before migration 0099 there's no hidden_at column: show everything.
  if (error) ({ data, error } = await query(false));
  if (error) return [];
  return (data ?? []) as AiHistoryItem[];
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
  const { data, error } = await createAdminClient()
    .from("ai_usage_logs")
    .select("tool, credits_used, created_at")
    .eq("profile_id", profileId)
    .in("status", ["success", "pending"])
    .not("tool", "like", "writing_assist.%")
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
