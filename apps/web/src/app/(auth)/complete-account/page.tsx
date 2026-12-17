import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getNicheNames } from "@/lib/niches";
import { GOOGLE_SIGNUP_COOKIE, openGoogleSignup } from "@/lib/google-signup";
import { CompleteAccountClient } from "./CompleteAccountClient";

export const metadata: Metadata = { title: "Finish your account · BrandGills" };

// Shown after "Continue with Google" to someone who has no account yet.
export default async function CompleteAccountPage() {
  const google = openGoogleSignup((await cookies()).get(GOOGLE_SIGNUP_COOKIE)?.value);
  if (!google) redirect("/login?google=expired");
  return <CompleteAccountClient email={google.email} name={google.name} picture={google.picture} niches={await getNicheNames()} />;
}
