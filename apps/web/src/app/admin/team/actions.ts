"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth/require-role";
import { createAdminClient } from "@/lib/supabase/admin";
import { inviteByEmail } from "@/lib/auth-mail";
import { logAdminAction } from "@/lib/admin/audit";
import { ADMIN_ROLES, type AdminRole } from "@brandgills/shared";
import type { AdminActionState } from "@/components/admin/ActionForm";

// Admin team (migration 0048). Only super admins manage it; the role column
// is written with the service role because the DB blocks direct changes.
async function requireSuperAdmin() {
  const me = await requireRole("admin");
  return me.admin_role && me.admin_role !== "super" ? null : me;
}
const NOT_SUPER = { error: "Only a super admin can manage the admin team." };

function parseRole(raw: FormDataEntryValue | null): AdminRole | null {
  const v = String(raw ?? "");
  return (ADMIN_ROLES as readonly string[]).includes(v) ? (v as AdminRole) : null;
}

async function appOrigin(): Promise<string> {
  if (process.env.NEXT_PUBLIC_APP_URL) return process.env.NEXT_PUBLIC_APP_URL.replace(/\/$/, "");
  const h = await headers();
  return `${h.get("x-forwarded-proto") ?? "http"}://${h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000"}`;
}

export async function setAdminRole(adminId: string, _prev: AdminActionState, formData: FormData): Promise<AdminActionState> {
  const me = await requireSuperAdmin();
  if (!me) return NOT_SUPER;
  if (adminId === me.id) return { error: "You can't change your own role." };
  const role = parseRole(formData.get("admin_role"));
  if (!role) return { error: "Choose a role." };
  const service = createAdminClient();
  const { data: target } = await service.from("profiles").select("id, account_type, admin_role").eq("id", adminId).maybeSingle();
  if (!target || target.account_type !== "admin") return { error: "Admin not found." };
  const { error } = await service.from("profiles").update({ admin_role: role }).eq("id", adminId);
  if (error) return { error: /admin_role/.test(error.message) ? "Admin roles need migration 0048." : error.message };
  await logAdminAction(me.id, "admin_team.role", { targetUserId: adminId, entityType: "admin", entityId: adminId, metadata: { before: target.admin_role ?? "super", after: role } });
  revalidatePath("/admin/team");
  return { success: "Role updated." };
}

export async function inviteAdmin(_prev: AdminActionState, formData: FormData): Promise<AdminActionState> {
  const me = await requireSuperAdmin();
  if (!me) return NOT_SUPER;
  const fullName = String(formData.get("full_name") ?? "").trim().slice(0, 120);
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const role = parseRole(formData.get("admin_role"));
  if (!fullName) return { error: "Enter their full name." };
  if (!/^\S+@\S+\.\S+$/.test(email)) return { error: "Enter a valid e-mail address." };
  if (!role) return { error: "Choose a role." };

  const service = createAdminClient();
  const { data: invited, error: inviteError, emailError } = await inviteByEmail(email, { full_name: fullName }, { name: fullName, as: "a BrandGills admin", by: me.full_name || "A BrandGills admin" });
  if (inviteError || !invited.user) {
    const msg = inviteError?.message ?? "Invite failed.";
    return { error: /already been registered|already exists/i.test(msg) ? "An account with this e-mail already exists." : msg };
  }
  // The signup trigger created a plain profile; make it an active admin with this role.
  const { error } = await service.from("profiles").update({ account_type: "admin", status: "active", full_name: fullName, admin_role: role }).eq("id", invited.user.id);
  if (error) return { error: `Invite sent, but setting up the account failed: ${error.message}` };

  await logAdminAction(me.id, "admin_team.invite", { targetUserId: invited.user.id, entityType: "admin", entityId: invited.user.id, notes: email, metadata: { role } });
  revalidatePath("/admin/team");
  if (emailError) return { error: `${email} was added, but the invite e-mail couldn't be sent (${emailError}). Check the e-mail connection under Integrations.` };
  return { success: `Invite sent to ${email}. They set their own password from the e-mail.` };
}
