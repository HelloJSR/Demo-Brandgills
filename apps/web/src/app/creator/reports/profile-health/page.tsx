import { getCurrentProfile } from "@/lib/auth/require-role";
import { getProfileHealth } from "@/lib/profile-health";
import { PageHeader } from "@/components/ui/PageHeader";
import { ProfileHealthCard } from "@/components/creator/ProfileHealthCard";

// Creator → Reports → Profile Health: its own page, apart from the earnings report.
export default async function CreatorProfileHealthPage() {
  const profile = await getCurrentProfile();
  const health = await getProfileHealth(profile.id, profile.username);
  return (
    <div>
      <PageHeader title="Profile Health" sub="See how complete and trusted your profile looks to brands — and what to fix first." />
      <ProfileHealthCard health={health} />
    </div>
  );
}
