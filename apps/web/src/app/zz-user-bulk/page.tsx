import { DataTable } from "@/components/ui/DataTable";
import { BulkUsersBar } from "@/components/admin/BulkUsersBar";
import { AuthShell } from "@/components/auth/AuthShell";
import { ContactSupport } from "../(auth)/account-status/ContactSupport";

// Local preview (not pushed): Admin → Users bulk bar, and Contact support on the
// account-status page. Sample rows only; Apply / Send need a real signed-in session.
const ROWS = [
  { id: "00000000-0000-0000-0000-000000000001", name: "Riya Kapoor", type: "Creator", status: "Active", plan: "Startup Plan" },
  { id: "00000000-0000-0000-0000-000000000002", name: "Urban Bites", type: "Brand", status: "Deactivated", plan: "No plan" },
  { id: "00000000-0000-0000-0000-000000000003", name: "Glow Agency", type: "Agency", status: "Suspended", plan: "Business Plan" },
  { id: "00000000-0000-0000-0000-000000000004", name: "Aman Verma", type: "Creator", status: "Pending approval", plan: "No plan" },
];

export default function Page() {
  return (
    <div id="app" className="shell-console shell-admin">
      <div style={{ flex: 1, minWidth: 0, padding: 24, background: "var(--color-background)", minHeight: "100vh", display: "grid", gap: 32, alignContent: "start" }}>
        <div className="table-wrap">
          <BulkUsersBar plans={[{ id: "p1", name: "Startup Plan" }, { id: "p2", name: "Business Plan" }]} />
          <DataTable
            rows={ROWS}
            columns={[
              { label: "", width: "36px", render: (r) => <input type="checkbox" className="bub-box" data-bulk="" data-type={r.type} data-status={r.status} data-plan={r.plan} value={r.id} aria-label={`Select ${r.name}`} /> },
              { label: "User", render: (r) => r.name },
              { label: "Type", render: (r) => r.type },
              { label: "Status", render: (r) => r.status },
            ]}
          />
        </div>
        <div style={{ maxWidth: 1200 }}>
          <AuthShell>
            <div className="status-hero pending">
              <div className="status-icon">⚠</div>
              <h2>Account Deactivated</h2>
              <p className="text-muted">This account has been deactivated. Contact support to reactivate it.</p>
            </div>
            <div className="acs-thread">
              <div className="acs-msg">
                <span>You · 4 Dec, 10:12</span>
                <p>Hi, my account was deactivated. Can you please check?</p>
              </div>
              <div className="acs-msg staff">
                <span>BrandGills support · 4 Dec, 11:40</span>
                <p>Hi Riya, we&apos;re looking into it and will update you today.</p>
              </div>
            </div>
            <ContactSupport email="support@brandgills.com" phone="+971 50 000 0000" hasThread />
            <button className="btn btn-secondary btn-block mt-16" type="button">
              Log Out
            </button>
          </AuthShell>
        </div>
      </div>
    </div>
  );
}
