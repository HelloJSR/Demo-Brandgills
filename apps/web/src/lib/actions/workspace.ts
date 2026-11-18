"use server";

import { randomBytes } from "node:crypto";
import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { inviteByEmail } from "@/lib/auth-mail";
import { requireRole } from "@/lib/auth/require-role";
import { canManageClients, getActor } from "@/lib/workspace";
import { notifyProfile } from "@/lib/notify";
import { workspaceRoleAtLeast, type WorkspaceRole } from "@brandgills/shared";
import { setupPending } from "@/lib/setup-pending";

export type WorkspaceActionState = { error?: string; success?: string } | undefined;

const MEMBER_ROLES: WorkspaceRole[] = ["admin", "editor", "viewer"];

async function appOrigin(): Promise<string> {
  if (process.env.NEXT_PUBLIC_APP_URL) return process.env.NEXT_PUBLIC_APP_URL.replace(/\/$/, "");
  const h = await headers();
  return `${h.get("x-forwarded-proto") ?? "http"}://${h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000"}`;
}

/** Current workspace + the caller's role in it, requiring at least `min`. */
async function workspaceWithRole(min: WorkspaceRole) {
  const workspace = await requireRole("brand");
  const actor = await getActor();
  const role: WorkspaceRole = actor?.role ?? "owner";
  if (!workspaceRoleAtLeast(role, min)) return { error: "Your role in this workspace doesn't allow that." as const };
  return { workspace, actorId: actor?.id ?? workspace.id, role };
}

/** Finds an existing login by e-mail (small user bases; paginates the auth admin API). */
async function findUserIdByEmail(email: string): Promise<string | null> {
  const admin = createAdminClient();
  for (let page = 1; page <= 20; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    if (error || !data) return null;
    const hit = data.users.find((u) => u.email?.toLowerCase() === email);
    if (hit) return hit.id;
    if (data.users.length < 200) return null;
  }
  return null;
}

// -----------------------------------------------------------------------
// Team: invite / add a member, change role, remove
// -----------------------------------------------------------------------
export async function inviteWorkspaceMember(_prev: WorkspaceActionState, formData: FormData): Promise<WorkspaceActionState> {
  const ctx = await workspaceWithRole("admin");
  if ("error" in ctx) return { error: ctx.error };
  const fullName = String(formData.get("full_name") ?? "").trim().slice(0, 120);
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const role = String(formData.get("role") ?? "") as WorkspaceRole;
  const tempPassword = String(formData.get("temp_password") ?? "");
  if (!fullName) return { error: "Enter their name." };
  if (!/^\S+@\S+\.\S+$/.test(email)) return { error: "Enter a valid e-mail address." };
  if (!MEMBER_ROLES.includes(role)) return { error: "Choose a role." };
  // Only an owner can hand out the admin role.
  if (role === "admin" && ctx.role !== "owner") return { error: "Only the workspace owner can add admins." };
  if (tempPassword && tempPassword.length < 8) return { error: "The temporary password must be at least 8 characters." };

  const admin = createAdminClient();
  let memberId = await findUserIdByEmail(email);
  let created = false;
  let inviteMailError: string | undefined;
  if (memberId) {
    const { data: existing } = await admin.from("profiles").select("account_type, status").eq("id", memberId).maybeSingle();
    if (!existing || existing.account_type !== "brand") return { error: "That e-mail belongs to a creator or staff account — use a different e-mail for the team." };
    if (memberId === ctx.workspace.id) return { error: "That's this workspace's own account." };
  } else {
    const res = tempPassword
      ? await admin.auth.admin.createUser({ email, password: tempPassword, email_confirm: true, user_metadata: { full_name: fullName, account_type: "brand" } })
      : await inviteByEmail(email, { full_name: fullName, account_type: "brand" }, { name: fullName, as: "a team member", by: ctx.workspace.business_name || ctx.workspace.full_name || undefined });
    if (res.error || !res.data.user) return { error: res.error?.message ?? "Couldn't create the login." };
    memberId = res.data.user.id;
    created = true;
    inviteMailError = (res as { emailError?: string }).emailError;
    // A team-only login: active straight away, works inside the brand's workspace.
    await admin
      .from("profiles")
      .update({ account_type: "brand", status: "active", full_name: fullName, metadata: { business_type: "brand", team_member_only: true } })
      .eq("id", memberId);
  }

  const { error } = await admin
    .from("workspace_members")
    .upsert({ workspace_id: ctx.workspace.id, member_id: memberId, role, status: "active", invited_by: ctx.actorId, updated_at: new Date().toISOString() }, { onConflict: "workspace_id,member_id" });
  if (error) return { error: /workspace_members/.test(error.message) ? setupPending("Team workspaces need migration 0051.") : error.message };

  const brandName = ctx.workspace.business_name || ctx.workspace.full_name || "a brand";
  if (!created) {
    await notifyProfile(memberId, { category: "account", title: `You were added to ${brandName}`, sub: `Role: ${role}. Switch to it from the workspace menu in the sidebar.`, link: "/brand/dashboard" });
  }
  revalidatePath("/brand/team");
  return {
    success: created
      ? tempPassword
        ? `${fullName} can sign in now with the temporary password.`
        : inviteMailError
          ? `${fullName} was added, but the invite e-mail couldn't be sent (${inviteMailError}). Ask an admin to check the e-mail connection.`
          : `Invite e-mailed to ${email}.`
      : `${fullName} already had an account — they've been added and can switch to this workspace.`,
  };
}

