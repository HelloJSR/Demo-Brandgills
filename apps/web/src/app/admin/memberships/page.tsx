import Link from "next/link";
import { ExportCsvButton } from "@/components/ui/ExportCsvButton";
import { createClient } from "@/lib/supabase/server";
import { Icon } from "@/components/icons/Icon";
import { EmptyState } from "@/components/ui/EmptyState";
import { MetricCard } from "@/components/dashboard/MetricCard";
import { DataTable } from "@/components/ui/DataTable";
import { PersonCell } from "@/components/ui/cells";
import { SectionCard, StatusBadge, FilterBar } from "@/components/admin/AdminUi";
import { displayName, getProfilesMap, humanize, dateRange } from "@/lib/admin/data";
import { getLocationScope } from "@/lib/admin/location";
import { OWNER_JOIN, geoCols, geoPeople, geoWhere } from "@/lib/admin/geo-scope";
import { fmtDate, nowMs } from "@/lib/format";
import { parsePlanAccess } from "@/lib/plan-access";
import type { MembershipPlan } from "@brandgills/shared";
import { audienceLabel } from "@/lib/plan-audience";
import { validityLabel } from "@/lib/plan-period";
import { BILLING_PERIODS, parsePlanBilling, planOptions } from "@/lib/plan-billing";
import { isTrialPlanName } from "@/lib/trial";
import { parsePlanTrial, trialLabel } from "@/lib/plan-trial";
import { getAdminMoney } from "@/lib/admin/money";
import { ActionForm } from "@/components/admin/ActionForm";
import { deleteMembershipPlan, setPlanState } from "./actions";

type Search = { from?: string; to?: string; range?: string };

