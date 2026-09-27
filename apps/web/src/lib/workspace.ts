import "server-only";
import { cache } from "react";
import { headers } from "next/headers";
import { createAdminClient } from "@/lib/supabase/admin";
import { ACTOR_HEADER, type WorkspaceActor } from "@/lib/supabase/middleware";
import { businessTypeOf, type Profile, type WorkspaceRole } from "@brandgills/shared";

// Brand workspaces (migration 0051). getCurrentProfile() returns the
// workspace being worked in; getActor() says who is actually signed in
// (null = the workspace's own account).

export const getActor = cache(async (): Promise<WorkspaceActor | null> => {
  const raw = (await headers()).get(ACTOR_HEADER);
  if (!raw) return null;
  try {
    return JSON.parse(decodeURIComponent(raw)) as WorkspaceActor;
  } catch {
    return null;
  }
});

/** The signed-in person's role in the current workspace ("owner" for the account itself). */
export async function currentWorkspaceRole(): Promise<WorkspaceRole> {
  return (await getActor())?.role ?? "owner";
}

export interface WorkspaceOption {
  id: string;
  name: string;
  logoUrl: string | null;
  role: WorkspaceRole;
  /** The person's own brand account (not a membership). */
  own: boolean;
  /** An agency's client brand. */
  client: boolean;
}

/**
 * Every workspace this person can switch to: their own brand account (unless
 * it's a team-only login) plus the ones they're an active member of.
 * Service role, scoped to rows where member_id = the person.
 */
export const listWorkspaces = cache(async (personId: string): Promise<WorkspaceOption[]> => {
  const admin = createAdminClient();
  const [{ data: me }, { data: rows }] = await Promise.all([
    admin.from("profiles").select("id, full_name, business_name, username, metadata").eq("id", personId).maybeSingle(),
    admin.from("workspace_members").select("workspace_id, role").eq("member_id", personId).eq("status", "active"),
  ]);
  const memberships = (rows ?? []) as { workspace_id: string; role: WorkspaceRole }[];
  const ids = [personId, ...memberships.map((m) => m.workspace_id)];
  const [{ data: profiles }, { data: brandProfiles }] = await Promise.all([
    admin.from("profiles").select("id, full_name, business_name, username, status, managed_by").in("id", ids),
    admin.from("brand_profiles").select("profile_id, logo_url").in("profile_id", ids),
  ]);
  const byId = new Map(((profiles ?? []) as { id: string; full_name: string | null; business_name: string | null; username: string | null; status: string; managed_by?: string | null }[]).map((p) => [p.id, p]));
  const logo = new Map(((brandProfiles ?? []) as { profile_id: string; logo_url: string | null }[]).map((b) => [b.profile_id, b.logo_url]));
  const nameOf = (id: string) => {
    const p = byId.get(id);
    return p?.business_name || p?.full_name || p?.username || "Brand";
  };

  const out: WorkspaceOption[] = [];
  const teamOnly = (me?.metadata as Record<string, unknown> | null)?.team_member_only === true;
  if (me && !teamOnly) out.push({ id: personId, name: nameOf(personId), logoUrl: logo.get(personId) ?? null, role: "owner", own: true, client: false });
  for (const m of memberships) {
    const p = byId.get(m.workspace_id);
    if (!p || p.status !== "active") continue;
    out.push({ id: m.workspace_id, name: nameOf(m.workspace_id), logoUrl: logo.get(m.workspace_id) ?? null, role: m.role, own: false, client: p.managed_by === personId });
  }
  return out;
});

/** Agencies and agents can run client brands from their own account. */
export function canManageClients(person: Pick<Profile, "metadata">): boolean {
  const t = businessTypeOf(person.metadata);
  return t === "agency" || t === "agent";
}
