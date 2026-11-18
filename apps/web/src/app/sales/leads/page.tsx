import Link from "next/link";
import { requireRole } from "@/lib/auth/require-role";
import { getSalesContext } from "@/lib/sales-portal";
import { getSalesLocation } from "@/lib/admin/location";
import { getLeads, LEAD_STATUS_META, LEAD_STATUSES, type SalesLead } from "@/lib/sales-leads";
import { PageHeader } from "@/components/ui/PageHeader";
import { DataTable } from "@/components/ui/DataTable";
import { DetailList, DetailSection } from "@/components/ui/DrawerRow";
import { MetricCard } from "@/components/dashboard/MetricCard";
import { FilterBar, Pagination, StatusBadge } from "@/components/admin/AdminUi";
import { ExportCsvButton } from "@/components/ui/ExportCsvButton";
import { Icon } from "@/components/icons/Icon";
import { PAGE_SIZE, pageFrom, dateRange } from "@/lib/admin/data";
import { fmtDate } from "@/lib/format";
import { countryName } from "@/lib/geo-regions";
import "../../sales-leads.css";
import { setupPending } from "@/lib/setup-pending";
import { LeadQuickStatus } from "@/components/sales/LeadQuickStatus";

type Search = { q?: string; status?: string; from?: string; to?: string; range?: string; page?: string };

