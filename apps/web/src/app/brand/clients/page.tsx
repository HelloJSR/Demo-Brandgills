import { redirect } from "next/navigation";
import { requireRole } from "@/lib/auth/require-role";
import { createAdminClient } from "@/lib/supabase/admin";
import { canManageClients, getActor } from "@/lib/workspace";
import { Icon } from "@/components/icons/Icon";
import { PageHeader } from "@/components/ui/PageHeader";
import { MetricCard } from "@/components/dashboard/MetricCard";
import { DataTable } from "@/components/ui/DataTable";
import { DetailList, DetailSection } from "@/components/ui/DrawerRow";
import { ActionForm } from "@/components/admin/ActionForm";
import { OpenWorkspaceButton } from "@/components/brand/OpenWorkspaceButton";
import { createClientBrand } from "@/lib/actions/workspace";
import { fmtCurrencyLocalized } from "@/lib/currency";
import { fmtDate } from "@/lib/format";
import { setupPending } from "@/lib/setup-pending";

interface ClientRow {
  id: string;
  name: string;
  category: string | null;
  createdAt: string;
  website: string | null;
  campaigns: number;
  liveCampaigns: number;
  collaborations: number;
  activeCollaborations: number;
  wallet: number;
  credits: number;
  teammates: number;
}

const CLOSED = new Set(["completion", "rating", "cancelled", "declined"]);

