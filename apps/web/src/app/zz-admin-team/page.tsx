import "../admin-console.css";
import { Icon } from "@/components/icons/Icon";
import { ActionForm } from "@/components/admin/ActionForm";
import { StatusBadge } from "@/components/admin/AdminUi";

// Local preview of the Admin Team rows (buttons do nothing here). Never pushed.
async function noop() {
  "use server";
  return { success: "Demo only." };
}

export default function ZzAdminTeamPage() {
  return (
    <div style={{ padding: 24, maxWidth: 1100, margin: "0 auto" }}>
      <div className="card">
        <div className="adm-team-list">
          <div className="adm-team-row">
            <span className="avatar sz-36"><Icon name="creators" size={16} /></span>
            <div className="adm-team-meta"><b>Admin <small className="text-muted">(you)</small></b><small>Since 23 Sept 2026</small></div>
            <StatusBadge tone="success">active</StatusBadge>
            <StatusBadge tone="gold">Super admin</StatusBadge>
          </div>
          <div className="adm-team-row">
            <span className="avatar sz-36"><Icon name="creators" size={16} /></span>
            <div className="adm-team-meta"><b>Deepika</b><small>Since 05 Dec 2026</small></div>
            <StatusBadge tone="success">active</StatusBadge>
            <ActionForm action={noop} submitLabel="Save" submitClassName="btn btn-secondary btn-sm" inline>
              <select name="admin_role" defaultValue="operations" aria-label="Role"><option value="operations">Operations</option></select>
            </ActionForm>
            <ActionForm action={noop} submitLabel="Remove access" submitClassName="btn btn-outline-danger btn-sm" confirmMessage="Remove Deepika from the admin team? They won't be able to open the Admin Console any more. Their past actions stay in the Audit Log, and you can restore their access later." inline />
          </div>
          <div className="adm-team-row">
            <span className="avatar sz-36"><Icon name="creators" size={16} /></span>
            <div className="adm-team-meta"><b>Rahul</b><small>Since 01 Dec 2026</small></div>
            <StatusBadge tone="neutral">access removed</StatusBadge>
            <StatusBadge tone="neutral">Finance</StatusBadge>
            <ActionForm action={noop} submitLabel="Restore access" submitClassName="btn btn-secondary btn-sm" confirmMessage="Give Rahul access again?" inline />
          </div>
        </div>
      </div>
    </div>
  );
}
