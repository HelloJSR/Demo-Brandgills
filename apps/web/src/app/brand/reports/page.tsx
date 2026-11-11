import "../../reports.css";
import "../../finance.css";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { getBrandAnalytics, type ReportDeal } from "@/lib/brand-analytics";
import { parseRangeKey, rangeBounds } from "@/lib/date-range";
import { nowMs } from "@/lib/format";
import { fmtCurrencyLocalized } from "@/lib/currency";
import { PageHeader } from "@/components/ui/PageHeader";
import { ExportCsvButton } from "@/components/ui/ExportCsvButton";
import { ReportFilters } from "@/components/reports/ReportFilters";
import { BarChart, Donut, HBars, LineChart } from "@/components/reports/Charts";

type Search = { range?: string; from?: string; to?: string; campaign?: string; type?: string; platform?: string; niche?: string; location?: string; tier?: string; creator?: string };

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const DAY = 86_400_000;
const short = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(1)}K` : String(Math.round(n)));

function sumBy(deals: ReportDeal[], key: keyof ReportDeal, value: (d: ReportDeal) => number) {
  const m = new Map<string, number>();
  for (const d of deals) m.set(String(d[key]), (m.get(String(d[key])) ?? 0) + value(d));
  return [...m.entries()].map(([label, v]) => ({ label, value: v })).sort((a, b) => b.value - a.value);
}

/** Buckets for the trend chart: days for a short range, weeks or months for a longer one. */
function buckets(deals: ReportDeal[], fromIso: string | null, toIso: string | null) {
  const end = toIso ? new Date(toIso).getTime() : nowMs();
  const first = deals.length ? Math.min(...deals.map((d) => new Date(d.date).getTime())) : end - 30 * DAY;
  const start = fromIso ? new Date(fromIso).getTime() : first;
  const span = Math.max(DAY, end - start);
  const size = span <= 31 * DAY ? DAY : span <= 180 * DAY ? 7 * DAY : 30 * DAY;
  const count = Math.min(60, Math.max(2, Math.ceil(span / size)));
  const out = Array.from({ length: count }, (_, i) => {
    const s = end - (count - i) * size;
    const e = s + size;
    const inB = deals.filter((d) => {
      const t = new Date(d.date).getTime();
      return t >= s && t < e;
    });
    return {
      label: new Date(e - 1).toLocaleDateString("en-GB", size === 30 * DAY ? { month: "short", year: "2-digit" } : { day: "numeric", month: "short" }),
      cost: inB.reduce((n, d) => n + d.cost, 0),
      engagements: inB.reduce((n, d) => n + d.estEngagements, 0),
      deals: inB.length,
    };
  });
  return { out, unit: size === DAY ? "Day by day" : size === 7 * DAY ? "Week by week" : "Month by month" };
}

// Finance → Reports: spend, reach and return, by date, campaign, niche, location and creator size.
export default async function BrandReportsPage({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  const profile = await getCurrentProfile();
  const bounds = rangeBounds(parseRangeKey(sp.range), new Date(nowMs()), sp.from, sp.to);
  const a = await getBrandAnalytics(profile.id, bounds, sp);
  const deals = a.deals;
  const money = (n: number) => fmtCurrencyLocalized(n, profile.country);

  const committed = deals.reduce((n, d) => n + d.cost, 0);
  const released = deals.filter((d) => d.completed).reduce((n, d) => n + d.cost, 0);
  const reach = deals.reduce((n, d) => n + d.estReach, 0);
  const engagements = deals.reduce((n, d) => n + d.estEngagements, 0);
  const er = reach ? (engagements / reach) * 100 : 0;
  const cpe = engagements ? committed / engagements : 0;
  const barter = deals.filter((d) => d.type === "Barter").length;

  const trend = buckets(deals, bounds.fromIso, bounds.toIso);
  const byWeekday = WEEKDAYS.map((_, i) => deals.filter((d) => new Date(d.date).getDay() === i).length + a.creatorsViewed.filter((v) => new Date(v.date).getDay() === i).length);
  const busiest = byWeekday.some((n) => n > 0) ? byWeekday.indexOf(Math.max(...byWeekday)) : -1;

  const perGroup = (key: "campaignTitle" | "tier" | "creatorName") =>
    [...new Set(deals.map((d) => d[key]))].map((label) => {
      const x = deals.filter((d) => d[key] === label);
      const c = x.reduce((n, d) => n + d.cost, 0);
      const e = x.reduce((n, d) => n + d.estEngagements, 0);
      const r = x.reduce((n, d) => n + d.estReach, 0);
      return { label, deals: x.length, done: x.filter((d) => d.completed).length, cost: c, reach: r, engagements: e, er: r ? (e / r) * 100 : 0, cpe: e ? c / e : 0, type: x[0]?.type };
    });
  const campaigns = perGroup("campaignTitle").sort((p, q) => q.cost - p.cost);
  const bestCampaign = campaigns.filter((c) => c.cpe > 0).sort((p, q) => p.cpe - q.cpe)[0];
  const tiers = perGroup("tier").sort((p, q) => q.deals - p.deals);
  const bestTier = tiers.filter((t) => t.cpe > 0).sort((p, q) => p.cpe - q.cpe)[0];
  const creators = perGroup("creatorName").sort((p, q) => q.er - p.er || q.deals - p.deals);
  const noAccounts = deals.length > 0 && reach === 0;

  const csv = deals.map((d) => [d.date.slice(0, 10), d.campaignTitle, d.type, d.creatorName, d.platform, d.niche, d.location, d.tier, d.stage, d.cost, d.estReach, d.estEngagements]);

  return (
    <div className="rp">
      <PageHeader
        title="Reports"
        sub="How your campaigns perform: spend, reach, engagement and return, by date, niche, location and creator size. Every filter changes every chart."
        actions={<ExportCsvButton filename="brandgills-report.csv" headers={["Date", "Campaign", "Type", "Creator", "Platform", "Niche", "Location", "Creator size", "Stage", "Cost (INR)", "Est. reach", "Est. engagements"]} rows={csv} />}
      />

      <ReportFilters
        fields={[
          { key: "campaign", label: "All campaigns", options: a.options.campaigns.map((c) => ({ value: c.id, label: c.title })) },
          { key: "type", label: "Paid & Barter", options: [{ value: "Paid", label: "Paid" }, { value: "Barter", label: "Barter" }] },
          { key: "platform", label: "All platforms", options: a.options.platforms.map((p) => ({ value: p, label: p })) },
          { key: "niche", label: "All niches", options: a.options.niches.map((n) => ({ value: n, label: n })) },
          { key: "location", label: "All locations", options: a.options.locations.map((l) => ({ value: l, label: l })) },
          { key: "tier", label: "All creator sizes", options: a.options.tiers.map((t) => ({ value: t, label: t })) },
          { key: "creator", label: "All creators", options: a.options.creators.map((c) => ({ value: c.id, label: c.name })) },
        ]}
      />

      <div className="rp-kpis">
        <div className="card rp-kpi">
          <span>Money committed</span>
          <b>{money(committed)}</b>
          <small>{money(released)} released to creators</small>
        </div>
        <div className="card rp-kpi">
          <span>Collaborations</span>
          <b>{deals.length}</b>
          <small>
            {deals.filter((d) => d.completed).length} completed · {barter} barter
          </small>
        </div>
        <div className="card rp-kpi">
          <span>Estimated reach</span>
          <b>{short(reach)}</b>
          <small>Followers of your creators</small>
        </div>
        <div className="card rp-kpi">
          <span>Estimated engagements</span>
          <b>{short(engagements)}</b>
          <small>From their engagement rates</small>
        </div>
        <div className="card rp-kpi">
          <span>Engagement rate</span>
          <b>{er ? `${er.toFixed(2)}%` : "—"}</b>
          <small>{er ? (er >= 3 ? "Above" : "Below") + " the 3% benchmark" : "Needs connected accounts"}</small>
        </div>
        <div className="card rp-kpi">
          <span>Cost per engagement</span>
          <b>{cpe ? money(cpe) : "—"}</b>
          <small>Your return on engagement</small>
        </div>
        <div className="card rp-kpi">
          <span>Applications received</span>
          <b>{a.applications}</b>
          <small>On all your campaigns</small>
        </div>
        <div className="card rp-kpi">
          <span>Creators viewed</span>
          <b>{a.creatorsViewed.length}</b>
          <small>Profiles you opened</small>
        </div>
      </div>

      {noAccounts && (
        <div className="alert-banner info mb-16">
          Reach and engagement come from your creators&apos; connected social accounts. None of them has connected one yet, so those numbers show as 0 for now.
        </div>
      )}

      {deals.length === 0 ? (
        <div className="card rp-empty">
          <b>No collaborations match these filters</b>
          <span>Agreed collaborations show up here with their cost, reach and engagement.</span>
        </div>
      ) : (
        <>
          <div className="rp-grid rp-wide">
            <div className="card rp-card">
              <h3>Trend over time</h3>
              <p>{trend.unit}, like Google Trends.</p>
              <div className="rp-legend">
                <span>
                  <i style={{ background: "var(--rp-1)" }} />
                  Money committed
                </span>
                <span>
                  <i style={{ background: "var(--rp-2)" }} />
                  Estimated engagements
                </span>
              </div>
              <LineChart
                labels={trend.out.map((b) => b.label)}
                series={[
                  { name: "Money committed", values: trend.out.map((b) => b.cost), color: "var(--rp-1)", fill: true },
                  { name: "Estimated engagements", values: trend.out.map((b) => b.engagements), color: "var(--rp-2)" },
                ]}
              />
            </div>
            <div className="card rp-card">
              <h3>Busiest days</h3>
              <p>{busiest >= 0 ? <>Most activity on <b>{WEEKDAYS[busiest]}</b> (deals started and creators viewed).</> : "No activity yet."}</p>
              <BarChart labels={WEEKDAYS} values={byWeekday} highlight={busiest} width={300} height={220} />
            </div>
          </div>

          <div className="rp-grid">
            <div className="card rp-card">
              <h3>Spend by niche</h3>
              <p>Where your budget went.</p>
              <Donut parts={sumBy(deals, "niche", (d) => d.cost).slice(0, 6)} money={money} />
            </div>
            <div className="card rp-card">
              <h3>Spend by location</h3>
              <p>Cities your collaborations target.</p>
              <HBars rows={sumBy(deals, "location", (d) => d.cost).slice(0, 8)} format={money} />
            </div>
          </div>

          <div className="rp-grid">
            <div className="card rp-card">
              <h3>Creator size</h3>
              <p>{bestTier ? <>Cheapest engagement: <b>{bestTier.label}</b> creators.</> : "Nano, micro, mid and macro creators side by side."}</p>
              <div className="rp-table">
                <table className="dtable">
                  <thead>
                    <tr>
                      <th>Size</th>
                      <th className="num">Deals</th>
                      <th className="num">Eng. rate</th>
                      <th className="num">Cost / eng.</th>
                      <th className="num">Cost</th>
                    </tr>
                  </thead>
                  <tbody>
                    {tiers.map((t) => (
                      <tr key={t.label}>
                        <td>{t.label}</td>
                        <td className="num">{t.deals}</td>
                        <td className="num">{t.er ? `${t.er.toFixed(2)}%` : "—"}</td>
                        <td className="num">{t.cpe ? money(t.cpe) : "—"}</td>
                        <td className="num">{money(t.cost)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
            <div className="card rp-card">
              <h3>Reach by platform</h3>
              <p>Which app brings the most eyes.</p>
              <HBars rows={sumBy(deals, "platform", (d) => d.estReach)} format={short} />
            </div>
          </div>

          <div className="card rp-card mb-16">
            <h3>Campaign performance</h3>
            <p>{bestCampaign ? <>Best value: <b className="rp-best">{bestCampaign.label}</b>, the lowest cost per engagement.</> : "Each campaign's creators, cost and return."}</p>
            <div className="rp-table">
              <table className="dtable">
                <thead>
                  <tr>
                    <th>Campaign</th>
                    <th>Type</th>
                    <th className="num">Creators</th>
                    <th className="num">Completed</th>
                    <th className="num">Reach</th>
                    <th className="num">Engagements</th>
                    <th className="num">Eng. rate</th>
                    <th className="num">Cost</th>
                    <th className="num">Cost / eng.</th>
                  </tr>
                </thead>
                <tbody>
                  {campaigns.map((c) => (
                    <tr key={c.label}>
                      <td>{c === bestCampaign ? "★ " : ""}{c.label}</td>
                      <td>
                        <span className={`fin-pill ${c.type === "Paid" ? "info" : "warn"}`}>{c.type}</span>
                      </td>
                      <td className="num">{c.deals}</td>
                      <td className="num">{c.done}</td>
                      <td className="num">{short(c.reach)}</td>
                      <td className="num">{short(c.engagements)}</td>
                      <td className="num">{c.er ? `${c.er.toFixed(2)}%` : "—"}</td>
                      <td className="num">{money(c.cost)}</td>
                      <td className="num">{c.cpe ? money(c.cpe) : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="rp-grid rp-wide">
            <div className="card rp-card">
              <h3>Top creators</h3>
              <p>Ranked by engagement rate.</p>
              <div className="rp-table">
                <table className="dtable">
                  <thead>
                    <tr>
                      <th>Creator</th>
                      <th className="num">Deals</th>
                      <th className="num">Reach</th>
                      <th className="num">Eng. rate</th>
                      <th className="num">Cost</th>
                    </tr>
                  </thead>
                  <tbody>
                    {creators.slice(0, 8).map((c, i) => (
                      <tr key={c.label}>
                        <td>{i === 0 && c.er > 0 ? "★ " : ""}{c.label}</td>
                        <td className="num">{c.deals}</td>
                        <td className="num">{short(c.reach)}</td>
                        <td className="num">{c.er ? `${c.er.toFixed(2)}%` : "—"}</td>
                        <td className="num">{money(c.cost)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
            <div className="card rp-card">
              <h3>
                AI suggestions <span className="fin-pill">Coming soon</span>
              </h3>
              <p>Later, AI reads these numbers and tells you what to do next.</p>
              <div className="rp-ai">
                {creators[0]?.er > 0 && (
                  <div>
                    <b>{creators[0].label}</b> gets your highest engagement. Invite them to your next campaign.
                  </div>
                )}
                {busiest >= 0 && (
                  <div>
                    Most of your activity happens on <b>{WEEKDAYS[busiest]}</b>. Plan launches for that day.
                  </div>
                )}
                {bestTier && (
                  <div>
                    <b>{bestTier.label}</b> creators give you the cheapest engagement. Put more budget there.
                  </div>
                )}
                {!creators[0]?.er && busiest < 0 && !bestTier && <div>Suggestions appear once your collaborations have data.</div>}
              </div>
            </div>
          </div>
        </>
      )}
      <p className="rp-foot">Reach and engagement are estimates from each creator&apos;s connected accounts (followers × engagement rate), not post insights. Amounts are what you agreed to pay.</p>
    </div>
  );
}
