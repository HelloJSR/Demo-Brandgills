import { getCurrentProfile } from "@/lib/auth/require-role";
import { PageHeader } from "@/components/ui/PageHeader";
import { MembershipRequired } from "@/components/brand/MembershipRequired";
import { planUsage } from "@/lib/plan-limits";

// Creator → Membership: pick a plan (or renew), and see how much of it is used.
// Until a plan is active this is where every locked section sends the creator.
export default async function CreatorMembershipPage() {
  const profile = await getCurrentProfile();
  const usage = await planUsage(profile.id);
  return (
    <div className="form-page-centered">
      <PageHeader title="Membership" sub="Your plan decides what you can use on BrandGills." />
      <MembershipRequired profile={profile} usage={usage} />
    </div>
  );
}
