"use server";

import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth/require-role";
import { createAdminClient } from "@/lib/supabase/admin";
import { logAdminAction } from "@/lib/admin/audit";
import { getEmailsMap } from "@/lib/admin/data";
import { adjustCredits, assignMembership, changeAccountStatus, setCreatorFlags } from "./actions";
import { setFeaturedPlacement } from "../reviews/actions";

// Admin → Users: one action for many ticked users at once (BulkUsersBar.tsx).
// Status changes, plans and credits reuse the single-user actions, so every
// user gets the same checks, audit entry and notification as from their own
// page. Users it can't apply to are skipped and listed back.

export type BulkResult = { error?: string; done?: number; skipped?: { name: string; why: string }[]; message?: string } | undefined;

export type BulkAction =
  | "approve"
  | "suspend"
  | "deactivate"
  | "reactivate"
  | "assign_plan"
  | "remove_plan"
  | "add_credits"
  | "verify"
  | "unverify"
  | "feature"
  | "unfeature"
  | "show_profile"
  | "hide_profile"
  | "delete";

/** Creator visibility & badges (user page → Visibility): which flag each action sets. */
const CREATOR_FLAGS: Partial<Record<BulkAction, { flag: "verified" | "featured" | "is_public"; on: boolean }>> = {
  verify: { flag: "verified", on: true },
  unverify: { flag: "verified", on: false },
  feature: { flag: "featured", on: true },
  unfeature: { flag: "featured", on: false },
  show_profile: { flag: "is_public", on: true },
  hide_profile: { flag: "is_public", on: false },
};

const MAX = 100;
const VERB: Record<BulkAction, string> = {
  approve: "approved",
  suspend: "suspended",
  deactivate: "deactivated",
  reactivate: "reactivated",
  assign_plan: "given the plan",
  remove_plan: "had their plan removed",
  add_credits: "given credits",
  verify: "given the verified badge",
  unverify: "had the verified badge removed",
  feature: "featured",
  unfeature: "no longer featured",
  show_profile: "shown in discovery",
  hide_profile: "hidden from discovery",
  delete: "deleted",
};

