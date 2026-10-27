"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { MUST_CHANGE_PASSWORD, mustChangePassword, passwordChecks } from "@/lib/first-login";
import { notifyUser } from "@/lib/admin/notify";

export type FirstLoginState = { error?: string } | undefined;

// First sign-in with a one-time password: the agent must choose their own
// password before anything else opens. Clearing the flag needs the service
// role (app_metadata), then the session is refreshed so the new token no
// longer carries it.
export async function setFirstPassword(_prev: FirstLoginState, formData: FormData): Promise<FirstLoginState> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  if (!mustChangePassword(user.app_metadata)) redirect("/");

  const password = String(formData.get("password") ?? "");
  const confirm = String(formData.get("confirm") ?? "");
  if (!passwordChecks(password).every((c) => c.ok)) return { error: "Choose a password that meets every rule below." };
  if (password !== confirm) return { error: "The two passwords don't match." };

  const { error } = await supabase.auth.updateUser({ password });
  if (error) {
    const same = error.code === "same_password" || /different from the old password/i.test(error.message);
    return { error: same ? "Choose a new password — not the one-time password from your e-mail." : error.message };
  }

  const service = createAdminClient();
  const { error: flagError } = await service.auth.admin.updateUserById(user.id, { app_metadata: { [MUST_CHANGE_PASSWORD]: false } });
  if (flagError) return { error: "Your password was saved, but we couldn't finish signing you in. Please try again." };
  await supabase.auth.refreshSession();

  const { data: activated } = await service
    .from("sales_agent_details")
    .update({ activated_at: new Date().toISOString(), updated_at: new Date().toISOString() })
    .eq("profile_id", user.id)
    .is("activated_at", null)
    .select("added_by")
    .maybeSingle();
  if (activated?.added_by) {
    const name = typeof user.user_metadata?.full_name === "string" ? user.user_metadata.full_name : "Your new agent";
    await notifyUser(activated.added_by, {
      category: "account",
      title: "Agent is now active",
      sub: `${name} signed in and set their password.`,
      link: "/sales/team",
    });
  }

  // "/" routes every signed-in account to its own dashboard.
  redirect("/");
}

/** After a reset link: a password chosen this way also replaces any one-time password an admin had set. */
export async function finishPasswordReset(): Promise<void> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user || !mustChangePassword(user.app_metadata)) return;
  await createAdminClient().auth.admin.updateUserById(user.id, { app_metadata: { [MUST_CHANGE_PASSWORD]: false } });
}