// The people and businesses the member is still talking to: their details, what
// they need and where it stands. A lead that matches a client who bought turns
// Paid on its own (lib/sales-leads.ts).
export default async function SalesLeadsPage({ searchParams }: { searchParams: Promise<Search> }) {
  const params = await searchParams;
  const me = await requireRole("sales");
  const ctx = await getSalesContext(me);
  const { leads: allLeads, matches, missingTable } = await getLeads(me.id, new Map(ctx.customers.map((c) => [c.id, c.purchases])));
  // The country / state / city picked at the top of the page.
  const loc = await getSalesLocation();
  const same = (a: string | null, b: string) => (a ?? "").trim().toLowerCase() === b.trim().toLowerCase();
  const leads = loc?.country
    ? allLeads.filter((l) => (l.country ?? "").toUpperCase() === loc.country && (!loc.state || same(l.state, loc.state)) && (!loc.city || same(l.city, loc.city)))
    : allLeads;

  const q = (params.q ?? "").trim().toLowerCase();
  const status = (LEAD_STATUSES as readonly string[]).includes(params.status ?? "") ? params.status : "";
  const { fromIso, toIso } = dateRange(params.from, params.to);
  const list = leads.filter(
    (l) =>
      (!status || l.status === status) &&
      (!fromIso || l.created_at >= fromIso) &&
      (!toIso || l.created_at <= toIso) &&
      (!q || [l.business_name, l.contact_name, l.phone, l.email ?? "", l.requirements ?? ""].some((v) => v.toLowerCase().includes(q))),
  );
  const page = pageFrom(params.page);
  const rows = list.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const count = (s: string) => leads.filter((l) => l.status === s).length;
  const statusOptions = LEAD_STATUSES.map((s) => ({ value: s, label: LEAD_STATUS_META[s].label, tone: LEAD_STATUS_META[s].tone }));

  return (
    <div>
      <PageHeader
        title="My Leads"
        sub="Businesses you are talking to. Save their details, mark where each one stands and note what the client said. A lead who signs up through your link and buys turns Paid on its own."
        actions={
          <Link href="/sales/leads/new" className="btn btn-gold">
            <Icon name="plus" size={14} /> Add lead
          </Link>
        }
      />
      {missingTable && <div className="auth-error mb-16">{setupPending("My Leads needs migration 0073 — run it in Supabase first.")}</div>}

      <div className="grid grid-5 mb-16">
        <MetricCard label="Total leads" value={leads.length} icon="users" />
        <MetricCard label="Interested" value={count("interested")} icon="star" />
        <MetricCard label="On process" value={count("on_process")} icon="clock" />
        <MetricCard label="Paid" value={count("paid")} icon="checkCircle" />
        <MetricCard label="Not interested" value={count("not_interested")} icon="flag" />
      </div>

      <div className="table-wrap">
        <FilterBar
          basePath="/sales/leads"
          values={params}
          dates
          search={{ placeholder: "Business, contact, number or e-mail" }}
          selects={[{ name: "status", label: "Status", options: LEAD_STATUSES.map((s) => ({ value: s, label: LEAD_STATUS_META[s].label })) }]}
          right={
            <ExportCsvButton
              filename="my-leads.csv"
              title="My Leads"
              headers={["Business", "Contact person", "Number", "E-mail", "Country", "State / region", "City", "Address", "Social media", "Website", "Requirements", "Status", "Last comment", "Added"]}
              rows={list.map((l) => [l.business_name, l.contact_name, l.phone, l.email ?? "", l.country ? countryName(l.country) : "", l.state ?? "", l.city ?? "", l.address ?? "", l.social_url ?? "", l.website ?? "", l.requirements ?? "", LEAD_STATUS_META[l.status].label, l.status_note ?? "", fmtDate(l.created_at)])}
            />
          }
        />
        <DataTable<SalesLead>
          rows={rows}
          emptyTitle={leads.length ? "No leads match" : allLeads.length ? "No leads in this place" : "No leads yet"}
          emptyDesc={leads.length ? "Try clearing the filters." : allLeads.length ? "Pick another country, state or city at the top, or All locations." : "Add the first business you are talking to."}
          columns={[
            {
              label: "Business",
              render: (l) => (
                <div className="admin-user-cell">
                  <span className="cell-primary">{l.business_name}</span>
                  <span className="sl-sub">{[l.city, l.state, l.country ? countryName(l.country) : null].filter(Boolean).join(", ") || `Added ${fmtDate(l.created_at)}`}</span>
                </div>
              ),
            },
            {
              label: "Contact",
              render: (l) => (
                <div className="admin-user-cell">
                  <span className="cell-primary">{l.contact_name}</span>
                  <span className="sl-sub">{l.phone}</span>
                </div>
              ),
            },
            {
              label: "Status",
              render: (l) => (
                <div className="admin-user-cell">
                  {/* Change the status right here (no need to open the lead). */}
                  <LeadQuickStatus id={l.id} status={l.status} options={statusOptions} />
                  {matches.has(l.id) && <span className="sl-sub">Matched with a client</span>}
                </div>
              ),
            },
            { label: "Last comment", render: (l) => (l.status_note ? <span className="sl-note" title={l.status_note}>{l.status_note}</span> : "—") },
          ]}
          drawer={(l) => ({
            title: l.business_name,
            sub: <StatusBadge tone={LEAD_STATUS_META[l.status].tone}>{LEAD_STATUS_META[l.status].label}</StatusBadge>,
            body: (
              <>
                <DetailSection title="Contact">
                  <DetailList
                    items={[
                      { label: "Contact person", value: l.contact_name },
                      { label: "Number", value: l.phone },
                      { label: "E-mail", value: l.email || "—" },
                      { label: "Location", value: [l.city, l.state, l.country ? countryName(l.country) : null].filter(Boolean).join(", ") || "—" },
                      { label: "Address", value: l.address || "—" },
                    ]}
                  />
                </DetailSection>
                <DetailSection title="Online">
                  <DetailList
                    items={[
                      { label: "Website", value: l.website ? <a className="sl-link" href={l.website} target="_blank" rel="noopener noreferrer">{l.website}</a> : "—" },
                      { label: "Social media", value: l.social_url ? <a className="sl-link" href={l.social_url} target="_blank" rel="noopener noreferrer">{l.social_url}</a> : "—" },
                    ]}
                  />
                </DetailSection>
                <DetailSection title="Requirements">
                  <p className="text-sm">{l.requirements || "—"}</p>
                </DetailSection>
                <DetailSection title="Last comment">
                  <p className="text-sm">{l.status_note || "—"}</p>
                </DetailSection>
              </>
            ),
            footer: (
              <Link href={`/sales/leads/${l.id}`} className="btn btn-gold btn-sm">
                Open lead · update status
              </Link>
            ),
          })}
        />
        <Pagination basePath="/sales/leads" values={params} page={page} pageSize={PAGE_SIZE} total={list.length} />
      </div>
    </div>
  );
}
