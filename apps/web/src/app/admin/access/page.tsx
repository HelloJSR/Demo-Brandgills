import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { Icon } from "@/components/icons/Icon";
import { PlanAccessEditor, type PlanValue } from "@/components/admin/PlanAccessEditor";
import { getPlatformSettings } from "@/lib/platform-settings";
import { ActionForm } from "@/components/admin/ActionForm";
import { AddFunctionForm } from "@/components/admin/AddFunctionForm";
import { ACCESS_RULES, ACCESS_RULE_KEYS, FEATURE_CATALOG, FEATURE_EXTRAS, featureModules, type FeaturePortal } from "@brandgills/shared";
import { saveAgencyMatrix, saveFeatureMatrix, setFeatureExtra } from "./actions";

type Tab = "creator" | "brand" | "agency";

const PORTALS: { id: Tab; label: string; blurb: string; icon: "creators" | "building" | "brands" }[] = [
  { id: "creator", label: "Creator Portal", blurb: "What creators can use, and what it costs them", icon: "creators" },
  { id: "brand", label: "Brand Portal", blurb: "What brands and agents can use, and what it costs them", icon: "building" },
  { id: "agency", label: "Agency Portal", blurb: "What agencies can use, and what it costs them", icon: "brands" },
];

// Access Control Center: every function of the Creator and Brand portals,
// grouped by module. Each one is Free, needs Credits (one-time for screens,
// per use for actions, per item for lock points) or is Off. Enforced on the
// server — see lib/features.ts, lib/access.ts and each section's layout.
export default async function AdminAccessPage({ searchParams }: { searchParams: Promise<{ portal?: string }> }) {
  const params = await searchParams;
  const tab: Tab = params.portal === "brand" || params.portal === "agency" ? params.portal : "creator";
  // The Agency Portal has the Brand Portal's functions.
  const isAgency = tab === "agency";
  const portal: FeaturePortal = tab === "creator" ? "creator" : "brand";
  const supabase = await createClient();
  const [settings, { data: unlocks }, { count: creatorUnlocks }] = await Promise.all([
    getPlatformSettings(),
    supabase.from("access_unlocks").select("rule_key, credits_spent").limit(50000),
    supabase.from("creator_unlocks").select("brand_id", { count: "exact", head: true }),
  ]);

  // Unlock stats per matrix row: lock points are keyed "rule.<rule>", screens
  // and actions by their feature key.
  const stats: Record<string, { count: number; credits: number }> = {};
  for (const u of (unlocks ?? []) as { rule_key: string; credits_spent: number }[]) {
    const key = (ACCESS_RULE_KEYS as readonly string[]).includes(u.rule_key) ? `rule.${u.rule_key}` : u.rule_key;
    const s = (stats[key] ??= { count: 0, credits: 0 });
    s.count += 1;
    s.credits += u.credits_spent ?? 0;
  }
  // Creator-profile unlocks predate the Access Center and live in creator_unlocks.
  stats["rule.creator_profile"] = { count: creatorUnlocks ?? 0, credits: stats["rule.creator_profile"]?.credits ?? 0 };

  const added = settings.feature_extras.added;
  // The Agency Portal has the Brand Portal's functions, worded for agencies ("Brand profile" → "Agency profile").
  const forAgency = (t: string) => t.replace(/\bBrand\b/g, "Agency").replace(/\bbrand\b/g, "agency");
  const modules = featureModules(portal, added).map((m) => (isAgency ? { ...m, title: forAgency(m.title), items: m.items.map((i) => ({ ...i, title: forAgency(i.title), description: forAgency(i.description) })) } : m));
  const extrasForPortal = FEATURE_EXTRAS.filter((e) => e.portal === portal);
  const addedExtras = extrasForPortal.filter((e) => added.includes(e.key));
  const available = extrasForPortal.filter((e) => !added.includes(e.key));
  const moduleTitle = (id: string) => FEATURE_CATALOG[portal].find((m) => m.id === id)?.title ?? id;
  // What every function is set to for one portal tab (the Agency Portal starts from the Brand Portal).
  const valuesFor = (t: Tab): Record<string, PlanValue> => {
    const out: Record<string, PlanValue> = {};
    for (const item of featureModules(t === "creator" ? "creator" : "brand", added).flatMap((m) => m.items)) {
      if (item.kind === "rule" && item.rule) {
        const r = settings.access[item.rule];
        const o = t === "agency" ? settings.agency_features[item.key] : undefined;
        out[item.key] = o ? { mode: o.mode === "credits" && o.credits > 0 ? "credits" : "free", credits: o.mode === "credits" ? o.credits : 0 } : { mode: r.locked ? "credits" : "free", credits: r.credits };
      } else if (item.kind !== "core") {
        out[item.key] = (t === "agency" ? settings.agency_features[item.key] : undefined) ?? settings.features[item.key] ?? { mode: "free", credits: 0 };
      }
    }
    return out;
  };
  const initial = valuesFor(tab);
  const brandValues = valuesFor("brand");
  const tally = (v: Record<string, PlanValue>) => {
    const list = Object.values(v);
    return { free: list.filter((x) => x.mode === "free" || (x.mode === "credits" && x.credits === 0)).length, credits: list.filter((x) => x.mode === "credits" && x.credits > 0).length, off: list.filter((x) => x.mode === "off").length };
  };
  const summary = Object.fromEntries(PORTALS.map((p) => [p.id, tally(valuesFor(p.id))])) as Record<Tab, { free: number; credits: number; off: number }>;
  const agencyDiffers = Object.entries(valuesFor("agency")).filter(([k, v]) => v.mode !== brandValues[k]?.mode || (v.mode === "credits" && v.credits !== brandValues[k]?.credits)).length;
  const values = Object.values(initial);
  const totalCredits = Object.values(stats).reduce((s, v) => s + v.credits, 0);
  const totalFunctions = modules.reduce((s, m) => s + m.items.length, 0);

  return (
    <div className="fm-page">
      <div className="fm-hero">
        <div className="fm-hero-title">
          <span className="fm-hero-icon">
            <Icon name="shield" size={26} />
          </span>
          <div>
            <h2>Access Control</h2>
            <p>
              Decide what every portal function costs. <b>Free</b> — open to everyone. <b>Credits</b> — screens unlock once per user, actions charge per
              use, lock points charge per item. <b>Off</b> — hidden and blocked. Enforced on the server, never just hidden in the browser.
            </p>
          </div>
        </div>
        <div className="fm-stats">
        <div className="fm-stat blue">
          <span className="fm-stat-icon">
            <Icon name="grid" size={18} />
          </span>
          <span className="fm-stat-text">
            <small>Functions</small>
            <b>{totalFunctions}</b>
          </span>
        </div>
        <div className="fm-stat free">
          <span className="fm-stat-icon">
            <Icon name="check" size={18} />
          </span>
          <span className="fm-stat-text">
            <small>Free</small>
            <b>{values.filter((v) => v.mode === "free").length}</b>
          </span>
        </div>
        <div className="fm-stat credits">
          <span className="fm-stat-icon">
            <Icon name="wallet" size={18} />
          </span>
          <span className="fm-stat-text">
            <small>Credits</small>
            <b>{values.filter((v) => v.mode === "credits").length}</b>
          </span>
        </div>
        <div className="fm-stat off">
          <span className="fm-stat-icon">
            <Icon name="lock" size={18} />
          </span>
          <span className="fm-stat-text">
            <small>Off</small>
            <b>{values.filter((v) => v.mode === "off").length}</b>
          </span>
        </div>
        <div className="fm-stat earned">
          <span className="fm-stat-icon">
            <Icon name="star" size={18} />
          </span>
          <span className="fm-stat-text">
            <small>Credits earned (all portals)</small>
            <b>{totalCredits.toLocaleString("en-IN")}</b>
          </span>
        </div>
        </div>
      </div>

      <div className="fm-portal-tabs" role="tablist">
        {PORTALS.map((p) => {
          const s = summary[p.id];
          const n = Math.max(1, s.free + s.credits + s.off);
          return (
            <Link
              key={p.id}
              href={p.id === "creator" ? "/admin/access" : `/admin/access?portal=${p.id}`}
              role="tab"
              aria-selected={tab === p.id}
              className={`fm-portal-tab ac-${p.id}${tab === p.id ? " active" : ""}`}
            >
              <span className="fm-portal-top">
                <span className="fm-portal-icon">
                  <Icon name={p.icon} size={19} />
                </span>
                <span className="fm-portal-text">
                  <b>{p.label}</b>
                  <small>{p.blurb}</small>
                </span>
                {p.id === "agency" && agencyDiffers > 0 && <em className="fm-portal-diff">{agencyDiffers} differ from Brand</em>}
              </span>
              <span className="fm-portal-bar" aria-hidden>
                <i className="free" style={{ width: `${(s.free / n) * 100}%` }} />
                <i className="credits" style={{ width: `${(s.credits / n) * 100}%` }} />
                <i className="off" style={{ width: `${(s.off / n) * 100}%` }} />
              </span>
              <span className="fm-portal-chips">
                <span>
                  <i className="free" /> {s.free} Free
                </span>
                <span>
                  <i className="credits" /> {s.credits} Credits
                </span>
                <span>
                  <i className="off" /> {s.off} Off
                </span>
              </span>
            </Link>
          );
        })}
      </div>

      {isAgency && (
        <p className="text-xs text-muted" style={{ margin: "0 0 12px" }}>
          Agencies start with the Brand Portal settings. Change a function here and it applies to agencies only; anything you leave as it is keeps following the Brand Portal. Optional functions are added from the Brand Portal tab.
        </p>
      )}

      <section className="fx-extras" style={isAgency ? { display: "none" } : undefined}>
        <div className="fx-strip">
          <div className="fx-strip-info">
            <span className="fx-strip-icon">
              <Icon name="plus" size={22} />
            </span>
            <div>
              <h3>Add a function</h3>
              <p>Bring a smaller function under Access Control — then make it Free, charge Credits for it, or turn it Off. Functions not added here stay free for everyone.</p>
            </div>
          </div>
          <div className="fx-strip-form">
            {available.length > 0 ? (
              <AddFunctionForm
                action={setFeatureExtra.bind(null, "", true)}
                options={available.map((e) => ({ key: e.key, title: e.title, description: e.description, module: moduleTitle(e.module), type: e.kind === "page" ? "screen" : "per use" }))}
              />
            ) : (
              <span className="text-xs text-muted">Every available function is already added.</span>
            )}
          </div>
        </div>
        {addedExtras.length > 0 && (
          <div className="fx-extras-list">
            {addedExtras.map((e) => (
              <div className="fx-extra" key={e.key}>
                <span>
                  <b>{e.title}</b>
                  <small>
                    {moduleTitle(e.module)} · {e.kind === "page" ? "screen" : "per use"}
                  </small>
                </span>
                <ActionForm
                  action={setFeatureExtra.bind(null, e.key, false)}
                  submitLabel="Remove"
                  submitClassName="btn btn-ghost btn-sm"
                  inline
                  confirmMessage={`Remove “${e.title}” from Access Control? It becomes free for everyone.`}
                />
              </div>
            ))}
          </div>
        )}
      </section>

      <PlanAccessEditor
        key={`${tab}-${added.join(",")}`}
        variant="platform"
        action={isAgency ? saveAgencyMatrix : saveFeatureMatrix.bind(null, portal)}
        portals={[{ id: portal, label: tab === "creator" ? "Creator portal" : tab === "brand" ? "Brand portal" : "Agency portal", modules }]}
        defaults={{}}
        initial={initial}
        compareTo={isAgency ? brandValues : undefined}
        accent={tab}
        stats={stats}
        rulePer={Object.fromEntries(ACCESS_RULE_KEYS.map((k) => [k, ACCESS_RULES[k].per]))}
        ruleExtrasHref={{ creator_profile: "/admin/access/creator_profile", chat_contact: "/admin/access/chat_contact" }}
      />
    </div>
  );
}
