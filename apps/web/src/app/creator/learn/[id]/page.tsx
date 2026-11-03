import { getCurrentProfile } from "@/lib/auth/require-role";
import { LearnLesson } from "@/components/learn/LearnServer";

export default async function CreatorLearnLessonPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <LearnLesson profile={await getCurrentProfile()} id={id} />;
}