export default async function AdminMembershipsPage({ searchParams }: { searchParams: Promise<Search> }) {
  const { fmtAdmin, moneyIcon } = await getAdminMoney();
  const params = await searchParams;
  const { fromIso, toIso } = dateRange(params.from, params.to);
  const supabase = await createClient();
  const geo = await getLocationScope();
  const nowIso = new Date().toISOString();
  const [{ data: plans }, { data: subs }, { data: activeMembers }] = await Promise.all([
    supabase.from("membership_plans").select("*").order("sort_order"),
    geoWhere(
      supabase.from("membership_subscriptions").select(geoCols("id, profile_id, plan_name, price_inr, source, starts_at, expires_at, created_at", OWNER_JOIN, geo)).gte("created_at", fromIso ?? "1970-01-01T00:00:00.000Z").lte("created_at", toIso ?? "2100-01-01T00:00:00.000Z").order("created_at", { ascending: false }).limit(fromIso || toIso ? 300 : 25),
      geo,
      "profiles.country",
      "profile_id",
    ),
    geoPeople(supabase.from("profiles").select("membership_plan, membership_expires_at").gt("membership_expires_at", nowIso).limit(10000), geo),
  ]);
  // Free-trial plans are managed on Admin → Trial Version.
  const planRows = ((plans ?? []) as MembershipPlan[]).filter((p) => !isTrialPlanName(p.name));
  const subRows = (subs ?? []) as { id: string; profile_id: string; plan_name: string; price_inr: number; source: string; starts_at: string; expires_at: string; created_at: string }[];
  const people = await getProfilesMap(subRows.map((s) => s.profile_id));
  const members = (activeMembers ?? []) as { membership_plan: string | null; membership_expires_at: string }[];
  const in7Days = nowMs() + 7 * 86_400_000;
  const expiringSoon = members.filter((m) => new Date(m.membership_expires_at).getTime() < in7Days).length;
  const membersByPlan = members.reduce<Record<string, number>>((acc, m) => {
    const k = m.membership_plan ?? "—";
    acc[k] = (acc[k] ?? 0) + 1;
    return acc;
  }, {});

  return (
    <div>
      <div className="grid grid-4 mb-16">
        <MetricCard label="Plans" value={planRows.length} icon="loyalty" note={`${planRows.filter((p) => p.active).length} active`} />
        <MetricCard label="Active Members" value={members.length} icon="users" />
        <MetricCard label="Expiring in 7 days" value={expiringSoon} icon="clock" note="Renewal reminders due" />
        <MetricCard label="Recent Sales" value={fmtAdmin(subRows.reduce((s, r) => s + Number(r.price_inr), 0))} icon={moneyIcon} note="Last 25 activations" />
      </div>

      <div className="adm-list-head">
        <div>
          <h3>Plans</h3>
          <p>Shown on the Wallet page of each plan&apos;s audience.</p>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <Link href="/admin/access" className="btn btn-secondary" title="What users with no plan get — plans take priority over it">
            <Icon name="lock" size={15} /> Default access rules
          </Link>
          <Link href="/admin/pricing/countries" className="btn btn-secondary">
            <Icon name="globe" size={15} /> Country Pricing
          </Link>
          <Link href="/admin/memberships/new" className="btn btn-gold">
            <Icon name="plus" size={15} /> New plan
          </Link>
        </div>
      </div>

      {planRows.length === 0 ? (
        <div className="card mb-16">
          <EmptyState icon="loyalty" title="No membership plans yet" desc="Create a plan so creators and brands can subscribe." compact />
        </div>
      ) : (
        <div className="adm-summary-grid mb-16">
          {planRows.map((p) => (
            <div className="adm-summary" key={p.id}>
              <div className="adm-summary-top">
                <span className="adm-summary-icon">
                  <Icon name="loyalty" size={16} />
                </span>
                <div className="adm-summary-title">
                  <h4>{p.name}</h4>
                  <p>{audienceLabel(p.audience)}</p>
                </div>
                <StatusBadge tone={p.active ? "success" : p.draft ? "warning" : "neutral"}>{p.active ? "Live" : p.draft ? "Draft" : "Hidden"}</StatusBadge>
              </div>
              {(() => {
                const first = planOptions(p)[0];
                return (
                  <div className="adm-price">
                    {first.listInr > first.priceInr && <s className="adm-price-was">{fmtAdmin(first.listInr)}</s>}
                    {fmtAdmin(first.priceInr)} <small>/ {first.per}</small>
                  </div>
                );
              })()}
              <div className="adm-summary-rows">
                <div>
                  <span>Credits included</span>
                  <b>{p.credits_included}</b>
                </div>
                <div>
                  <span>AI generations / month</span>
                  <b>{p.ai_monthly_limit ?? "Unlimited"}</b>
                </div>
                <div>
                  <span>Benefits</span>
                  <b>{p.features.length}</b>
                </div>
                <div>
                  <span>Custom access rules</span>
                  <b>{Object.keys(parsePlanAccess(p.access)).length || "None"}</b>
                </div>
                <div>
                  <span>Trial</span>
                  <b>{(() => {
                    const t = parsePlanTrial(p as { access?: unknown; trial_days?: number | null });
                    return t.enabled ? `${trialLabel(t, (n) => fmtAdmin(n), nowMs())}${t.autoConvert ? " · auto-converts" : t.card ? " · card" : ""}` : "None";
                  })()}</b>
                </div>
                {planOptions(p).map((o) => (
                  <div key={o.period ?? "own"}>
                    <span>{o.period ? BILLING_PERIODS.find((b) => b.key === o.period)!.label : validityLabel(o.days)}</span>
                    <b>
                      {o.listInr > o.priceInr && <s className="adm-price-was">{fmtAdmin(o.listInr)}</s>}
                      {fmtAdmin(o.priceInr)}
                    </b>
                  </div>
                ))}
                <div>
                  <span>Discount</span>
                  <b>{(() => {
                    const d = parsePlanBilling(p)?.discount;
                    return d ? (d.type === "pct" ? `${d.value}% off` : `${fmtAdmin(d.value)} off`) : "None";
                  })()}</b>
                </div>
              </div>
              <div className="adm-plan-foot">
                <span className="text-xs text-muted">
                  {(membersByPlan[p.name] ?? 0).toLocaleString("en-US")} active member{(membersByPlan[p.name] ?? 0) === 1 ? "" : "s"}
                  {(membersByPlan[p.name] ?? 0) > 0 ? " · hide it instead of deleting" : " · safe to delete"}
                </span>
                <div className="adm-plan-acts">
                  {p.active ? (
                    <ActionForm action={setPlanState.bind(null, p.id, "hidden")} submitLabel="Hide" submitClassName="btn btn-secondary btn-sm" confirmMessage={`Hide "${p.name}"? Nobody new can buy it; current members keep it until it expires.`} inline />
                  ) : (
                    <ActionForm action={setPlanState.bind(null, p.id, "live")} submitLabel={p.draft ? "Publish" : "Show"} submitClassName="btn btn-secondary btn-sm" inline />
                  )}
                  {p.draft ? (
                    <ActionForm action={setPlanState.bind(null, p.id, "hidden")} submitLabel="Out of draft" submitClassName="btn btn-secondary btn-sm" inline />
                  ) : (
                    <ActionForm action={setPlanState.bind(null, p.id, "draft")} submitLabel="Move to draft" submitClassName="btn btn-secondary btn-sm" confirmMessage={`Move "${p.name}" to drafts? It is hidden from users until you publish it.`} inline />
                  )}
                  {(membersByPlan[p.name] ?? 0) > 0 ? (
                    <button type="button" className="btn btn-secondary btn-sm" disabled title={`${membersByPlan[p.name]} member(s) are on this plan right now. Hide it instead: they keep it until it expires and nobody new can buy it.`}>
                      <Icon name="lock" size={12} /> Delete
                    </button>
                  ) : (
                    <ActionForm action={deleteMembershipPlan.bind(null, p.id)} submitLabel="Delete" submitClassName="btn btn-secondary btn-sm adm-del" confirmMessage={`Delete "${p.name}" for good? Past purchases keep their plan name in the reports.`} inline />
                  )}
                  <Link href={`/admin/memberships/${p.id}/access`} className="btn btn-secondary btn-sm">
                    <Icon name="lock" size={13} /> Access
                  </Link>
                  <Link href={`/admin/memberships/${p.id}`} className="btn btn-secondary btn-sm adm-span2">
                    <Icon name="edit" size={13} /> Edit
                  </Link>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      <SectionCard title="Recent Activations" flush>
        <FilterBar
          basePath="/admin/memberships"
          values={params}
          dates
          right={
            <ExportCsvButton
              filename="brandgills-membership-activations.csv"
              headers={["Member", "Plan", "Price", "Source", "Starts", "Expires"]}
              rows={subRows.map((s) => [displayName(people.get(s.profile_id)), s.plan_name, Number(s.price_inr), s.source, s.starts_at.slice(0, 10), s.expires_at.slice(0, 10)])}
            />
          }
        />
        <DataTable
          rows={subRows}
          emptyTitle="No memberships activated yet"
          columns={[
            {
              label: "Member",
              render: (s) => (
                <PersonCell href={`/admin/users/${s.profile_id}`} name={displayName(people.get(s.profile_id))} avatarUrl={people.get(s.profile_id)?.avatar_url} />
              ),
            },
            { label: "Plan", render: (s) => s.plan_name },
            { label: "Price", render: (s) => fmtAdmin(Number(s.price_inr)), align: "right" as const, nowrap: true },
            { label: "Source", render: (s) => humanize(s.source === "admin" ? "assigned_by_admin" : "self_purchase") },
            { label: "Valid", render: (s) => `${fmtDate(s.starts_at)} → ${fmtDate(s.expires_at)}`, nowrap: true },
          ]}
        />
      </SectionCard>
    </div>
  );
}
