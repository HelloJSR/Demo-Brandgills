import { requireRole } from "@/lib/auth/require-role";
import { getLocationScope } from "@/lib/admin/location";
import { OWNER_JOIN, geoCols, geoPeople, geoWhere } from "@/lib/admin/geo-scope";
import { createAdminClient } from "@/lib/supabase/admin";
import { getPlatformSettings } from "@/lib/platform-settings";
import { getPublicProfilesByIds } from "@/lib/collaboration-data";
import { PageHeader } from "@/components/ui/PageHeader";
import { DataTable } from "@/components/ui/DataTable";
import { DetailList, DetailSection } from "@/components/ui/DrawerRow";
import { MetricCard } from "@/components/dashboard/MetricCard";
import { ActionForm } from "@/components/admin/ActionForm";
import { StatusBadge } from "@/components/admin/AdminUi";
import { BankDetails } from "@/components/billing/BankDetails";
import { fmtAdmin, fmtDate } from "@/lib/format";
import { bankAccountOf } from "@/lib/bank-account";
import { approveBankTopup, rejectBankTopup } from "@/lib/actions/bank-topups";

interface Row {
  id: string;
  profile_id: string;
  amount_local: number;
  currency: string;
  amount_inr: number;
  reference: string;
  note: string | null;
  status: "pending" | "approved" | "rejected";
  admin_note: string | null;
  processed_at: string | null;
  created_at: string;
}

const TONE: Record<Row["status"], string> = { pending: "warning", approved: "success", rejected: "danger" };
const LABEL: Record<Row["status"], string> = { pending: "To check", approved: "Credited", rejected: "Rejected" };

// Admin → Finance → Bank transfers: brands that paid into BrandGills' bank
// account and told us. Check the statement, then approve (the wallet is
// credited once) or reject with a reason the brand sees.
export default async function AdminBankTransfersPage() {
  await requireRole("admin");
  const db = createAdminClient();
  const geo = await getLocationScope();
  const [settings, { data, error }] = await Promise.all([
    getPlatformSettings(),
    geoWhere(db.from("bank_topups").select(geoCols("*", OWNER_JOIN, geo)).order("created_at", { ascending: false }).limit(300), geo, "profiles.country", "profile_id"),
  ]);
  const rows = (data ?? []) as Row[];
  const people = await getPublicProfilesByIds([...new Set(rows.map((r) => r.profile_id))]);
  const nameOf = (id: string) => people.get(id)?.business_name || people.get(id)?.full_name || "Brand";
  const pending = rows.filter((r) => r.status === "pending");
  const sorted = [...pending, ...rows.filter((r) => r.status !== "pending")];
  const local = (r: Row) => `${r.currency} ${Number(r.amount_local).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  return (
    <div>
      <PageHeader title="Bank transfers" sub="Brands that topped up their wallet by bank transfer. Check each one against the bank statement before approving — the wallet is credited only then." />
      {error && <div className="auth-error mb-16">{/bank_topups/.test(error.message) ? "Bank transfer top-ups need migration 0074 — run it in Supabase first." : error.message}</div>}

      <div className="grid grid-3 mb-16">
        <MetricCard label="To check" value={pending.length} icon="clock" />
        <MetricCard label="Amount to check" value={fmtAdmin(pending.reduce((s, r) => s + Number(r.amount_inr), 0))} icon="wallet" />
        <MetricCard label="Credited (last 300)" value={fmtAdmin(rows.filter((r) => r.status === "approved").reduce((s, r) => s + Number(r.amount_inr), 0))} icon="checkCircle" />
      </div>

      <div className="card mb-16">
        <BankDetails account={bankAccountOf(settings)} title="Brands pay into" note="Change these in Settings → Billing & invoices." />
      </div>

      <div className="table-wrap">
        <DataTable<Row>
          rows={sorted}
          emptyTitle="No bank transfers yet"
          emptyDesc="Brands report transfers from Wallet → Top up by bank transfer."
          columns={[
            {
              label: "Brand",
              render: (r) => (
                <div className="admin-user-cell">
                  <span className="cell-primary">{nameOf(r.profile_id)}</span>
                  <span className="text-xs text-muted">{fmtDate(r.created_at)}</span>
                </div>
              ),
            },
            { label: "Sent", render: (r) => <b>{local(r)}</b>, nowrap: true },
            { label: "Credits", render: (r) => fmtAdmin(Number(r.amount_inr)), nowrap: true },
            { label: "Reference", render: (r) => <span className="cell-mono">{r.reference}</span> },
            { label: "Status", render: (r) => <StatusBadge tone={TONE[r.status]}>{LABEL[r.status]}</StatusBadge> },
          ]}
          drawer={(r) => ({
            title: nameOf(r.profile_id),
            sub: <StatusBadge tone={TONE[r.status]}>{LABEL[r.status]}</StatusBadge>,
            body: (
              <>
                <DetailSection title="Transfer">
                  <DetailList
                    items={[
                      { label: "Amount sent", value: local(r) },
                      { label: "Credited to the wallet", value: fmtAdmin(Number(r.amount_inr)) },
                      { label: "Bank reference", value: r.reference },
                      { label: "Brand's note", value: r.note || "—" },
                      { label: "Reported", value: fmtDate(r.created_at) },
                      ...(r.processed_at ? [{ label: r.status === "approved" ? "Approved" : "Rejected", value: fmtDate(r.processed_at) }] : []),
                      ...(r.admin_note ? [{ label: "Admin note", value: r.admin_note }] : []),
                    ]}
                  />
                </DetailSection>
                {r.status === "pending" && (
                  <>
                    <DetailSection title="Approve">
                      <ActionForm action={approveBankTopup.bind(null, r.id)} submitLabel={`Approve & credit ${fmtAdmin(Number(r.amount_inr))}`} confirmMessage={`Credit ${local(r)} to ${nameOf(r.profile_id)}'s wallet? Check it is on the bank statement first.`}>
                        <div className="field">
                          <label htmlFor={`note-${r.id}`}>Note (optional)</label>
                          <input id={`note-${r.id}`} name="note" maxLength={300} placeholder="e.g. Matched on statement 30 Oct" />
                        </div>
                      </ActionForm>
                    </DetailSection>
                    <DetailSection title="Reject">
                      <ActionForm action={rejectBankTopup.bind(null, r.id)} submitLabel="Reject" submitClassName="btn btn-secondary btn-sm" confirmMessage="Reject this transfer? The brand is told the reason.">
                        <div className="field">
                          <label htmlFor={`reason-${r.id}`}>Reason (the brand sees this)</label>
                          <input id={`reason-${r.id}`} name="reason" maxLength={300} required placeholder="e.g. No transfer with this reference has arrived" />
                        </div>
                      </ActionForm>
                    </DetailSection>
                  </>
                )}
              </>
            ),
          })}
        />
      </div>
    </div>
  );
}
