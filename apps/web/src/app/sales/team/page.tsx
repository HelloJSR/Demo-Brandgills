import "../../sales-team.css";
import { requireRole } from "@/lib/auth/require-role";
import { getSalesContext, isLive, monthStartIso } from "@/lib/sales-portal";
import { getPlatformSettings } from "@/lib/platform-settings";
import { ENGAGEMENTS, type Engagement } from "@/lib/sales-agents";
import { fmtDate } from "@/lib/format";
import { SalesTeamBoard } from "@/components/sales/team/SalesTeamBoard";
import { createAdminClient } from "@/lib/supabase/admin";
import { countryName } from "@/lib/geo-regions";
import { isTeamSale } from "@brandgills/shared";
import type { AgentStatus, TeamAgent, TeamSponsor } from "@/components/sales/team/team-types";

// §4.22 "Sales Team Leaders — monitor team sales, targets, performance".
// The whole downline as an org chart / list with each agent's sales, and
// "Add sales agent" under the viewer or anyone active in their team (their
// commission is the admin's standard rate; the viewer's own never changes).
export default async function SalesTeamPage({ searchParams }: { searchParams: Promise<{ add?: string }> }) {
  const me = await requireRole("sales");
  const [ctx, settings, params] = await Promise.all([getSalesContext(me), getPlatformSettings(), searchParams]);
  const standardPct = settings.sales.default_commission_pct;
  const monthStart = monthStartIso();

  // Last 6 months, oldest first.
  const now = new Date();
  const monthDates = Array.from({ length: 6 }, (_, i) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (5 - i), 1)));
  const monthKeys = monthDates.map((d) => d.toISOString().slice(0, 7));
  const months = monthDates.map((d) => d.toLocaleDateString("en-GB", { month: "short", timeZone: "UTC" }));

  // Whoever the viewer reports to: shown above them in the tree, with how to reach them (e-mail, number, location).
  let sponsor: TeamSponsor | null = null;
  if (me.referred_by) {
    const service = createAdminClient();
    const [{ data: sp }, { data: auth }, { data: det }] = await Promise.all([
      service.from("profiles").select("id, full_name, business_name, username, mobile, country, referral_code").eq("id", me.referred_by).maybeSingle(),
      service.auth.admin.getUserById(me.referred_by),
      // Missing table (migration 0064 not run yet) just means no city.
      service.from("sales_agent_details").select("city, country").eq("profile_id", me.referred_by).maybeSingle(),
    ]);
    if (sp) {
      const country = det?.country || sp.country;
      sponsor = {
        id: sp.id,
        name: sp.full_name || sp.business_name || sp.username || "Your sponsor",
        code: sp.referral_code,
        email: auth?.user?.email ?? null,
        phone: sp.mobile,
        location: [det?.city, country ? countryName(country) : null].filter(Boolean).join(", ") || null,
      };
    }
  }

  const agents: TeamAgent[] = ctx.team.map((t) => {
    const details = ctx.details.get(t.id);
    const all = ctx.teamSales.filter((x) => x.sales_id === t.id).sort((a, b) => (a.created_at < b.created_at ? 1 : -1));
    const live = all.filter(isLive);
    const sum = (list: typeof live) => list.reduce((a, b) => a + Number(b.sale_amount), 0);
    const status: AgentStatus = t.status !== "active" ? "inactive" : details && !details.activated_at ? "invited" : "active";
    return {
      id: t.id,
      name: t.name,
      code: t.referralCode,
      sponsorId: t.sponsorId ?? me.id,
      depth: t.depth,
      joined: t.joinedAt,
      joinedLabel: fmtDate(t.joinedAt),
      status,
      email: details?.email ?? null,
      phone: t.mobile,
      photo: details?.photo_url ?? null,
      city: details?.city ?? null,
      territory: details?.territory ?? null,
      engagement: details?.engagement && details.engagement in ENGAGEMENTS ? ENGAGEMENTS[details.engagement as Engagement] : null,
      commissionPct: t.commissionPct ?? standardPct,
      month: sum(live.filter((x) => x.created_at >= monthStart)),
      total: sum(live),
      target: ctx.teamTargets.get(t.id) ?? null,
      history: monthKeys.map((k) => sum(live.filter((x) => x.created_at.slice(0, 7) === k))),
      sales: all.slice(0, 50).map((x) => ({
        id: x.id,
        customer: x.customer_name ?? "",
        item: x.item_label,
        amount: Number(x.sale_amount),
        date: x.created_at,
        dateLabel: fmtDate(x.created_at),
        status: x.status,
      })),
      earnedFrom: ctx.sales.filter((s) => isTeamSale(s) && s.earned_from_id === t.id && isLive(s)).reduce((a, b) => a + Number(b.commission_amount), 0),
      loginSentLabel: details?.login_sent_at ? fmtDate(details.login_sent_at) : null,
    };
  });

  return (
    <SalesTeamBoard
      viewer={{
        id: me.id,
        name: me.full_name || me.username || "You",
        code: ctx.code,
        link: ctx.link,
        commissionPct: me.sales_commission_pct ?? standardPct,
        country: me.country,
      }}
      agents={agents}
      sponsor={sponsor}
      overridePcts={settings.sales.override_pcts}
      standardPct={standardPct}
      months={months}
      monthKeys={monthKeys}
      openAdd={params.add === "1"}
    />
  );
}
