import type { Profile } from "@brandgills/shared";
import { logoutAction } from "@/app/(auth)/actions";

export function DashboardStub({
  roleLabel,
  phaseNote,
  profile,
}: {
  roleLabel: string;
  phaseNote: string;
  profile: Profile;
}) {
  const name = profile.full_name || profile.business_name || profile.username || "there";

  return (
    <div style={{ minHeight: "calc(100vh / var(--uiz, 1))", background: "var(--color-background)", padding: "40px 24px" }}>
      <div className="card" style={{ maxWidth: 560, margin: "0 auto" }}>
        <div className="flex justify-between items-center mb-16">
          <div>
            <h1 style={{ fontSize: 20 }}>{roleLabel} Dashboard</h1>
            <div className="text-sm text-muted">Welcome, {name}</div>
          </div>
          <span className="badge badge-success">Active</span>
        </div>
        <p className="text-muted text-sm">{phaseNote}</p>
        <div className="card card-tight mt-16" style={{ background: "var(--color-surface-alt)" }}>
          <div className="flex justify-between mb-8">
            <span className="text-sm">Account type</span>
            <span className="text-sm" style={{ fontWeight: 600 }}>
              {profile.account_type}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-sm">Status</span>
            <span className="badge badge-success">{profile.status}</span>
          </div>
        </div>
        <form action={logoutAction}>
          <button className="btn btn-secondary btn-block mt-16" type="submit">
            Log Out
          </button>
        </form>
      </div>
    </div>
  );
}
