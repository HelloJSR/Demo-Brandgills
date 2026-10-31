import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui/PageHeader";
import { DataTable } from "@/components/ui/DataTable";
import { ExportCsvButton } from "@/components/ui/ExportCsvButton";
import { ActionForm } from "@/components/admin/ActionForm";
import { FilterBar, Pagination, SectionCard, StatusBadge } from "@/components/admin/AdminUi";
import { PAGE_SIZE, displayName, getAuthInfoMap, getProfilesMap, humanize, pageFrom } from "@/lib/admin/data";
import { Icon } from "@/components/icons/Icon";
import { CopyLinkButton } from "@/components/ui/CopyLinkButton";
import { SalesStatusToggle } from "@/components/admin/SalesStatusToggle";
import { DrawerRow, DetailList, DetailSection } from "@/components/ui/DrawerRow";
import { getPlatformSettings } from "@/lib/platform-settings";
import { fmtDate, fmtAdmin, toAdmin, ADMIN_CURRENCY_CODE } from "@/lib/format";
import { REFERRAL_STATUSES, type ReferralSale } from "@brandgills/shared";
import { resendSalesInvite, setReferralStatus } from "./actions";

type Search = { tab?: string; status?: string; sales?: string; page?: string; add?: string; added?: string };

// Team Members is the default view; the tree and the sales ledger are the
// other tabs. Every form (add member, edit member, record a sale, commission
// rules) opens on its own page.
const SALES_TABS = [
  { id: "team", label: "Team Members" },
  { id: "tree", label: "Team Tree" },
  { id: "sales", label: "Referral Sales" },
] as const;
type SalesTab = (typeof SALES_TABS)[number]["id"];

const REFERRAL_TONE: Record<string, string> = { pending: "warning", approved: "info", paid: "success", rejected: "danger", cancelled: "neutral" };

interface MemberRow {
  id: string;
  full_name: string | null;
  business_name: string | null;
  username: string | null;
  status: string;
  referral_code: string | null;
  sales_commission_pct: number | null;
  /** Sponsor (upline) for a sales member. */
  referred_by: string | null;
  mobile: string | null;
  created_at: string;
  payout_method: string | null;
  payout_upi_id: string | null;
  payout_bank_account: string | null;
  payout_bank_ifsc: string | null;
  payout_bank_holder_name: string | null;
  avatar_url?: string | null;
  payout_iban?: string | null;
  payout_swift?: string | null;
  payout_bank_name?: string | null;
}

