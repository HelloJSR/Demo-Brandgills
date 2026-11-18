import { requireRole } from "@/lib/auth/require-role";
import { createAdminClient } from "@/lib/supabase/admin";
import { getActor } from "@/lib/workspace";
import { Icon } from "@/components/icons/Icon";
import { getAuthInfoMap } from "@/lib/admin/data";
import { PageHeader } from "@/components/ui/PageHeader";
import { DataTable } from "@/components/ui/DataTable";
import { DetailList, DetailSection } from "@/components/ui/DrawerRow";
import { StatusBadge } from "@/components/admin/AdminUi";
import { ActionForm } from "@/components/admin/ActionForm";
import { PasswordInput } from "@/components/ui/PasswordInput";
import { inviteWorkspaceMember, removeWorkspaceMember, setWorkspaceMemberRole } from "@/lib/actions/workspace";
import { fmtDate } from "@/lib/format";
import { WORKSPACE_ROLE_META, type WorkspaceRole } from "@brandgills/shared";
import { orgLabel } from "@/lib/portal";
import { setupPending } from "@/lib/setup-pending";

interface MemberRow {
  id: string;
  name: string;
  email: string | null;
  role: WorkspaceRole;
  since: string;
  invitedBy: string | null;
  signedIn: boolean;
  isAccount: boolean;
}

