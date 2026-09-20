"use client";

import { useActionState, useState, useTransition } from "react";
import { inviteTeamMember, revokeTeamInvite, type ActionState } from "@/app/brand/profile/actions";
import { Icon } from "@/components/icons/Icon";
import { BRAND_TEAM_ROLES, type BrandTeamInvite } from "@brandgills/shared";
import { fmtDate, initialsOf } from "@/lib/format";

const STATUS_TONE: Record<BrandTeamInvite["status"], string> = {
  pending: "warning",
  accepted: "success",
  revoked: "neutral",
};

export function TeamPanel({ invites }: { invites: BrandTeamInvite[] }) {
  const [state, formAction, pending] = useActionState<ActionState, FormData>(inviteTeamMember, undefined);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  function handleRevoke(id: string) {
    setBusyId(id);
    startTransition(async () => {
      await revokeTeamInvite(id);
      setBusyId(null);
    });
  }

  return (
    <div className="card">
      <div className="card-header">
        <div className="brand-card-header-title">
          <span className="brand-card-header-icon">
            <Icon name="users" size={15} />
          </span>
          <h3>Team</h3>
        </div>
      </div>
      <div className="hint mb-16">
        Invite teammates to help manage this brand account. Full multi-user login is coming soon — for now, invitations are recorded here.
      </div>
      {state?.error && <div className="auth-error mb-8">{state.error}</div>}
      {state?.success && (
        <div className="badge badge-success mb-8" style={{ display: "flex" }}>
          {state.success}
        </div>
      )}
      {invites.length === 0 ? (
        <div className="hint mb-16">No teammates invited yet.</div>
      ) : (
        <div className="mb-16">
          {invites.map((inv) => (
            <div className="brand-team-row" key={inv.id}>
              <div className="avatar sz-36">{initialsOf(inv.email)}</div>
              <div className="brand-team-meta">
                <div className="fw-600 text-sm">{inv.email}</div>
                <div className="text-xs text-muted">Invited {fmtDate(inv.invited_at)}</div>
              </div>
              <span className="badge badge-neutral" style={{ textTransform: "capitalize" }}>
                {inv.role}
              </span>
              <span className={`badge badge-${STATUS_TONE[inv.status]}`} style={{ textTransform: "capitalize" }}>
                {inv.status}
              </span>
              {inv.status !== "revoked" && (
                <button type="button" className="btn btn-secondary btn-sm" disabled={busyId === inv.id} onClick={() => handleRevoke(inv.id)}>
                  Revoke
                </button>
              )}
            </div>
          ))}
        </div>
      )}
      <form action={formAction} className="input-row" style={{ alignItems: "flex-end" }}>
        <div className="field" style={{ flex: 1, marginBottom: 0 }}>
          <label htmlFor="email">Email Address</label>
          <input id="email" name="email" type="email" placeholder="teammate@company.com" required />
        </div>
        <div className="field" style={{ marginBottom: 0 }}>
          <label htmlFor="role">Role</label>
          <select id="role" name="role" defaultValue="viewer">
            {BRAND_TEAM_ROLES.map((r) => (
              <option key={r} value={r} style={{ textTransform: "capitalize" }}>
                {r}
              </option>
            ))}
          </select>
        </div>
        <button className="btn btn-gold" type="submit" disabled={pending}>
          <Icon name="plus" size={14} /> {pending ? "Inviting…" : "Invite"}
        </button>
      </form>
    </div>
  );
}
