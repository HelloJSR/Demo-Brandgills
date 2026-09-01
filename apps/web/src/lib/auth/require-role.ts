import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { dashboardPathFor, type AccountType, type Profile } from "@brandgills/shared";

// Defense-in-depth: middleware already gates routes by role, but every
// role-specific page re-checks server-side before rendering anything, and
// Postgres RLS gates the data itself — so a bypass at any one layer still
// can't expose another role's dashboard or data.
export async function requireRole(role: AccountType): Promise<Profile> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/login");

  const { data: profile } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .single<Profile>();

  if (!profile) redirect("/login");
  if (profile.status === "pending_verification") redirect("/verify-otp");
  if (profile.status === "pending_approval") redirect("/pending-approval");
  if (profile.status !== "active") redirect("/account-status");
  if (profile.account_type !== role) redirect(dashboardPathFor(profile.account_type));

  return profile;
}

// For pages nested under a layout that already called requireRole() —
// avoids re-running the full redirect chain on every page in a role's
// section while still hitting the DB (not a trust-the-client shortcut).
export async function getCurrentProfile(): Promise<Profile> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: profile } = await supabase.from("profiles").select("*").eq("id", user.id).single<Profile>();
  if (!profile) redirect("/login");
  return profile;
}
