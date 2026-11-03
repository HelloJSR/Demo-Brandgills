import { type IconName } from "@/components/icons/Icon";
import { TrialAccessPage, type PortalAccess, type SimpleModule } from "@/components/admin/TrialAccessSimple";
import { getPlatformSettings } from "@/lib/platform-settings";
import { parsePlanAccess, parsePlanDays } from "@/lib/plan-access";
import { parseLimitPeriods, parsePlanLimits, type LimitPeriod } from "@/lib/plan-limits";
import { getTrialPlans, TRIAL_PORTALS, TRIAL_PORTAL_LABEL, type TrialPortal } from "@/lib/trial";
import { featureModules, PLAN_LIMITS, type FeatureConfig, type FeaturePortal } from "@brandgills/shared";
import { saveTrialAccess } from "./actions";

// Admin → Memberships → Trial Version: "What's in the free trial?" — for
// Brands, Agencies and Creators: the trial on / off, its length, and one
// Active / Inactive switch per function (for how many days, how many times).
// Each portal's trial is a hidden free membership plan (lib/trial.ts).

const PORTAL_ICON: Record<TrialPortal, IconName> = { brand: "brands", agency: "building", creator: "creators" };
const PORTAL_SUB: Record<TrialPortal, string> = { brand: "Businesses that post campaigns", agency: "Run campaigns for many brands", creator: "Influencers who apply to campaigns" };

export default async function TrialVersionPage({ searchParams }: { searchParams: Promise<{ portal?: string }> }) {
  const sp = await searchParams;
  const portal: TrialPortal = TRIAL_PORTALS.includes(sp.portal as TrialPortal) ? (sp.portal as TrialPortal) : "brand";
  const [settings, plans] = await Promise.all([getPlatformSettings(), getTrialPlans()]);

  // What a function costs when the trial doesn't change it (Access Control).
  const ruleDefaults: Record<string, FeatureConfig> = {};
  for (const [rule, c] of Object.entries(settings.access)) ruleDefaults[`rule.${rule}`] = { mode: c.locked && c.credits > 0 ? "credits" : "free", credits: c.credits };

  const accessFor = (p: TrialPortal): PortalAccess => {
    const pl = plans[p];
    const cat: FeaturePortal = p === "creator" ? "creator" : "brand";
    const mods = featureModules(cat, settings.feature_extras.added);
    const base: Record<string, FeatureConfig> = { ...settings.features, ...(p === "agency" ? settings.agency_features : {}), ...ruleDefaults };
    // A reverse trial keeps the standard choices aside — show those.
    const raw = pl?.config.model === "reverse" ? ((pl.access.standard as Record<string, unknown>) ?? {}) : pl?.access;
    const own = parsePlanAccess(raw);
    // Client brands only matter to agencies; core screens are always included.
    const useful = (i: { key: string; kind: string }) => i.kind !== "core" && (p === "agency" || i.key !== "brand.clients");
    const simple: SimpleModule[] = mods
      .map((m) => ({ id: m.id, title: m.title, icon: m.icon, items: m.items.filter(useful).map((i) => ({ key: i.key, title: i.title, description: i.description, rule: i.kind === "rule" })) }))
      .filter((m) => m.items.length);
    const pd = parsePlanDays(raw), lim = parsePlanLimits(raw), per = parseLimitPeriods(raw);
    const initial = Object.fromEntries(
      simple.flatMap((m) => m.items).map((i) => {
        const eff = own[i.key] ?? base[i.key] ?? { mode: "free" };
        return [i.key, { active: eff.mode !== "off", days: pd[i.key] ?? null, limit: lim[i.key] ?? null, per: (per[i.key] ?? "total") as LimitPeriod }];
      }),
    );
    return {
      id: p,
      label: TRIAL_PORTAL_LABEL[p],
      sub: PORTAL_SUB[p],
      icon: PORTAL_ICON[p],
      state: !pl ? "none" : pl.config.model === "reverse" ? "reverse" : "ok",
      on: !!pl?.config.on,
      trialDays: pl?.duration_days ?? 14,
      modules: simple,
      always: mods.flatMap((m) => m.items).filter((i) => i.kind === "core").map((i) => i.title),
      countable: Object.fromEntries(Object.entries(PLAN_LIMITS).filter(([k, m]) => m.portal === cat && k in initial).map(([k, m]) => [k, m.noun])),
      initial,
    };
  };

  return (
    <div className="tv-page">
      <TrialAccessPage portals={TRIAL_PORTALS.map(accessFor)} initialPortal={portal} action={saveTrialAccess} />
    </div>
  );
}
