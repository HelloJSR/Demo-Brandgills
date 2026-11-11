import { LearnRich, type RichCourse } from "@/components/learn/LearnRich";
import { nowMs } from "@/lib/format";
import { courses, lessons } from "../zz-tutorials-mock/sample";

// LOCAL PREVIEW ONLY (never commit): the Learn page with sample videos.
export default async function ZzLearnRichMock({ searchParams }: { searchParams: Promise<{ course?: string }> }) {
  const sp = await searchParams;
  const today = new Date().toISOString();
  const rich: RichCourse[] = courses.slice(0, 3).map((c) => ({ ...c, lessons: lessons.filter((l) => l.course_id === c.id).map((l, i) => ({ ...l, updated_at: i % 2 ? "2026-10-20T10:00:00Z" : today, thumbnail_url: i === 0 ? l.thumbnail_url : null })) }));
  rich[1].lessons.push(...lessons.slice(0, 2).map((l, i) => ({ ...l, id: `b1000000-0000-4000-8000-00000000000${i}`, course_id: rich[1].id, title: i ? "How to find creators with Discovery" : "How to invite a creator", thumbnail_url: null, updated_at: today })));
  return (
    <div style={{ padding: 24 }}>
      <LearnRich
        courses={rich}
        progress={{ [lessons[0].id]: { pos: 0, done: true }, [lessons[2].id]: { pos: 50, done: false } }}
        base="/zz-learn-rich-mock?x="
        name="Noor Café"
        courseId={sp.course ?? null}
        tryLinks={{ [lessons[2].id]: { href: "/brand/campaigns", label: "Create Campaign" } }}
        defaultLang="en"
        allowDownload
        askHelpful
        now={nowMs()}
      />
    </div>
  );
}