export async function setWorkspaceMemberRole(memberId: string, _prev: WorkspaceActionState, formData: FormData): Promise<WorkspaceActionState> {
  const ctx = await workspaceWithRole("admin");
  if ("error" in ctx) return { error: ctx.error };
  const role = String(formData.get("role") ?? "") as WorkspaceRole;
  if (!MEMBER_ROLES.includes(role)) return { error: "Choose a role." };
  if (memberId === ctx.actorId) return { error: "You can't change your own role." };
  const admin = createAdminClient();
  const { data: row } = await admin.from("workspace_members").select("role").eq("workspace_id", ctx.workspace.id).eq("member_id", memberId).maybeSingle();
  if (!row) return { error: "Member not found." };
  if (row.role === "owner") return { error: "The owner's role can't be changed." };
  if ((role === "admin" || row.role === "admin") && ctx.role !== "owner") return { error: "Only the workspace owner can add or remove admins." };
  const { error } = await admin.from("workspace_members").update({ role, updated_at: new Date().toISOString() }).eq("workspace_id", ctx.workspace.id).eq("member_id", memberId);
  if (error) return { error: error.message };
  revalidatePath("/brand/team");
  return { success: "Role updated." };
}

export async function removeWorkspaceMember(memberId: string, _prev: WorkspaceActionState, _formData: FormData): Promise<WorkspaceActionState> {
  const ctx = await workspaceWithRole("admin");
  if ("error" in ctx) return { error: ctx.error };
  const admin = createAdminClient();
  const { data: row } = await admin.from("workspace_members").select("role").eq("workspace_id", ctx.workspace.id).eq("member_id", memberId).maybeSingle();
  if (!row) return { error: "Member not found." };
  if (row.role === "owner") return { error: "The owner can't be removed." };
  if (row.role === "admin" && ctx.role !== "owner") return { error: "Only the workspace owner can remove an admin." };
  const { error } = await admin.from("workspace_members").update({ status: "removed", updated_at: new Date().toISOString() }).eq("workspace_id", ctx.workspace.id).eq("member_id", memberId);
  if (error) return { error: error.message };
  revalidatePath("/brand/team");
  return { success: "Removed from the workspace." };
}

// -----------------------------------------------------------------------
// Agency: create a client brand workspace
// -----------------------------------------------------------------------
export async function createClientBrand(_prev: WorkspaceActionState, formData: FormData): Promise<WorkspaceActionState> {
  const agency = await requireRole("brand");
  if (await getActor()) return { error: "Switch back to your agency's own workspace to add client brands." };
  if (!canManageClients(agency)) return { error: "Client brands are available to agency and agent accounts." };
  const name = String(formData.get("business_name") ?? "").trim().slice(0, 120);
  const category = String(formData.get("category") ?? "").trim().slice(0, 80);
  const website = String(formData.get("website") ?? "").trim().slice(0, 200);
  if (!name) return { error: "Enter the client brand's name." };
  if (website && !/^https?:\/\//i.test(website)) return { error: "The website must start with https://" };

  const admin = createAdminClient();
  // A client brand is a real brand account with no human login of its own:
  // a placeholder address on the reserved .invalid domain and a random
  // password nobody knows. People reach it only through workspace_members.
  const placeholder = `client-${randomBytes(8).toString("hex")}@workspaces.brandgills.invalid`;
  const res = await admin.auth.admin.createUser({
    email: placeholder,
    password: randomBytes(24).toString("base64url"),
    email_confirm: true,
    user_metadata: { full_name: name, business_name: name, account_type: "brand", business_type: "brand" },
  });
  if (res.error || !res.data.user) return { error: res.error?.message ?? "Couldn't create the client brand." };
  const clientId = res.data.user.id;

  const { error: profileError } = await admin
    .from("profiles")
    .update({
      account_type: "brand",
      status: "active",
      full_name: name,
      business_name: name,
      category: category || null,
      country: agency.country,
      managed_by: agency.id,
      metadata: { business_type: "brand", managed_client: true },
    })
    .eq("id", clientId);
  if (profileError) {
    await admin.auth.admin.deleteUser(clientId);
    return { error: /managed_by/.test(profileError.message) ? setupPending("Client brands need migration 0051.") : profileError.message };
  }
  await admin.from("brand_profiles").upsert({ profile_id: clientId, website: website || null }, { onConflict: "profile_id" });
  const { error } = await admin.from("workspace_members").insert({ workspace_id: clientId, member_id: agency.id, role: "owner", status: "active", invited_by: agency.id });
  if (error) return { error: error.message };

  revalidatePath("/brand/clients");
  return { success: `${name} is ready — open it from the workspace menu or the list below.` };
}