// Brand team (migration 0051): teammates sign in with their own login and
// work in this brand's workspace with the role given here.
export default async function BrandTeamPage() {
  const workspace = await requireRole("brand");
  const actor = await getActor();
  const myRole: WorkspaceRole = actor?.role ?? "owner";
  const myId = actor?.id ?? workspace.id;
  const admin = createAdminClient();

  const { data: rows, error } = await admin
    .from("workspace_members")
    .select("member_id, role, created_at, invited_by")
    .eq("workspace_id", workspace.id)
    .eq("status", "active")
    .order("created_at");
  const members = (rows ?? []) as { member_id: string; role: WorkspaceRole; created_at: string; invited_by: string | null }[];
  const ids = [workspace.id, ...members.map((m) => m.member_id), ...members.map((m) => m.invited_by).filter((x): x is string => !!x)];
  const [{ data: people }, auth] = await Promise.all([admin.from("profiles").select("id, full_name, business_name, username").in("id", ids), getAuthInfoMap(ids)]);
  const nameOf = (id: string | null) => {
    if (!id) return null;
    const p = ((people ?? []) as { id: string; full_name: string | null; business_name: string | null; username: string | null }[]).find((x) => x.id === id);
    return p?.full_name || p?.business_name || p?.username || "Member";
  };

  // A client brand made by an agency has no login of its own — don't list it as a person.
  const accountHasLogin = !workspace.managed_by;
  const list: MemberRow[] = [
    ...(accountHasLogin
      ? [{ id: workspace.id, name: nameOf(workspace.id) ?? "Account owner", email: auth.get(workspace.id)?.email ?? null, role: "owner" as WorkspaceRole, since: workspace.created_at, invitedBy: null, signedIn: true, isAccount: true }]
      : []),
    ...members.map((m) => ({
      id: m.member_id,
      name: nameOf(m.member_id) ?? "Member",
      email: auth.get(m.member_id)?.email ?? null,
      role: m.role,
      since: m.created_at,
      invitedBy: nameOf(m.invited_by),
      signedIn: auth.get(m.member_id)?.confirmed ?? true,
      isAccount: false,
    })),
  ];
  const canEdit = (m: MemberRow) => !m.isAccount && m.role !== "owner" && m.id !== myId && (myRole === "owner" || m.role !== "admin");
  const roleOptions = (["admin", "editor", "viewer"] as WorkspaceRole[]).filter((r) => myRole === "owner" || r !== "admin");

  return (
    <div>
      <PageHeader title="Team" sub={`Invite teammates to work in this ${orgLabel(workspace).toLowerCase()} with their own login. Choose what each person can do.`} />

      {error && /workspace_members/.test(error.message) && <div className="auth-error mb-16">{setupPending("Team workspaces need migration 0051 — run it in Supabase first.")}</div>}

      <div className="card mb-16">
        <div className="card-header">
          <h3>People in this workspace</h3>
          <span className="text-sm text-muted">{list.length}</span>
        </div>
        <DataTable<MemberRow>
          rows={list}
          emptyTitle="No teammates yet"
          emptyDesc="Invite someone below — they'll get their own login for this brand."
          columns={[
            {
              label: "Member",
              render: (m) => (
                <div className="sm-member">
                  <span className="sm-av"><Icon name="creators" size={18} /></span>
                  <div className="sm-id">
                    <b className="sm-name">
                      {m.name}
                      {m.id === myId ? " (you)" : ""}
                    </b>
                    <small>{m.email ?? "—"}</small>
                  </div>
                </div>
              ),
            },
            {
              label: "Role",
              render: (m) =>
                canEdit(m) ? (
                  <ActionForm action={setWorkspaceMemberRole.bind(null, m.id)} submitLabel="Save" submitClassName="btn btn-ghost btn-sm" inline>
                    <select name="role" defaultValue={m.role} aria-label="Role">
                      {roleOptions.map((r) => (
                        <option key={r} value={r}>
                          {WORKSPACE_ROLE_META[r].label}
                        </option>
                      ))}
                    </select>
                  </ActionForm>
                ) : (
                  <StatusBadge tone={m.role === "owner" ? "gold" : "info"}>{WORKSPACE_ROLE_META[m.role].label}</StatusBadge>
                ),
            },
            { label: "Status", render: (m) => (m.signedIn ? <StatusBadge tone="success">Active</StatusBadge> : <StatusBadge tone="warning">Invite pending</StatusBadge>) },
            { label: "Since", render: (m) => fmtDate(m.since) },
            {
              label: "",
              render: (m) =>
                canEdit(m) ? (
                  <ActionForm
                    action={removeWorkspaceMember.bind(null, m.id)}
                    submitLabel="Remove"
                    submitClassName="btn btn-ghost btn-sm"
                    inline
                    confirmMessage={`Remove ${m.name} from this workspace? They lose access straight away.`}
                  />
                ) : null,
            },
          ]}
          drawer={(m) => ({
            title: m.name,
            sub: <StatusBadge tone={m.role === "owner" ? "gold" : "info"}>{WORKSPACE_ROLE_META[m.role].label}</StatusBadge>,
            body: (
              <>
                <DetailSection title="Member">
                  <DetailList
                    items={[
                      { label: "E-mail", value: m.email ?? "—" },
                      { label: "Role", value: WORKSPACE_ROLE_META[m.role].label },
                      { label: "Access", value: WORKSPACE_ROLE_META[m.role].desc },
                      { label: "Status", value: m.signedIn ? "Active" : "Invite not accepted yet" },
                      { label: m.isAccount ? "Account created" : "Added", value: fmtDate(m.since) },
                      { label: "Added by", value: m.invitedBy },
                    ]}
                  />
                </DetailSection>
              </>
            ),
          })}
        />
      </div>

      <div className="grid grid-2 gap-16">
        <div className="card">
          <div className="card-header">
            <h3>Invite a teammate</h3>
          </div>
          <ActionForm action={inviteWorkspaceMember} submitLabel="Add to team">
            <div className="field">
              <label htmlFor="full_name">Name</label>
              <input id="full_name" name="full_name" required />
            </div>
            <div className="field">
              <label htmlFor="email">E-mail</label>
              <input id="email" name="email" type="email" required />
              <div className="hint">If they already have a BrandGills {orgLabel(workspace).toLowerCase()} login, they&apos;re simply added to this workspace.</div>
            </div>
            <div className="field">
              <label htmlFor="role">Role</label>
              <select id="role" name="role" defaultValue="editor">
                {roleOptions.map((r) => (
                  <option key={r} value={r}>
                    {WORKSPACE_ROLE_META[r].label}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="temp_password">Temporary password (optional)</label>
              <PasswordInput id="temp_password" name="temp_password" minLength={8} autoComplete="new-password" placeholder="Leave empty to send an e-mail invite" />
              <div className="hint">Fill it to create their login right away (e.g. testing on localhost); they can change it later.</div>
            </div>
          </ActionForm>
        </div>
        <div className="card">
          <div className="card-header">
            <h3>What each role can do</h3>
          </div>
          <ul className="sp-rules">
            {(["owner", "admin", "editor", "viewer"] as WorkspaceRole[]).map((r) => (
              <li key={r}>
                <span>
                  <b style={{ color: "var(--color-text)" }}>{WORKSPACE_ROLE_META[r].label}</b> — {WORKSPACE_ROLE_META[r].desc}
                </span>
              </li>
            ))}
          </ul>
          <p className="text-xs text-muted mt-12">Messages and actions by teammates appear as coming from the {orgLabel(workspace).toLowerCase()}. Each person uses their own password.</p>
        </div>
      </div>
    </div>
  );
}
