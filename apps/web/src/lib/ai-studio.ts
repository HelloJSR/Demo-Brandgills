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

/** The user's recent generations (needs migration 0038 for prompt/output). */
export async function getAiHistory(profileId: string): Promise<AiHistoryItem[]> {
  const { data, error } = await createAdminClient()
    .from("ai_usage_logs")
    .select("id, tool, prompt, output, credits_used, status, created_at")
    .eq("profile_id", profileId)
    .in("status", ["success", "pending"])
    .not("tool", "like", "writing_assist.%")
    .order("created_at", { ascending: false })
    .limit(60);
  if (error) return [];
  return (data ?? []) as AiHistoryItem[];
}
