import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { Icon } from "@/components/icons/Icon";
import { StatusBadge } from "@/components/admin/AdminUi";
import { PlanAccessEditor, type PlanValue } from "@/components/admin/PlanAccessEditor";
import { isUuid } from "@/lib/admin/data";
import { getPlatformSettings } from "@/lib/platform-settings";
import { parsePlanAccess } from "@/lib/plan-access";
import { parsePlanLimits } from "@/lib/plan-limits";
import { fmtAdmin } from "@/lib/format";
import { featureModules, PLAN_LIMITS, type FeatureConfig, type FeaturePortal, type MembershipPlan } from "@brandgills/shared";
import { audienceKinds, audienceLabel } from "@/lib/plan-audience";
import { perLabel } from "@/lib/plan-period";
import { savePlanAccess } from "../../actions";

// Admin → Membership Plans → one plan → Access & credits: which screens and
// actions this plan's members get, and what each costs them.
export default async function PlanAccessPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ created?: string }> }) {
  const { id } = await params;
  const { created } = await searchParams;
  if (!isUuid(id)) notFound();
  const supabase = await createClient();
  const [{ data }, settings] = await Promise.all([supabase.from("membership_plans").select("*").eq("id", id).maybeSingle(), getPlatformSettings()]);
  if (!data) notFound();
  const plan = data as MembershipPlan;

  const kinds = audienceKinds(plan.audience);
  const portalIds: FeaturePortal[] = [...(kinds.includes("creator") ? ["creator" as const] : []), ...(kinds.some((k) => k !== "creator") ? ["brand" as const] : [])];
  const portals = portalIds.map((p) => ({
    id: p,
    label: p === "creator" ? "Creator portal" : "Brand portal",
    modules: featureModules(p, settings.feature_extras.added),
  }));

  // What users with no plan get — shown next to every choice. Lock points are stored in settings.access.
  const defaults: Record<string, FeatureConfig> = { ...settings.features };
  for (const [rule, cfg] of Object.entries(settings.access)) defaults[`rule.${rule}`] = { mode: cfg.locked && cfg.credits > 0 ? "credits" : "free", credits: cfg.credits };

  const stored = parsePlanAccess(plan.access);
  const initial: Record<string, PlanValue> = {};
  for (const mod of portals.flatMap((p) => p.modules))
    for (const item of mod.items) {
      if (item.kind === "core") continue;
      initial[item.key] = stored[item.key] ? { mode: stored[item.key].mode, credits: stored[item.key].credits } : { mode: "default", credits: 0 };
    }

  return (
    <div className="pa-page">
      <Link href="/admin/memberships" className="adm-form-back">
        <Icon name="chevronLeft" size={14} /> Membership Plans
      </Link>
      <header className="pa-head">
        <span className="adm-form-icon">
          <Icon name="loyalty" size={20} />
        </span>
        <div>
          <h2>{plan.name}</h2>
          <p>
            {audienceLabel(plan.audience)} · {fmtAdmin(Number(plan.price_inr))} / {perLabel(plan.duration_days)}
          </p>
        </div>
        <StatusBadge tone={plan.active ? "success" : "neutral"}>{plan.active ? "Active" : "Inactive"}</StatusBadge>
      </header>

      {created && (
        <div className="pa-created">
          <Icon name="checkCircle" size={16} />
          <span>
            <b>Plan created.</b> Step 2 of 2: choose what its members get below — or leave everything on “Same as everyone” and come back later.
          </span>
        </div>
      )}

      <div className="aud-tabs" role="tablist">
        <Link href={`/admin/memberships/${id}`} className="aud-tab" role="tab" aria-selected="false">
          <Icon name="edit" size={14} /> Plan details
        </Link>
        <Link href={`/admin/memberships/${id}/access`} className="aud-tab active" role="tab" aria-selected="true">
          <Icon name="lock" size={14} /> Access &amp; credits
        </Link>
        <Link href={`/admin/memberships/${id}/trial`} className="aud-tab" role="tab" aria-selected="false">
          <Icon name="clock" size={14} /> Trial access
        </Link>
      </div>

      <PlanAccessEditor
        action={savePlanAccess.bind(null, plan.id)}
        portals={portals}
        defaults={defaults}
        initial={initial}
        limitable={Object.fromEntries(Object.entries(PLAN_LIMITS).filter(([, m]) => portalIds.includes(m.portal)).map(([k, m]) => [k, m.noun]))}
        limitsInitial={parsePlanLimits(plan.access)}
      />
    </div>
  );
}
