import "server-only";
import type { FeatureConfig, FeaturePortal, PlatformSettings, Profile } from "@brandgills/shared";
import { AI_IMAGE_TOOLS, AI_MEDIA_PAGE, AI_VIDEO_TOOLS, mediaSummary, mediaWhenRange, studioTools as realStudioTools, type AiAllowance, type AiHistoryItem, type AiMediaPage, type AiMediaQuery, type AiUsageRow, type BrandVoice } from "@/lib/ai-studio";
import type { BrandPrefs, DiscoveryCreator } from "@/lib/discovery-types";
import { demoStore } from "@/lib/demo/store";

// The AI Studio demo pages (/zz-ai-studio, dev only) are copies of the real pages with
// these loaders swapped in: the real ones read with the service-role client, which the
// demo never uses. Everything here reads the in-memory demo store.

export { AI_MEDIA_PAGE, cleanVoice, freeLeft, monthStartIso, portalOf, voiceInstruction, EMPTY_VOICE, FREE_AI_TOOL_PREFIXES } from "@/lib/ai-studio";
export type { AiAllowance, AiHistoryItem, AiMediaPage, AiMediaQuery, AiUsageRow, BrandVoice, StudioTool } from "@/lib/ai-studio";

type Row = Record<string, unknown>;
const logs = () => (demoStore().studio.ai_usage_logs ??= []) as Row[];
const FREE = /^(writing_assist|content_plan|whatsapp_ai|review_reply)\./;
const counted = () => logs().filter((r) => (r.status === "success" || r.status === "pending") && !FREE.test(String(r.tool)));

/** Demo AI: text and images are written by the demo itself; video needs the paid video model. */
export function aiAvailability(_settings: PlatformSettings, kind: string): { ok: boolean; reason?: string } {
  return kind === "video" ? { ok: false, reason: "AI video isn't in the demo: it needs the paid video model." } : { ok: true };
}

export function studioTools(portal: FeaturePortal, settings: PlatformSettings, plan: Record<string, FeatureConfig> = {}) {
  return realStudioTools(portal, settings, plan).map((t) => {
    const a = aiAvailability(settings, t.kind);
    return { ...t, off: false, available: a.ok, unavailableReason: a.reason };
  });
}

/** The Pro plan's monthly AI allowance in the demo. */
export const DEMO_AI_LIMIT = 100;

export async function getAiAllowance(_profile: Profile, _settings: PlatformSettings): Promise<AiAllowance> {
  const month = new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString();
  return { limit: DEMO_AI_LIMIT, used: counted().filter((r) => String(r.created_at) >= month).length, source: "membership" };
}

export async function getAiHistory(_profileId: string, limit = 60): Promise<AiHistoryItem[]> {
  return counted()
    .filter((r) => !r.hidden_at && r.output)
    .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))
    .slice(0, limit)
    .map((r) => ({ id: String(r.id), tool: String(r.tool), prompt: (r.prompt as string) ?? null, output: (r.output as string) ?? null, credits_used: Number(r.credits_used) || 0, status: r.status as "success", created_at: String(r.created_at) }));
}

/** The Library: the demo's images and videos, filtered and paged like the real one. */
export async function getAiMedia(_profileId: string, query: AiMediaQuery = {}): Promise<AiMediaPage> {
  const offset = Math.max(0, Math.floor(query.offset ?? 0));
  const media = [...AI_IMAGE_TOOLS, ...AI_VIDEO_TOOLS];
  const all = counted().filter((r) => !r.hidden_at && r.output && media.includes(String(r.tool)));
  const tools = query.kind === "image" ? AI_IMAGE_TOOLS : query.kind === "video" ? AI_VIDEO_TOOLS : media;
  const term = (query.q ?? "").trim().toLowerCase();
  const { from, to } = mediaWhenRange(query.when);
  const list = all
    .filter((r) => tools.includes(String(r.tool)) && (!term || String(r.prompt ?? "").toLowerCase().includes(term)) && (!from || String(r.created_at) >= from) && (!to || String(r.created_at) < to))
    .sort((a, b) => (query.sort === "old" ? 1 : -1) * String(a.created_at).localeCompare(String(b.created_at)));
  const items = list.slice(offset, offset + AI_MEDIA_PAGE).map((r) => ({ id: String(r.id), tool: String(r.tool), prompt: (r.prompt as string) ?? null, output: (r.output as string) ?? null, credits_used: Number(r.credits_used) || 0, status: r.status as "success", created_at: String(r.created_at) }));
  const summary = offset === 0 ? mediaSummary(all.map((r) => ({ tool: String(r.tool), created_at: String(r.created_at) }))) : { counts: { image: 0, video: 0 }, months: [] };
  return { items, more: list.length > offset + AI_MEDIA_PAGE, ...summary };
}

export async function getAiUsage(_profileId: string, days = 30): Promise<AiUsageRow[]> {
  const since = new Date(Date.now() - days * 86_400_000).toISOString();
  return counted()
    .filter((r) => String(r.created_at) >= since)
    .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))
    .map((r) => ({ tool: String(r.tool), credits_used: Number(r.credits_used) || 0, created_at: String(r.created_at) }));
}

export async function getBrandVoice(_profileId: string): Promise<BrandVoice> {
  const v = ((demoStore().studio.brand_profiles ?? [])[0]?.ai_voice ?? {}) as Partial<BrandVoice>;
  return { voice: v.voice ?? "", audience: v.audience ?? "", avoid: v.avoid ?? "" };
}

/** The demo brand's plan changes nothing in Access Control. */
export async function effectiveAccess(_profileId: string): Promise<Record<string, FeatureConfig>> {
  return {};
}

// "Creators for you" on the AI Tools home: three sample creators (no real people).
const CREATORS: DiscoveryCreator[] = [
  { id: "demo-creator-1", full_name: "Mumbai Coffee Diaries", username: null, location: "Mumbai", categories: ["Food & Drink", "Lifestyle"], languages: ["English", "Hindi"], price_from: 6000, verified: true, avatar_url: null, primaryPlatform: "instagram", platforms: ["instagram"], followers: 48200, engagement: 5.8, rating: 4.8, ratingCount: 21, availability: "available", unlocked: false },
  { id: "demo-creator-2", full_name: "Bandra Brunch Club", username: null, location: "Mumbai", categories: ["Food & Drink"], languages: ["English"], price_from: 4500, verified: true, avatar_url: null, primaryPlatform: "instagram", platforms: ["instagram", "youtube"], followers: 23900, engagement: 6.4, rating: 4.9, ratingCount: 14, availability: "available", unlocked: false },
  { id: "demo-creator-3", full_name: "Work From Café", username: null, location: "Pune", categories: ["Lifestyle", "Tech"], languages: ["English", "Hindi"], price_from: 3000, verified: false, avatar_url: null, primaryPlatform: "youtube", platforms: ["youtube"], followers: 12400, engagement: 7.1, rating: 4.6, ratingCount: 8, availability: "available", unlocked: false },
];
export async function getDiscoverableCreators(_brandId: string): Promise<DiscoveryCreator[]> {
  return CREATORS;
}
export async function getBrandPrefs(_brandId: string): Promise<BrandPrefs> {
  return { campaignCount: 2, categories: ["Food & Drink", "Lifestyle"], platforms: ["instagram"], locations: ["Mumbai"], languages: ["English", "Hindi"], payoutPerCreator: 5000, minFollowers: 10000, maxFollowers: 100000 };
}