// Agency / agent accounts: run several client brands from one login. Each
// client brand is its own workspace (campaigns, wallet, chats, team).
export default async function AgencyClientsPage() {
  const me = await requireRole("brand");
  if ((await getActor()) || !canManageClients(me)) redirect("/brand/dashboard");
  const admin = createAdminClient();

  const { data: owned, error } = await admin.from("profiles").select("id, business_name, full_name, category, created_at, wallet_balance, credits").eq("managed_by", me.id).order("created_at", { ascending: false });
  const brands = (owned ?? []) as { id: string; business_name: string | null; full_name: string | null; category: string | null; created_at: string; wallet_balance: number | null; credits: number | null }[];
  const ids = brands.map((b) => b.id);
  const [{ data: camps }, { data: collabs }, { data: bps }, { data: team }] = ids.length
    ? await Promise.all([
        admin.from("campaigns").select("brand_id, status").in("brand_id", ids),
        admin.from("collaborations").select("brand_id, stage").in("brand_id", ids),
        admin.from("brand_profiles").select("profile_id, website").in("profile_id", ids),
        admin.from("workspace_members").select("workspace_id, role").in("workspace_id", ids).eq("status", "active"),
      ])
    : [{ data: [] }, { data: [] }, { data: [] }, { data: [] }];

  const rows: ClientRow[] = brands.map((b) => {
    const c = ((camps ?? []) as { brand_id: string; status: string }[]).filter((x) => x.brand_id === b.id);
    const co = ((collabs ?? []) as { brand_id: string; stage: string }[]).filter((x) => x.brand_id === b.id);
    return {
      id: b.id,
      name: b.business_name || b.full_name || "Client brand",
      category: b.category,
      createdAt: b.created_at,
      website: ((bps ?? []) as { profile_id: string; website: string | null }[]).find((x) => x.profile_id === b.id)?.website ?? null,
      campaigns: c.length,
      liveCampaigns: c.filter((x) => !["completed", "cancelled", "draft", "archived"].includes(x.status)).length,
      collaborations: co.length,
      activeCollaborations: co.filter((x) => !CLOSED.has(x.stage)).length,
      wallet: Number(b.wallet_balance ?? 0),
      credits: Number(b.credits ?? 0),
      teammates: ((team ?? []) as { workspace_id: string; role: string }[]).filter((t) => t.workspace_id === b.id && t.role !== "owner").length,
    };
  });
  const money = (n: number) => fmtCurrencyLocalized(n, me.country);

  return (
    <div>
      <PageHeader title="Client Brands" sub="Run every client from one login. Each client brand has its own campaigns, wallet, chats and team — open one to work inside it." />

      {error && /managed_by/.test(error.message) && <div className="auth-error mb-16">{setupPending("Client brands need migration 0051 — run it in Supabase first.")}</div>}

      <div className="grid grid-4 mb-16">
        <MetricCard label="Client brands" value={rows.length} icon="building" />
        <MetricCard label="Live campaigns" value={rows.reduce((a, r) => a + r.liveCampaigns, 0)} icon="campaigns" />
        <MetricCard label="Active collaborations" value={rows.reduce((a, r) => a + r.activeCollaborations, 0)} icon="collab" />
        <MetricCard label="Client wallets" value={money(rows.reduce((a, r) => a + r.wallet, 0))} icon="wallet" note="Combined balance" />
      </div>

      <div className="card mb-16">
        <div className="card-header">
          <h3>Your clients</h3>
        </div>
        <DataTable<ClientRow>
          rows={rows}
          emptyTitle="No client brands yet"
          emptyDesc="Add your first client below — you'll be its owner and can switch into it from the sidebar."
          columns={[
            {
              label: "Brand",
              render: (r) => (
                <div className="sm-member">
                  <span className="sm-av"><Icon name="creators" size={18} /></span>
                  <div className="sm-id">
                    <b className="sm-name">{r.name}</b>
                    <small>{r.category || "—"}</small>
                  </div>
                </div>
              ),
            },
            { label: "Campaigns", render: (r) => `${r.liveCampaigns} live · ${r.campaigns} total` },
            { label: "Collaborations", render: (r) => `${r.activeCollaborations} active · ${r.collaborations} total` },
            { label: "Wallet", render: (r) => money(r.wallet) },
            { label: "Team", render: (r) => (r.teammates ? `${r.teammates} teammate${r.teammates === 1 ? "" : "s"}` : "Only you") },
            { label: "", render: (r) => <OpenWorkspaceButton workspaceId={r.id} /> },
          ]}
          drawer={(r) => ({
            title: r.name,
            sub: <span>Client brand · since {fmtDate(r.createdAt)}</span>,
            body: (
              <>
                <DetailSection title="Brand">
                  <DetailList
                    items={[
                      { label: "Category", value: r.category || "—" },
                      { label: "Website", value: r.website },
                      { label: "Added", value: fmtDate(r.createdAt) },
                      { label: "Team inside it", value: r.teammates ? `${r.teammates} besides you` : "Only you" },
                    ]}
                  />
                </DetailSection>
                <DetailSection title="Activity">
                  <DetailList
                    items={[
                      { label: "Live campaigns", value: String(r.liveCampaigns) },
                      { label: "All campaigns", value: String(r.campaigns) },
                      { label: "Active collaborations", value: String(r.activeCollaborations) },
                      { label: "All collaborations", value: String(r.collaborations) },
                    ]}
                  />
                </DetailSection>
                <DetailSection title="Money">
                  <DetailList
                    items={[
                      { label: "Wallet balance", value: money(r.wallet) },
                      { label: "Credits", value: String(r.credits) },
                    ]}
                  />
                </DetailSection>
                <div className="drw-actions">
                  <OpenWorkspaceButton workspaceId={r.id} label="Open this brand" />
                </div>
              </>
            ),
          })}
        />
      </div>

      <div className="card">
        <div className="card-header">
          <h3>Add a client brand</h3>
        </div>
        <ActionForm action={createClientBrand} submitLabel="Create client brand">
          <div className="input-row">
            <div className="field">
              <label htmlFor="business_name">Brand name</label>
              <input id="business_name" name="business_name" required placeholder="e.g. Luxeva Cosmetics" />
            </div>
            <div className="field">
              <label htmlFor="category">Category</label>
              <input id="category" name="category" placeholder="e.g. Beauty & Personal Care" />
            </div>
            <div className="field">
              <label htmlFor="website">Website (optional)</label>
              <input id="website" name="website" type="url" placeholder="https://" />
            </div>
          </div>
          <p className="text-xs text-muted">
            The brand gets its own workspace with you as owner. Notifications for it come to your e-mail. You can invite the client&apos;s own people from its Team page.
          </p>
        </ActionForm>
      </div>
    </div>
  );
}