export async function bulkUserAction(ids: string[], action: BulkAction, formData: FormData): Promise<BulkResult> {
  const admin = await requireRole("admin");
  const unique = [...new Set(ids.filter((id) => /^[0-9a-f-]{36}$/i.test(id)))].slice(0, MAX);
  if (unique.length === 0) return { error: "Tick at least one user." };
  if (!(action in VERB)) return { error: "Choose an action." };

  const db = createAdminClient();
  const { data: rows } = await db.from("profiles").select("id, account_type, status, full_name, business_name, username, wallet_balance").in("id", unique);
  const people = new Map(((rows ?? []) as { id: string; account_type: string; status: string; full_name: string | null; business_name: string | null; username: string | null; wallet_balance: number | null }[]).map((r) => [r.id, r]));
  const nameOf = (id: string) => {
    const p = people.get(id);
    return p?.business_name || p?.full_name || (p?.username ? `@${p.username}` : "A user");
  };

  // The single-user actions read their settings from a form, so pass the same fields on.
  const fd = new FormData();
  if (action === "suspend") {
    const reason = String(formData.get("reason") ?? "").trim();
    if (!reason) return { error: "Add a reason. It's shown to the users." };
    fd.set("reason", reason);
  }
  if (action === "deactivate") fd.set("reason", String(formData.get("reason") ?? "").trim());
  if (action === "assign_plan") {
    const planId = String(formData.get("plan_id") ?? "");
    if (!planId) return { error: "Choose the plan to give." };
    fd.set("plan_id", planId);
    if (formData.get("grant_credits") === "on") fd.set("grant_credits", "on");
  }
  if (action === "remove_plan") fd.set("plan_id", "");
  if (action === "add_credits") {
    const amount = Math.floor(Number(formData.get("amount")));
    const reason = String(formData.get("reason") ?? "").trim();
    if (!(amount > 0)) return { error: "Enter a whole number of credits." };
    if (!reason) return { error: "Add a reason for the credits." };
    fd.set("direction", "credit");
    fd.set("amount", String(amount));
    fd.set("reason", reason);
  }
  if (action === "delete" && String(formData.get("confirm") ?? "").trim().toUpperCase() !== "DELETE") return { error: 'Type DELETE to confirm.' };

  let done = 0;
  const skipped: { name: string; why: string }[] = [];
  const skip = (id: string, why: string) => skipped.push({ name: nameOf(id), why });

  // Emails are kept in the audit entry of a deleted account (the account itself is gone).
  const emails = action === "delete" ? await getEmailsMap(unique) : new Map<string, string>();

  for (const id of unique) {
    const p = people.get(id);
    if (!p) {
      skip(id, "not found");
      continue;
    }
    if (id === admin.id) {
      skip(id, "that's your own account");
      continue;
    }
    if (p.account_type === "admin") {
      skip(id, "administrator accounts can't be changed here");
      continue;
    }

    if (action === "delete") {
      if (Number(p.wallet_balance ?? 0) > 0) {
        skip(id, "has money in their wallet: pay it out or clear it first");
        continue;
      }
      const err = await deleteAccount(id);
      if (err) {
        skip(id, err);
        continue;
      }
      await logAdminAction(admin.id, "user.delete", { entityType: "profile", entityId: id, metadata: { name: nameOf(id), email: emails.get(id) ?? null, account_type: p.account_type, status: p.status } });
      done++;
      continue;
    }

    // Brands and agencies can be featured too (their campaigns lead Find Collaborations).
    if ((action === "feature" || action === "unfeature") && (p.account_type === "brand" || p.account_type === "agency")) {
      const res = await setFeaturedPlacement(id, "brand", action === "feature", undefined, new FormData());
      if (res?.error) skip(id, res.error.replace(/\.$/, ""));
      else done++;
      continue;
    }

    const flag = CREATOR_FLAGS[action];
    if (flag) {
      if (p.account_type !== "creator") {
        skip(id, "badges and discovery are for creators only");
        continue;
      }
      // Only the one flag changes; the creator's other badges stay as they are.
      const { data: cp } = await db.from("creator_profiles").select("verified, featured, is_public").eq("profile_id", id).maybeSingle();
      if (!cp) {
        skip(id, "no creator profile yet");
        continue;
      }
      const next = { ...cp, [flag.flag]: flag.on } as { verified: boolean; featured: boolean; is_public: boolean };
      const flagsFd = new FormData();
      if (next.verified) flagsFd.set("verified", "on");
      if (next.featured) flagsFd.set("featured", "on");
      if (next.is_public) flagsFd.set("is_public", "on");
      const res = await setCreatorFlags(id, undefined, flagsFd);
      if (res?.error) skip(id, res.error.replace(/\.$/, ""));
      else done++;
      continue;
    }

    const res =
      action === "assign_plan" || action === "remove_plan"
        ? await assignMembership(id, undefined, fd)
        : action === "add_credits"
          ? await adjustCredits(id, undefined, fd)
          : await changeAccountStatus(id, action, undefined, fd);
    if (res?.error) skip(id, res.error.replace(/\.$/, "").replace(/^Can't \w+ an account that is /, "already "));
    else done++;
  }

  revalidatePath("/admin/users", "layout");
  revalidatePath("/admin/brands");
  revalidatePath("/admin/creators");
  revalidatePath("/admin/sales");
  revalidatePath("/admin/dashboard");
  const message = done ? `${done} user${done === 1 ? "" : "s"} ${VERB[action]}.` : "Nothing changed.";
  return { done, skipped, message };
}

/** Admin → Users → account → Delete account: the same delete as the bulk bar, for one user. */
export async function deleteUserAccount(id: string, _prev: { error?: string; success?: string } | undefined, formData: FormData): Promise<{ error?: string; success?: string }> {
  const res = await bulkUserAction([id], "delete", formData);
  if (res?.error) return { error: res.error };
  const why = res?.skipped?.[0]?.why;
  if (why) return { error: `Not deleted: ${why}.` };
  return { success: "Account deleted." };
}

/**
 * Deletes one account for good. A few records point at the person without
 * "on delete" rules (audit trail, chat, agreements, reviews): those links are
 * cleared first (reviews are removed), then the login is deleted, which removes
 * the profile and everything that belongs to it.
 */
async function deleteAccount(id: string): Promise<string | null> {
  const db = createAdminClient();
  const steps = [
    db.from("admin_audit_log").update({ target_user_id: null }).eq("target_user_id", id),
    db.from("chat_messages").update({ sender_id: null }).eq("sender_id", id),
    db.from("agreements").update({ rejected_by: null }).eq("rejected_by", id),
    db.from("agreement_versions").update({ sent_by: null }).eq("sent_by", id),
    db.from("reviews").delete().or(`reviewer_id.eq.${id},reviewee_id.eq.${id}`),
  ];
  for (const step of steps) {
    const { error } = await step;
    if (error) return `couldn't be deleted (${error.message})`;
  }
  const { error } = await db.auth.admin.deleteUser(id);
  if (error && !/not.?found/i.test(error.message)) return `couldn't be deleted (${error.message})`;
  // A profile whose login is already gone: remove the profile itself.
  if (error) {
    const { error: pErr } = await db.from("profiles").delete().eq("id", id);
    if (pErr) return `couldn't be deleted (${pErr.message})`;
  }
  return null;
}
