import { getCurrentProfile } from "@/lib/auth/require-role";
import { BillingPage } from "@/components/billing/BillingPage";

export default async function CreatorBillingPage() {
  const profile = await getCurrentProfile();
  return <BillingPage profile={profile} portal="creator" />;
}
