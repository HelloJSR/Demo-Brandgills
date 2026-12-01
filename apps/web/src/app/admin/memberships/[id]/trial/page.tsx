import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { Icon } from "@/components/icons/Icon";
import { StatusBadge } from "@/components/admin/AdminUi";
import { ActionForm } from "@/components/admin/ActionForm";
import { isUuid } from "@/lib/admin/data";
import { getPlatformSettings } from "@/lib/platform-settings";
import { parsePlanLimits } from "@/lib/plan-limits";
import { parsePlanTrial, trialLabel } from "@/lib/plan-trial";
import { fmtAdmin, nowMs } from "@/lib/format";
import { featureModules, FEATURE_KEYS, PLAN_LIMITS, type FeaturePortal, type MembershipPlan } from "@brandgills/shared";
import { audienceKinds, audienceLabel } from "@/lib/plan-audience";
import { perLabel } from "@/lib/plan-period";
import { saveTrialAccess } from "../../actions";

// Admin → Membership Plans → one plan → Trial access: which screens and actions
// are switched off while a member is on this plan's trial, and the trial's caps.
export default async function PlanTrialAccessPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const supabase = await createClient();
  const [{ data }, settings] = await Promise.all([supabase.from("membership_plans").select("*").eq("id", id).maybeSingle(), getPlatformSettings()]);
  if (!data) notFound();
  const plan = data as MembershipPlan;
  const trial = parsePlanTrial(plan as { access?: unknown; trial_days?: number | null });
  const planLimits = parsePlanLimits(plan.access);

  const kinds = audienceKinds(plan.audience);
  const portalIds: FeaturePortal[] = [...(kinds.includes("creator") ? ["creator" as const] : []), ...(kinds.some((k) => k !== "creator") ? ["brand" as const] : [])];
  const portals = portalIds.map((p) => ({
    id: p,
    label: p === "creator" ? "Creator portal" : "Brand portal",
    modules: featureModules(p, settings.feature_extras.added)
      .map((m) => ({ ...m, items: m.items.filter((i) => i.kind !== "core" && i.kind !== "rule" && FEATURE_KEYS.includes(i.key)) }))
      .filter((m) => m.items.length),
  }));
  const limitKeys = Object.entries(PLAN_LIMITS).filter(([, m]) => portalIds.includes(m.portal));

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
        <StatusBadge tone={trial.enabled ? "success" : "neutral"}>{trial.enabled ? trialLabel(trial, (n) => fmtAdmin(n), nowMs()) : "No trial"}</StatusBadge>
      </header>

      <div className="aud-tabs" role="tablist">
        <Link href={`/admin/memberships/${id}`} className="aud-tab" role="tab" aria-selected="false">
          <Icon name="edit" size={14} /> Plan details
        </Link>
        <Link href={`/admin/memberships/${id}/access`} className="aud-tab" role="tab" aria-selected="false">
          <Icon name="lock" size={14} /> Access &amp; credits
        </Link>
        <Link href={`/admin/memberships/${id}/trial`} className="aud-tab active" role="tab" aria-selected="true">
          <Icon name="clock" size={14} /> Trial access
        </Link>
      </div>

      {!trial.enabled && (
        <div className="pa-created">
          <Icon name="info" size={16} />
          <span>
            This plan has no trial yet. Turn it on under <Link href={`/admin/memberships/${id}`}>Plan details → Trial</Link>; what you set here applies once it&apos;s on.
          </span>
        </div>
      )}

      <ActionForm action={saveTrialAccess.bind(null, plan.id)} submitLabel="Save trial access" pendingLabel="Saving…" className="pta">
        <section className="card pta-sec">
          <h3>Features during the trial</h3>
          <p className="pta-hint">Everything this plan gives its members is on during the trial, except what you switch off here.</p>
          {portals.map((p) => (
            <div key={p.id}>
              {portals.length > 1 && <h4 className="pta-portal">{p.label}</h4>}
              {p.modules.map((m) => (
                <div key={m.id} className="pta-mod">
                  <b>{m.title}</b>
                  <div className="adm-check-grid">
                    {m.items.map((i) => (
                      <label key={i.key} className="adm-toggle-row">
                        <input type="checkbox" name={`on:${i.key}`} defaultChecked={!trial.off.includes(i.key)} />
                        <div>
                          <b>{i.title}</b>
                          <span>{i.description}</span>
                        </div>
                      </label>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          ))}
          <input type="hidden" name="keys" value={portals.flatMap((p) => p.modules.flatMap((m) => m.items.map((i) => i.key))).join(",")} />
        </section>

        {limitKeys.length > 0 && (
          <section className="card pta-sec">
            <h3>Limits during the trial</h3>
            <p className="pta-hint">How much a member can do on the trial. Blank = the plan&apos;s own limit.</p>
            <div className="adm-fields-2">
              {limitKeys.map(([key, meta]) => (
                <div key={key} className="field">
                  <label htmlFor={`tl-${key}`}>Up to … {meta.noun}</label>
                  <input
                    id={`tl-${key}`}
                    name={`limit:${key}`}
                    type="number"
                    min="1"
                    max="1000000"
                    step="1"
                    defaultValue={trial.limits[key] ?? ""}
                    placeholder={planLimits[key] ? `Plan: ${planLimits[key]}` : "Plan: unlimited"}
                  />
                </div>
              ))}
            </div>
          </section>
        )}
      </ActionForm>
    </div>
  );
}
