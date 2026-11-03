import { getCurrentProfile } from "@/lib/auth/require-role";
import { LearnCourse } from "@/components/learn/LearnServer";

// One Learn course: all its videos.
export default async function CreatorLearnCoursePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <LearnCourse profile={await getCurrentProfile()} id={id} />;
}
