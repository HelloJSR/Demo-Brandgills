import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui/PageHeader";
import { MetricCard } from "@/components/dashboard/MetricCard";
import { Icon, type IconName } from "@/components/icons/Icon";
import Link from "next/link";
import { StatusBadge } from "@/components/admin/AdminUi";
import { getPlatformSettings } from "@/lib/platform-settings";
import { ACCESS_RULES, ACCESS_RULE_KEYS, type AccessRuleKey } from "@brandgills/shared";

const PORTAL_META: Record<string, { label: string; icon: IconName; blurb: string }> = {
  creator: { label: "Creator Portal", icon: "creators", blurb: "What creators can see about brands" },
  brand: { label: "Brand Portal", icon: "building", blurb: "What brands can see about creators" },
  both: { label: "Chat (both sides)", icon: "chat", blurb: "What either side can share in chat" },
};


// Access Control Center: every place where brands and creators could learn
// who the other is — and take the deal off-platform — is a lock point the
// admin controls: locked or open, and how many credits unlocking costs.
export default async function AdminAccessPage() {
  const supabase = await createClient();
  const [settings, { data: unlocks }, { count: creatorUnlocks }] = await Promise.all([
    getPlatformSettings(),
    supabase.from("access_unlocks").select("rule_key, credits_spent").limit(20000),
    supabase.from("creator_unlocks").select("brand_id", { count: "exact", head: true }),
  ]);

  const stats = new Map<string, { count: number; credits: number }>();
  for (const u of (unlocks ?? []) as { rule_key: string; credits_spent: number }[]) {
    const s = stats.get(u.rule_key) ?? { count: 0, credits: 0 };
    s.count += 1;
    s.credits += u.credits_spent ?? 0;
    stats.set(u.rule_key, s);
  }
  // Creator-profile unlocks predate the Access Center and live in creator_unlocks.
  stats.set("creator_profile", { count: creatorUnlocks ?? 0, credits: 0 });

  const lockedCount = ACCESS_RULE_KEYS.filter((k) => settings.access[k].locked).length;
  const totalCredits = Array.from(stats.values()).reduce((s, v) => s + v.credits, 0);
  const totalUnlocks = Array.from(stats.values()).reduce((s, v) => s + v.count, 0);
  const groups = (["creator", "brand", "both"] as const).map((portal) => ({
    portal,
    keys: ACCESS_RULE_KEYS.filter((k) => ACCESS_RULES[k].portal === portal),
  }));

  return (
    <div>
      <PageHeader title="Access Control" />

      <div className="alert-banner mb-16 admin-info-banner">
        <Icon name="shield" size={15} />
        <span>
          Decide what brands and creators can see about each other, and what it costs in credits to unlock it — so contact happens through BrandGills,
          not around it. Changes apply immediately. Hidden details are removed on the server, never just visually covered.
        </span>
      </div>

      <div className="grid grid-4 mb-16">
        <MetricCard label="Lock Points" value={ACCESS_RULE_KEYS.length} icon="shield" note={`${lockedCount} locked`} />
        <MetricCard label="Unlocks So Far" value={totalUnlocks} icon="lock" />
        <MetricCard label="Credits Earned" value={totalCredits} icon="ai" note="From Access Center unlocks" />
        <MetricCard label="Creator Unlocks" value={creatorUnlocks ?? 0} icon="creators" note="Brands → creators" />
      </div>

      {groups.map((g) => (
        <section className="access-group" key={g.portal}>
          <div className="access-group-head">
            <span className="m-icon-badge">
              <Icon name={PORTAL_META[g.portal].icon} size={16} />
            </span>
            <div>
              <h3>{PORTAL_META[g.portal].label}</h3>
              <p className="text-xs text-muted">{PORTAL_META[g.portal].blurb}</p>
            </div>
          </div>
          <div className="access-grid">
            {g.keys.map((key) => (
              <AccessRuleCard key={key} ruleKey={key} settings={settings.access[key]} stat={stats.get(key) ?? { count: 0, credits: 0 }} />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

function AccessRuleCard({
  ruleKey,
  settings,
  stat,
}: {
  ruleKey: AccessRuleKey;
  settings: { locked: boolean; credits: number; hide?: string[]; allow_unlock?: boolean };
  stat: { count: number; credits: number };
}) {
  const meta = ACCESS_RULES[ruleKey];
  return (
    <div className={`card access-card${settings.locked ? " is-locked" : ""}`}>
      <div className="access-card-head">
        <div>
          <h4>{meta.title}</h4>
          <div className="text-xs text-muted">Unlocked per {meta.per}</div>
        </div>
        <StatusBadge tone={settings.locked ? "warning" : "success"}>
          <Icon name={settings.locked ? "lock" : "eye"} size={11} /> {settings.locked ? "Locked" : "Open"}
        </StatusBadge>
      </div>
      <p className="text-sm access-card-desc">{meta.description}</p>
      <div className="access-applies">
        {meta.appliesTo.map((a) => (
          <span className="chip" key={a}>
            {a}
          </span>
        ))}
      </div>

      <div className="adm-summary-rows access-card-summary">
        <div>
          <span>Unlock cost</span>
          <b>{settings.credits > 0 ? `${settings.credits} credits` : "Free"}</b>
        </div>
        {ruleKey === "creator_profile" && (
          <div>
            <span>Also hidden</span>
            <b>{(settings.hide ?? []).length ? (settings.hide ?? []).map((f) => (f === "name" ? "Name" : "Photo")).join(", ") : "—"}</b>
          </div>
        )}
        {ruleKey === "chat_contact" && (
          <div>
            <span>Can be unlocked</span>
            <b>{settings.allow_unlock !== false ? "Yes" : "No"}</b>
          </div>
        )}
      </div>

      <div className="access-card-stats">
        <Link href={`/admin/access/${ruleKey}`} className="btn btn-secondary btn-sm access-edit-btn">
          <Icon name="edit" size={13} /> Edit rule
        </Link>
        <span>
          <Icon name="lock" size={11} /> {stat.count} unlock{stat.count === 1 ? "" : "s"}
        </span>
        {stat.credits > 0 && (
          <span>
            <Icon name="ai" size={11} /> {stat.credits} credits spent
          </span>
        )}
      </div>
    </div>
  );
}
