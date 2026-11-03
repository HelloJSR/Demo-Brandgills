import { getCurrentProfile } from "@/lib/auth/require-role";
import { LearnHome } from "@/components/learn/LearnServer";

// Learn — short how-to videos for this portal (Admin → Tutorials).
export default async function CreatorLearnPage() {
  return <LearnHome profile={await getCurrentProfile()} />;
}
