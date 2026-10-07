import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { dashboardPathFor, type AccountType, type AccountStatus } from "@brandgills/shared";

export default async function Home() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("account_type, status")
    .eq("id", user.id)
    .single<{ account_type: AccountType; status: AccountStatus }>();

  if (!profile) {
    redirect("/login");
  }

  if (profile.status === "pending_verification") {
    redirect("/verify-otp");
  }
  if (profile.status === "pending_approval") {
    redirect(profile.account_type === "brand" ? "/brand/verification" : "/pending-approval");
  }
  if (profile.status !== "active") {
    redirect("/account-status");
  }

  redirect(dashboardPathFor(profile.account_type));
}
