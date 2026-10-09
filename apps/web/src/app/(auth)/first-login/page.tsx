import "../../sales-team.css";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { AuthShell } from "@/components/auth/AuthShell";
import { mustChangePassword } from "@/lib/first-login";
import { FirstLoginForm } from "./FirstLoginForm";

// Where middleware sends anyone signed in with a one-time password (a sales
// agent added by their sponsor). Nothing else opens until this is done.
export default async function FirstLoginPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  if (!mustChangePassword(user.app_metadata)) redirect("/");

  const name = typeof user.user_metadata?.full_name === "string" ? user.user_metadata.full_name : "";
  return (
    <AuthShell>
      <FirstLoginForm email={user.email ?? ""} firstName={name.split(" ")[0] || "there"} />
    </AuthShell>
  );
}