export default async function AdminSalesPage({ searchParams }: { searchParams: Promise<Search> }) {
  const params = await searchParams;
  const tab: SalesTab = SALES_TABS.some((t) => t.id === params.tab) ? (params.tab as SalesTab) : "team";
  const page = pageFrom(params.page);
  const supabase = await createClient();
  const monthStart = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), 1)).toISOString().slice(0, 10);

  let salesQuery = supabase
    .from("referral_sales")
    .select("*", { count: "exact" })
    .order("created_at", { ascending: false })
    .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);
  if (params.status && (REFERRAL_STATUSES as readonly string[]).includes(params.status)) salesQuery = salesQuery.eq("status", params.status);
  if (params.sales && /^[0-9a-f-]{36}$/i.test(params.sales)) salesQuery = salesQuery.eq("sales_id", params.sales);

  const [settings, { data: members }, { data: allSales }, { data: referred }, { data: targets }, { data: sales, count }] = await Promise.all([
    getPlatformSettings(),
    supabase.from("profiles").select("*").eq("account_type", "sales").order("created_at"),
    supabase.from("referral_sales").select("sales_id, status, sale_amount, commission_amount, level, created_at").limit(10000),
    // Customers (creators/brands) who signed up through a member's link.
    supabase.from("profiles").select("referred_by").not("referred_by", "is", null).neq("account_type", "sales").limit(10000),
    supabase.from("sales_targets").select("sales_id, target_amount").eq("period_start", monthStart),
    salesQuery,
  ]);

  const memberRows = (members ?? []) as MemberRow[];
  const authInfo = await getAuthInfoMap(memberRows.map((m) => m.id));
  const saleStats = (allSales ?? []) as { sales_id: string; status: string; sale_amount: number; commission_amount: number; level: number; created_at: string }[];
  const memberById = new Map(memberRows.map((m) => [m.id, m]));
  const childrenOf = memberRows.reduce<Map<string | null, MemberRow[]>>((acc, m) => {
    const parent = m.referred_by && memberById.has(m.referred_by) ? m.referred_by : null;
    acc.set(parent, [...(acc.get(parent) ?? []), m]);
    return acc;
  }, new Map());
  const teamSize = (id: string): number => (childrenOf.get(id) ?? []).reduce((s, c) => s + 1 + teamSize(c.id), 0);
  const referredCount = ((referred ?? []) as { referred_by: string }[]).reduce<Record<string, number>>((acc, r) => {
    acc[r.referred_by] = (acc[r.referred_by] ?? 0) + 1;
    return acc;
  }, {});
  const targetBy = new Map(((targets ?? []) as { sales_id: string; target_amount: number }[]).map((t) => [t.sales_id, Number(t.target_amount)]));
  const saleRows = (sales ?? []) as ReferralSale[];
  const people = await getProfilesMap(saleRows.flatMap((s) => [s.sales_id, s.customer_id, s.earned_from_id]));

  const confirmed = saleStats.filter((s) => s.level === 0 && ["pending", "approved", "paid"].includes(s.status));
  const pendingCount = saleStats.filter((s) => s.status === "pending").length;
  const sumBy = (list: typeof saleStats, key: "sale_amount" | "commission_amount") => list.reduce((s, r) => s + Number(r[key]), 0);
  const perMember = (id: string) => {
    const mine = saleStats.filter((s) => s.sales_id === id);
    const ownSales = mine.filter((s) => s.level === 0 && ["pending", "approved", "paid"].includes(s.status));
    const monthSales = ownSales.filter((s) => s.created_at >= monthStart);
    return {
      sales: ownSales.length,
      pending: sumBy(mine.filter((s) => s.status === "pending" || s.status === "approved"), "commission_amount"),
      paid: sumBy(mine.filter((s) => s.status === "paid"), "commission_amount"),
      teamEarned: sumBy(mine.filter((s) => s.level > 0 && ["pending", "approved", "paid"].includes(s.status)), "commission_amount"),
      monthRevenue: sumBy(monthSales, "sale_amount"),
    };
  };

  return (
    <div>
      <PageHeader
        title="Sales Team & Referrals"
        actions={
          <>
            <Link href="/admin/sales/settings" className="btn btn-secondary">
              <Icon name="settings" size={15} /> Commission rules
            </Link>
            <Link href="/admin/sales/record" className="btn btn-secondary">
              <Icon name="plus" size={15} /> Record a sale
            </Link>
            <Link href="/admin/sales/new" className="btn btn-gold">
              <Icon name="plus" size={15} /> Add team member
            </Link>
          </>
        }
      />
      {params.added === "2" && (
        <div className="alert-banner mb-16 admin-success-banner">
          <Icon name="checkCircle" size={15} />
          <span>Team member added with the temporary password you set — they can sign in right away and change it from Profile &amp; Payouts.</span>
        </div>
      )}
      {params.added === "3" && (
        <div className="alert-banner mb-16">
          <Icon name="info" size={15} />
          <span>Team member added, but the invite e-mail couldn&apos;t be sent. Check the e-mail connection under Integrations, then use Resend invite on their row.</span>
        </div>
      )}
      {params.added === "1" && (
        <div className="alert-banner mb-16 admin-success-banner">
          <Icon name="checkCircle" size={15} />
          <span>Team member added. They&apos;ve been e-mailed an invite to set their password — their referral code is ready below.</span>
        </div>
      )}
      <div className="adm-kpis sm-kpis">
        {[
          { label: "Sales team", value: String(memberRows.length), note: `${Object.values(referredCount).reduce((a, b) => a + b, 0)} referred sign-ups`, icon: "users" as const },
          { label: "Referral revenue", value: fmtAdmin(sumBy(confirmed, "sale_amount")), note: `${confirmed.length} confirmed sale${confirmed.length === 1 ? "" : "s"}`, icon: "trendUp" as const },
          {
            label: "Commission due",
            value: fmtAdmin(sumBy(saleStats.filter((s) => s.status === "pending" || s.status === "approved"), "commission_amount")),
            note: `${pendingCount} awaiting approval`,
            icon: "clock" as const,
          },
          {
            label: "Commission paid",
            value: fmtAdmin(sumBy(saleStats.filter((s) => s.status === "paid"), "commission_amount")),
            note: `${saleStats.filter((s) => s.status === "paid").length} payouts recorded`,
            icon: "checkCircle" as const,
          },
        ].map((k) => (
          <div className="adm-kpi" key={k.label}>
            <div className="adm-kpi-top">
              <span className="adm-kpi-icon">
                <Icon name={k.icon} size={16} />
              </span>
              <span className="adm-kpi-label">{k.label}</span>
            </div>
            <div className="adm-kpi-value">{k.value}</div>
            <div className="adm-kpi-foot">
              <span>{k.note}</span>
            </div>
          </div>
        ))}
      </div>

      <div className="tabs">
        {SALES_TABS.map((t) => (
          <Link key={t.id} href={t.id === "team" ? "/admin/sales" : `/admin/sales?tab=${t.id}`} className={`tab-item${tab === t.id ? " active" : ""}`}>
            {t.label}
            {t.id === "sales" && pendingCount > 0 && <span className="nav-badge admin-tab-badge">{pendingCount}</span>}
          </Link>
        ))}
      </div>

      {tab === "team" &&
        (memberRows.length === 0 ? (
          <div className="sm-empty">
            <span className="sm-empty-ic">
              <Icon name="sales" size={22} />
            </span>
            <b>No sales team members yet</b>
            <p>Sales accounts are created only by an admin. Each member gets a referral code and link as soon as they&apos;re added.</p>
            <Link href="/admin/sales/new" className="btn btn-gold btn-sm">
              <Icon name="plus" size={13} /> Add team member
            </Link>
          </div>
        ) : (
          <div className="table-wrap sm-table-wrap">
            <table className="dtable sm-table">
              <thead>
                <tr>
                  <th>Member</th>
                  <th>Status</th>
                  <th>Referral code</th>
                  <th>Sponsor · Team</th>
                  <th>Sign-ups</th>
                  <th>Own sales</th>
                  <th>From team</th>
                  <th>Due</th>
                  <th>Paid</th>
                  <th>This month</th>
                  <th>Commission</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {memberRows.map((m) => {
                  const st = perMember(m.id);
                  const target = targetBy.get(m.id);
                  const auth = authInfo.get(m.id);
                  const invitePending = !!auth && !auth.confirmed;
                  const sponsor = m.referred_by ? memberById.get(m.referred_by) : undefined;
                  const pctOfTarget = target ? Math.round((st.monthRevenue / target) * 100) : null;
                  return (
                    <DrawerRow
                      key={m.id}
                      className={m.status === "active" ? undefined : "sm-row-off"}
                      title={displayName(m)}
                      sub={
                        <>
                          <StatusBadge tone={m.status === "active" ? "success" : "neutral"}>{m.status === "active" ? "Active" : "Inactive"}</StatusBadge>
                          {invitePending && <StatusBadge tone="warning">Invite pending</StatusBadge>}
                          <span>{auth?.email ?? ""}</span>
                        </>
                      }
                      details={
                        <>
                          <DetailSection title="Profile">
                            <DetailList
                              items={[
                                { label: "E-mail", value: auth?.email ?? "—" },
                                { label: "Mobile", value: m.mobile || "—" },
                                { label: "Member since", value: fmtDate(m.created_at) },
                                { label: "Sign-in", value: invitePending ? "Invite not accepted yet" : "Can sign in" },
                              ]}
                            />
                          </DetailSection>
                          <DetailSection title="Referral">
                            <DetailList
                              items={[
                                { label: "Code", value: m.referral_code ?? "Not generated" },
                                { label: "Link", value: m.referral_code ? <span className="admin-code">{`/register?ref=${m.referral_code}`}</span> : null },
                                { label: "Customer sign-ups", value: String(referredCount[m.id] ?? 0) },
                                { label: "Commission rate", value: m.sales_commission_pct != null ? `${m.sales_commission_pct}%` : `${settings.sales.default_commission_pct}% (default)` },
                              ]}
                            />
                          </DetailSection>
                          <DetailSection title="Team">
                            <DetailList
                              items={[
                                { label: "Sponsor", value: sponsor ? displayName(sponsor) : "Top of the tree" },
                                { label: "Direct members", value: (childrenOf.get(m.id) ?? []).map((k) => displayName(k)).join(", ") || "None" },
                                { label: "Total team", value: String(teamSize(m.id)) },
                              ]}
                            />
                          </DetailSection>
                          <DetailSection title="Performance">
                            <DetailList
                              items={[
                                { label: "Own sales", value: String(st.sales) },
                                { label: "Earned from team", value: fmtAdmin(st.teamEarned) },
                                { label: "Commission due", value: fmtAdmin(st.pending) },
                                { label: "Commission paid", value: fmtAdmin(st.paid) },
                                { label: "This month", value: fmtAdmin(st.monthRevenue) },
                                { label: "Monthly target", value: target ? `${fmtAdmin(target)} (${pctOfTarget}% reached)` : "Not set" },
                              ]}
                            />
                          </DetailSection>
                          <DetailSection title="Payout details">
                            <DetailList
                              items={[
                                {
                                  label: "Method",
                                  value:
                                    m.payout_method === "bank"
                                        ? "Bank (India)"
                                        : m.payout_method === "iban"
                                          ? "International (IBAN)"
                                          : "Not added yet",
                                },
                                { label: "Account holder", value: m.payout_method === "bank" || m.payout_method === "iban" ? m.payout_bank_holder_name : null },
                                { label: "Account no.", value: m.payout_method === "bank" ? m.payout_bank_account : null },
                                { label: "IFSC", value: m.payout_method === "bank" ? m.payout_bank_ifsc : null },
                                { label: "Bank", value: m.payout_method === "iban" ? m.payout_bank_name : null },
                                { label: "IBAN", value: m.payout_method === "iban" ? m.payout_iban : null },
                                { label: "SWIFT", value: m.payout_method === "iban" ? m.payout_swift : null },
                              ]}
                            />
                          </DetailSection>
                          <div className="drw-actions">
                            <Link href={`/admin/sales/members/${m.id}`} className="btn btn-gold btn-sm">
                              <Icon name="edit" size={13} /> Edit member
                            </Link>
                            <Link href={`/admin/sales?tab=sales&sales=${m.id}`} className="btn btn-secondary btn-sm">
                              View their sales
                            </Link>
                            <Link href={`/admin/users/${m.id}`} className="btn btn-secondary btn-sm">
                              Full account
                            </Link>
                          </div>
                        </>
                      }
                    >
                      <td>
                        <div className="sm-member">
                          <span className="sm-av"><Icon name="creators" size={18} /></span>
                          <div className="sm-id">
                            <Link className="sm-name" href={`/admin/users/${m.id}`}>
                              {displayName(m)}
                            </Link>
                            <small>{auth?.email ?? "—"}</small>
                          </div>
                        </div>
                      </td>
                      <td>
                        <div className="sm-status-cell">
                          <SalesStatusToggle userId={m.id} active={m.status === "active"} name={displayName(m)} />
                          {invitePending && <StatusBadge tone="warning">Invite pending</StatusBadge>}
                        </div>
                      </td>
                      <td>
                        {m.referral_code ? (
                          <div className="sm-code-cell">
                            <b>{m.referral_code}</b>
                            <CopyLinkButton path={`/register?ref=${m.referral_code}`} label="Link" className="btn btn-ghost btn-sm" />
                          </div>
                        ) : (
                          <span className="text-muted">—</span>
                        )}
                      </td>
                      <td>
                        <div className="sm-id">
                          <span>{sponsor ? displayName(sponsor) : "Top of tree"}</span>
                          <small>
                            {(childrenOf.get(m.id) ?? []).length} direct · {teamSize(m.id)} total
                          </small>
                        </div>
                      </td>
                      <td>{referredCount[m.id] ?? 0}</td>
                      <td>{st.sales}</td>
                      <td>{fmtAdmin(st.teamEarned)}</td>
                      <td className={st.pending > 0 ? "sm-warn" : undefined}>{fmtAdmin(st.pending)}</td>
                      <td>{fmtAdmin(st.paid)}</td>
                      <td>
                        <div className="sm-id">
                          <span>{fmtAdmin(st.monthRevenue)}</span>
                          {target ? (
                            <span className="sm-mini">
                              <i>
                                <em style={{ width: `${Math.min(100, pctOfTarget ?? 0)}%` }} />
                              </i>
                              {pctOfTarget}% of {fmtAdmin(target)}
                            </span>
                          ) : (
                            <small>No target</small>
                          )}
                        </div>
                      </td>
                      <td>
                        <b className="sm-pct-val">{m.sales_commission_pct != null ? `${m.sales_commission_pct}%` : `${settings.sales.default_commission_pct}%`}</b>
                        {m.sales_commission_pct == null && <small className="text-muted"> default</small>}
                      </td>
                      <td>
                        <div className="sm-actions">
                          {invitePending && <ActionForm action={resendSalesInvite.bind(null, m.id)} submitLabel="Resend" submitClassName="btn btn-ghost btn-sm" inline />}
                          <Link href={`/admin/sales/members/${m.id}`} className="btn btn-secondary btn-sm" title="Edit member">
                            <Icon name="edit" size={13} /> {m.referral_code ? "Edit" : "Set up"}
                          </Link>
                        </div>
                      </td>
                    </DrawerRow>
                  );
                })}
              </tbody>
            </table>
          </div>
        ))}

      {tab === "tree" && (
        <SectionCard title="Team Tree">
          <p className="text-xs text-muted mb-12">
            Each member sits under the sponsor whose referral code they joined with. When someone sells, their sponsors up to{" "}
            <b>{settings.sales.override_pcts.length}</b> level{settings.sales.override_pcts.length === 1 ? "" : "s"} above earn team commission (
            <Link className="link" href="/admin/sales/settings">
              change
            </Link>
            ).
          </p>
          {memberRows.length === 0 ? (
            <div className="text-sm text-muted">No team members yet.</div>
          ) : (
            <>
              <div className="org-scroll">
                <div className="org-forest">
                  {(childrenOf.get(null) ?? []).map((root, i) => (
                    <div className="org-root" key={root.id}>
                      {i > 0 && (
                        <span className="org-join" aria-hidden>
                          <Icon name="plus" size={18} />
                        </span>
                      )}
                      <div className="org-tree">
                        <TeamTree nodes={[root]} childrenOf={childrenOf} perMember={perMember} targetBy={targetBy} />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
              <p className="text-xs text-muted mt-12">The ring shows progress to this month&apos;s sales target; a full ring means no target is set. Scroll sideways for wide teams.</p>
            </>
          )}
        </SectionCard>
      )}

      {tab === "sales" && (
        <div className="table-wrap">
          <FilterBar
            basePath="/admin/sales"
            values={params}
            hidden={{ tab: "sales" }}
            selects={[
              { name: "status", label: "Commission", options: REFERRAL_STATUSES.map((s) => ({ value: s, label: humanize(s) })) },
              { name: "sales", label: "Member", options: memberRows.map((m) => ({ value: m.id, label: displayName(m) })) },
            ]}
            right={
              <ExportCsvButton
                filename="brandgills-referral-sales.csv"
                headers={["Date", "Sales member", "Customer", "Source", "Item", `Sale (${ADMIN_CURRENCY_CODE})`, "Commission %", `Commission (${ADMIN_CURRENCY_CODE})`, "Status"]}
                rows={saleRows.map((s) => [
                  fmtDate(s.created_at),
                  displayName(people.get(s.sales_id)),
                  s.customer_id ? displayName(people.get(s.customer_id)) : s.customer_name ?? "",
                  s.source,
                  s.item_label,
                  toAdmin(s.sale_amount),
                  Number(s.commission_pct),
                  toAdmin(s.commission_amount),
                  s.status,
                ])}
              />
            }
          />
          <DataTable<ReferralSale>
            rows={saleRows}
            emptyTitle="No referral sales yet"
            emptyDesc="Membership purchases by referred users are added automatically; use “Record a sale” for the rest."
            columns={[
              {
                label: "Sale",
                render: (s) => (
                  <div className="admin-user-cell">
                    <span className="cell-primary">{s.item_label}</span>
                    <span className="text-xs text-muted">
                      {displayName(people.get(s.sales_id))} → {s.customer_id ? displayName(people.get(s.customer_id)) : s.customer_name || "—"} · {humanize(s.source)} ·{" "}
                      {fmtDate(s.created_at)}
                    </span>
                  </div>
                ),
              },
              {
                label: "Type",
                render: (s) =>
                  s.level > 0 ? (
                    <span title={s.earned_from_id ? `Sold by ${displayName(people.get(s.earned_from_id))}` : undefined}>
                      <StatusBadge tone="gold">Team L{s.level}</StatusBadge>
                    </span>
                  ) : (
                    <StatusBadge tone="info">Direct</StatusBadge>
                  ),
              },
              { label: "Amount", render: (s) => fmtAdmin(Number(s.sale_amount)), align: "right" as const, nowrap: true },
              { label: "Commission", render: (s) => `${fmtAdmin(Number(s.commission_amount))} (${s.commission_pct}%)`, align: "right" as const, nowrap: true },
              { label: "Status", render: (s) => <StatusBadge tone={REFERRAL_TONE[s.status]}>{humanize(s.status)}</StatusBadge> },
              {
                label: "",
                render: (s) => (
                  <div className="admin-inline-actions">
                    {s.status === "pending" && <ActionForm action={setReferralStatus.bind(null, s.id, "approved")} submitLabel="Approve" inline />}
                    {s.status === "approved" && (
                      <ActionForm action={setReferralStatus.bind(null, s.id, "paid")} submitLabel="Mark paid" inline confirmMessage="Mark this commission as paid?">
                        <input name="note" placeholder="Payment ref" className="admin-input-sm" />
                      </ActionForm>
                    )}
                    {(s.status === "pending" || s.status === "approved") && (
                      <ActionForm action={setReferralStatus.bind(null, s.id, "rejected")} submitLabel="Reject" submitClassName="btn btn-ghost btn-sm" inline confirmMessage="Reject this commission?" />
                    )}
                  </div>
                ),
              },
            ]}
            drawer={(s) => ({
              title: s.item_label,
              sub: (
                <>
                  <StatusBadge tone={REFERRAL_TONE[s.status]}>{humanize(s.status)}</StatusBadge>
                  {s.level > 0 ? <StatusBadge tone="gold">Team L{s.level}</StatusBadge> : <StatusBadge tone="info">Direct</StatusBadge>}
                </>
              ),
              body: (
                <>
                  <DetailSection title="Sale">
                    <DetailList
                      items={[
                        { label: "Sales member", value: displayName(people.get(s.sales_id)) },
                        { label: "Sold by (for Team Sales)", value: s.earned_from_id ? displayName(people.get(s.earned_from_id)) : null },
                        { label: "Customer", value: s.customer_id ? displayName(people.get(s.customer_id)) : s.customer_name || "—" },
                        { label: "Website", value: s.source === "onsite" ? "On-site Service Website" : "BrandGills AI Platform" },
                        { label: "Product type", value: humanize(s.item_type) },
                        { label: "Sale amount", value: fmtAdmin(Number(s.sale_amount)) },
                        { label: "Recorded", value: fmtDate(s.created_at) },
                        { label: "Note", value: s.note || null },
                      ]}
                    />
                  </DetailSection>
                  <DetailSection title="Commission">
                    <DetailList
                      items={[
                        { label: "Rate", value: `${s.commission_pct}%` },
                        { label: "Amount", value: fmtAdmin(Number(s.commission_amount)) },
                        { label: "Status", value: humanize(s.status) },
                        { label: "Approved", value: s.approved_at ? fmtDate(s.approved_at) : null },
                        { label: "Paid", value: s.paid_at ? fmtDate(s.paid_at) : null },
                      ]}
                    />
                  </DetailSection>
                  <div className="drw-actions">
                    {s.status === "pending" && <ActionForm action={setReferralStatus.bind(null, s.id, "approved")} submitLabel="Approve" inline />}
                    {s.status === "approved" && (
                      <ActionForm action={setReferralStatus.bind(null, s.id, "paid")} submitLabel="Mark paid" inline confirmMessage="Mark this commission as paid?">
                        <input name="note" placeholder="Payment ref" className="admin-input-sm" />
                      </ActionForm>
                    )}
                    {(s.status === "pending" || s.status === "approved") && (
                      <ActionForm action={setReferralStatus.bind(null, s.id, "rejected")} submitLabel="Reject" submitClassName="btn btn-ghost btn-sm" inline confirmMessage="Reject this commission?" />
                    )}
                  </div>
                </>
              ),
            })}
          />
          <Pagination basePath="/admin/sales" values={params} page={page} pageSize={PAGE_SIZE} total={count ?? 0} />
        </div>
      )}

    </div>
  );
}

type MemberStats = { sales: number; teamEarned: number; monthRevenue: number };

// Sponsor → team org chart for the Team Tree tab. The ring around each avatar
// shows progress to this month's sales target (a full ring when no target is set).
function TeamTree({
  nodes,
  childrenOf,
  perMember,
  targetBy,
  depth = 0,
}: {
  nodes: MemberRow[];
  childrenOf: Map<string | null, MemberRow[]>;
  perMember: (id: string) => MemberStats;
  targetBy: Map<string, number>;
  depth?: number;
}) {
  if (nodes.length === 0) return null;
  return (
    <ul>
      {nodes.map((m) => {
        const kids = childrenOf.get(m.id) ?? [];
        const s = perMember(m.id);
        const target = targetBy.get(m.id) ?? 0;
        const pct = target > 0 ? Math.min(100, Math.round((s.monthRevenue / target) * 100)) : 100;
        const name = displayName(m);
        return (
          <li key={m.id}>
            <div className={`org-node tone-${depth % 6}`}>
              <Link
                href={`/admin/users/${m.id}`}
                className="org-ring"
                style={{ "--p": `${pct}%` } as React.CSSProperties}
                title={target > 0 ? `${pct}% of this month's target` : "No monthly target set"}
                aria-label={`${name}, open profile`}
              >
                <span className="org-face">
                  {m.avatar_url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={m.avatar_url} alt="" />
                  ) : (
                    name.replace(/^@/, "").slice(0, 2).toUpperCase()
                  )}
                </span>
              </Link>
              <span className="org-role">Level {depth + 1}</span>
              <Link href={`/admin/users/${m.id}`} className="org-name">
                {name}
              </Link>
              <span className="org-code">{m.referral_code ?? "no code"}</span>
              <span className="org-stats">
                {s.sales} sale{s.sales === 1 ? "" : "s"}
                {kids.length ? ` · ${kids.length} direct` : ""}
              </span>
              {s.teamEarned > 0 && <span className="org-team">{fmtAdmin(s.teamEarned)} from team</span>}
            </div>
            <TeamTree nodes={kids} childrenOf={childrenOf} perMember={perMember} targetBy={targetBy} depth={depth + 1} />
          </li>
        );
      })}
    </ul>
  );
}
