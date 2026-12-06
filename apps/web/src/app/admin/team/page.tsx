import { redirect } from "next/navigation";
import { requireRole } from "@/lib/auth/require-role";
import { createAdminClient } from "@/lib/supabase/admin";
import { Icon } from "@/components/icons/Icon";
import { PageHeader } from "@/components/ui/PageHeader";
import { ActionForm } from "@/components/admin/ActionForm";
import { FilterBar, StatusBadge } from "@/components/admin/AdminUi";
import { fmtDate } from "@/lib/format";
import { ADMIN_ROLES, ADMIN_ROLE_META, type AdminRole } from "@brandgills/shared";
import { inviteAdmin, removeAdminAccess, restoreAdminAccess, setAdminRole } from "./actions";

interface AdminRow {
  id: string;
  full_name: string | null;
  username: string | null;
  status: string;
  admin_role?: AdminRole | null;
  created_at: string;
}

// Who can run the Admin Console, and which sections each person opens.
export default async function AdminTeamPage({ searchParams }: { searchParams: Promise<{ q?: string; role?: string; status?: string }> }) {
  const params = await searchParams;
  const me = await requireRole("admin");
  if (me.admin_role && me.admin_role !== "super") redirect("/admin/dashboard?denied=1");
  // select("*") so the page works before migration 0048 adds admin_role.
  const { data } = await createAdminClient().from("profiles").select("*").eq("account_type", "admin").order("created_at");
  const admins = (data ?? []) as AdminRow[];
  // Filters for the Admins list (the role counts above keep everyone).
  const q = (params.q ?? "").trim().toLowerCase();
  const shown = admins.filter((a) => {
    if (q && !`${a.full_name ?? ""} ${a.username ?? ""}`.toLowerCase().includes(q)) return false;
    if (params.role && (a.admin_role ?? "super") !== params.role) return false;
    if (params.status === "active" && a.status !== "active") return false;
    if (params.status === "inactive" && a.status === "active") return false;
    return true;
  });
  const roleOptions = ADMIN_ROLES.map((r) => (
    <option key={r} value={r}>
      {ADMIN_ROLE_META[r].label}
    </option>
  ));

  return (
    <div>
      <PageHeader
        title="Admin Team"
        sub="Invite admins, choose what each one can open, or remove someone's access. Only super admins manage the team; other roles only see their own sections."
      />

      <div className="adm-summary-grid mb-16">
        {ADMIN_ROLES.map((r) => (
          <div className="adm-summary" key={r}>
            <div className="adm-summary-title">
              <h4>
                {ADMIN_ROLE_META[r].label} <small className="text-muted">({admins.filter((a) => a.status !== "deactivated" && (a.admin_role ?? "super") === r).length})</small>
              </h4>
              <p>{ADMIN_ROLE_META[r].desc}</p>
            </div>
          </div>
        ))}
      </div>

      <div className="card mb-16">
        <div className="card-header">
          <h3>Admins</h3>
        </div>
        <FilterBar
          basePath="/admin/team"
          values={{ q: params.q, role: params.role, status: params.status }}
          search={{ placeholder: "Search name or username" }}
          selects={[
            { name: "role", label: "Role", options: ADMIN_ROLES.map((r) => ({ value: r, label: ADMIN_ROLE_META[r].label })) },
            {
              name: "status",
              label: "Status",
              options: [
                { value: "active", label: "Active" },
                { value: "inactive", label: "Not active" },
              ],
            },
          ]}
          right={<span className="text-xs text-muted">{shown.length === admins.length ? `${admins.length} admin${admins.length === 1 ? "" : "s"}` : `${shown.length} of ${admins.length} admin${admins.length === 1 ? "" : "s"}`}</span>}
        />
        <div className="adm-team-list">
          {shown.length === 0 && <p className="text-sm text-muted" style={{ padding: 16 }}>No admin matches these filters.</p>}
          {shown.map((a) => {
            const role = a.admin_role ?? "super";
            return (
              <div className="adm-team-row" key={a.id}>
                <span className="avatar sz-36"><Icon name="creators" size={16} /></span>
                <div className="adm-team-meta">
                  <b>
                    {a.full_name || a.username || "Admin"} {a.id === me.id && <small className="text-muted">(you)</small>}
                  </b>
                  <small>Since {fmtDate(a.created_at)}</small>
                </div>
                <StatusBadge tone={a.status === "active" ? "success" : "neutral"}>{a.status === "deactivated" ? "access removed" : a.status}</StatusBadge>
                {a.id === me.id ? (
                  <StatusBadge tone="gold">{ADMIN_ROLE_META[role].label}</StatusBadge>
                ) : a.status === "deactivated" ? (
                  <>
                    <StatusBadge tone="neutral">{ADMIN_ROLE_META[role].label}</StatusBadge>
                    <ActionForm
                      action={restoreAdminAccess.bind(null, a.id)}
                      submitLabel="Restore access"
                      pendingLabel="Restoring…"
                      submitClassName="btn btn-secondary btn-sm"
                      confirmMessage={`Give ${a.full_name || "this admin"} access to the Admin Console again, as ${ADMIN_ROLE_META[role].label}?`}
                      inline
                    />
                  </>
                ) : (
                  <>
                    <ActionForm action={setAdminRole.bind(null, a.id)} submitLabel="Save" submitClassName="btn btn-secondary btn-sm" inline>
                      <select name="admin_role" defaultValue={role} aria-label="Role">
                        {roleOptions}
                      </select>
                    </ActionForm>
                    <ActionForm
                      action={removeAdminAccess.bind(null, a.id)}
                      submitLabel="Remove access"
                      pendingLabel="Removing…"
                      submitClassName="btn btn-outline-danger btn-sm"
                      confirmMessage={`Remove ${a.full_name || "this admin"} from the admin team? They won't be able to open the Admin Console any more. Their past actions stay in the Audit Log, and you can restore their access later.`}
                      inline
                    />
                  </>
                )}
              </div>
            );
          })}
        </div>
      </div>

      <div className="card">
        <div className="card-header">
          <h3>Invite an admin</h3>
        </div>
        <p className="text-sm text-muted mb-16">They get an e-mail to set their own password, then sign in to the Admin Console with the role you choose.</p>
        <ActionForm action={inviteAdmin} submitLabel="Send invite">
          <div className="input-row">
            <div className="field">
              <label htmlFor="full_name">Full name</label>
              <input id="full_name" name="full_name" required />
            </div>
            <div className="field">
              <label htmlFor="email">E-mail</label>
              <input id="email" name="email" type="email" required />
            </div>
            <div className="field">
              <label htmlFor="admin_role">Role</label>
              <select id="admin_role" name="admin_role" defaultValue="operations">
                {roleOptions}
              </select>
            </div>
          </div>
        </ActionForm>
      </div>
    </div>
  );
}
