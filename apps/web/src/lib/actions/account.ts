"use server";

import { revalidatePath } from "next/cache";
import { notifyProfile } from "@/lib/notify";
import { createClient as createPlainClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { isSupportedCountry } from "@/lib/currency";

export type ActionState = { error?: string; success?: string } | undefined;

export async function updateCountry(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const profile = await getCurrentProfile();
  // Creators' location is locked from registration; only an admin can change it.
  if (profile.account_type === "creator") return { error: "Your location is locked. Send a request to the admin from Support to change it." };
  const supabase = await createClient();
  const country = String(formData.get("country") ?? "").trim().toUpperCase();
  if (!isSupportedCountry(country)) return { error: "Choose a country." };

  const { error } = await supabase.from("profiles").update({ country }).eq("id", profile.id);
  if (error) return { error: error.message };

  // Every page shows money in this currency — refresh them all.
  revalidatePath("/", "layout");
  return { success: "Regional settings updated." };
}

export type PasswordState = ActionState;

// Change password from inside the account. The current password is checked
// with a throwaway client (no cookies), so it never touches the live session.
export async function changePassword(_prev: PasswordState, formData: FormData): Promise<PasswordState> {
  const current = String(formData.get("current_password") ?? "");
  const next = String(formData.get("new_password") ?? "");
  const confirm = String(formData.get("confirm_password") ?? "");
  if (!current || !next) return { error: "Fill in your current and new password." };
  if (next.length < 8) return { error: "The new password must be at least 8 characters." };
  if (next !== confirm) return { error: "The two new passwords don't match." };
  if (next === current) return { error: "Choose a password different from the current one." };

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user?.email) return { error: "Please sign in again." };

  const checker = createPlainClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { error: wrong } = await checker.auth.signInWithPassword({ email: user.email, password: current });
  if (wrong) return { error: "Your current password is incorrect." };
  await checker.auth.signOut().catch(() => undefined);

  const { error } = await supabase.auth.updateUser({ password: next });
  if (error) return { error: error.message };
  await notifyProfile(user.id, {
    category: "account",
    title: "Your password was changed",
    sub: "If this wasn't you, reset your password and contact us straight away.",
    link: "/login",
    emailSubject: "Your BrandGills password was changed",
    emailBody: "The password for your BrandGills account was just changed. If you did this, there's nothing more to do.\n\nIf it wasn't you, reset your password from the sign-in page right away and write to us so we can secure your account.",
    details: [{ label: "When", value: new Date().toUTCString().replace("GMT", "UTC") }],
    ctaLabel: "Go to sign in",
  });
  return { success: "Password changed." };
}
