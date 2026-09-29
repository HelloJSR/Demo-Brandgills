import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { Icon } from "@/components/icons/Icon";
import { FeatureMatrix, type MatrixValue } from "@/components/admin/FeatureMatrix";
import { getPlatformSettings } from "@/lib/platform-settings";
import { ActionForm } from "@/components/admin/ActionForm";
import { ACCESS_RULES, ACCESS_RULE_KEYS, FEATURE_CATALOG, FEATURE_EXTRAS, featureModules, type FeaturePortal } from "@brandgills/shared";
import { saveFeatureMatrix, setFeatureExtra } from "./actions";

const PORTALS: { id: FeaturePortal; label: string; blurb: string; icon: "creators" | "building" }[] = [
  { id: "creator", label: "Creator Portal", blurb: "What creators can use, and what it costs them", icon: "creators" },
  { id: "brand", label: "Brand Portal", blurb: "What brands, agencies and agents can use, and what it costs them", icon: "building" },
];

// Access Control Center: every function of the Creator and Brand portals,
// grouped by module. Each one is Free, needs Credits (one-time for screens,
// per use for actions, per item for lock points) or is Off. Enforced on the
// server — see lib/features.ts, lib/access.ts and each section's layout.
export default async function AdminAccessPage({ searchParams }: { searchParams: Promise<{ portal?: string }> }) {
  const params = await searchParams;
  const portal: FeaturePortal = params.portal === "brand" ? "brand" : "creator";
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
  const modules = featureModules(portal, added);
  const extrasForPortal = FEATURE_EXTRAS.filter((e) => e.portal === portal);
  const addedExtras = extrasForPortal.filter((e) => added.includes(e.key));
  const available = extrasForPortal.filter((e) => !added.includes(e.key));
  const moduleTitle = (id: string) => FEATURE_CATALOG[portal].find((m) => m.id === id)?.title ?? id;
  const initial: Record<string, MatrixValue> = {};
  for (const item of modules.flatMap((m) => m.items)) {
    if (item.kind === "rule" && item.rule) {
      const r = settings.access[item.rule];
      initial[item.key] = { mode: r.locked ? "credits" : "free", credits: r.credits };
    } else if (item.kind !== "core") {
      initial[item.key] = settings.features[item.key] ?? { mode: "free", credits: 0 };
    }
  }
  const values = Object.values(initial);
  const totalCredits = Object.values(stats).reduce((s, v) => s + v.credits, 0);
  const totalFunctions = modules.reduce((s, m) => s + m.items.length, 0);

  return (
    <div className="fm-page">
      <div className="fm-intro">
        <div>
          <h2>Access Control</h2>
          <p>
            Decide what every portal function costs. <b>Free</b> — open to everyone. <b>Credits</b> — screens unlock once per user, actions charge per
            use, lock points charge per item. <b>Off</b> — hidden and blocked. Enforced on the server, never just hidden in the browser.
          </p>
        </div>
      </div>

      <div className="fm-head-row">
      <div className="fm-portal-tabs" role="tablist">
        {PORTALS.map((p) => (
          <Link
            key={p.id}
            href={p.id === "creator" ? "/admin/access" : "/admin/access?portal=brand"}
            role="tab"
            aria-selected={portal === p.id}
            className={`fm-portal-tab${portal === p.id ? " active" : ""}`}
          >
            <span className="fm-portal-icon">
              <Icon name={p.icon} size={16} />
            </span>
            <span>
              <b>{p.label}</b>
              <small>{p.blurb}</small>
            </span>
          </Link>
        ))}
      </div>

      <div className="fm-stats">
        <div>
          <span>Functions</span>
          <b>{totalFunctions}</b>
        </div>
        <div>
          <span>Free</span>
          <b className="free">{values.filter((v) => v.mode === "free").length}</b>
        </div>
        <div>
          <span>Credits</span>
          <b className="credits">{values.filter((v) => v.mode === "credits").length}</b>
        </div>
        <div>
          <span>Off</span>
          <b className="off">{values.filter((v) => v.mode === "off").length}</b>
        </div>
        <div>
          <span>Credits earned (all portals)</span>
          <b>{totalCredits.toLocaleString("en-IN")}</b>
        </div>
      </div>

      </div>

      <section className="fx-extras">
        <div className="fx-extras-head">
          <div>
            <h3>
              <Icon name="plus" size={15} /> Add a function
            </h3>
            <p>Bring a smaller function under Access Control — then make it Free, charge Credits for it, or turn it Off. Functions not added here stay free for everyone.</p>
          </div>
          {available.length > 0 ? (
            <ActionForm action={setFeatureExtra.bind(null, "", true)} submitLabel="Add function" inline className="fx-extras-add">
              <select name="extra_key" defaultValue="" required aria-label="Function to add">
                <option value="" disabled>
                  Choose a function…
                </option>
                {available.map((e) => (
                  <option key={e.key} value={e.key}>
                    {moduleTitle(e.module)} → {e.title}
                  </option>
                ))}
              </select>
            </ActionForm>
          ) : (
            <span className="text-xs text-muted">Every available function is already added.</span>
          )}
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

      <FeatureMatrix
        key={`${portal}-${added.join(",")}`}
        action={saveFeatureMatrix.bind(null, portal)}
        modules={modules}
        initial={initial}
        stats={stats}
        rulePer={Object.fromEntries(ACCESS_RULE_KEYS.map((k) => [k, ACCESS_RULES[k].per]))}
        ruleExtrasHref={{ creator_profile: "/admin/access/creator_profile", chat_contact: "/admin/access/chat_contact" }}
      />
    </div>
  );
}
