import { notFound } from "next/navigation";
import { EmptyState } from "@/components/ui/EmptyState";
import { WatchHow } from "@/components/learn/WatchHow";
import { LessonClient } from "@/components/learn/LessonClient";
import { LearnRich } from "@/components/learn/LearnRich";
import { HowToUseLinks, HowToUseSections, type HowToUseFaq } from "@/components/learn/HowToUseExtras";
import { HOW_TO_USE_INTRO } from "@/lib/how-to-use";
import { createAdminClient } from "@/lib/supabase/admin";
import { getLearnData, getWatchHelp, portalPages } from "@/lib/tutorials";
import { isAgencyPortal } from "@/lib/portal";
import { nowMs } from "@/lib/format";
import type { Profile } from "@brandgills/shared";
import "@/app/tutorials.css";

// Server parts of the tutorials in the portals: the "Watch how" button for
// every page (mounted by the portal layout), the Learn page and one lesson.

/** "/brand" (or "/agency" for agencies), "/creator", "/sales". */
async function portalBase(profile: Profile): Promise<string> {
  if (profile.account_type === "brand") return (await isAgencyPortal()) ? "/agency" : "/brand";
  return `/${profile.account_type}`;
}
/** A stored "/brand/…" path as a link in this viewer's portal. */
const linkFor = (base: string, path: string) => (base === "/agency" ? path.replace(/^\/brand/, "/agency") : path);

export async function WatchHowMount({ profile }: { profile: Profile }) {
  const help = await getWatchHelp(profile).catch(() => null);
  if (!help || !Object.keys(help.map).length) return null;
  return <WatchHow map={help.map} panel={help.panel} base={await portalBase(profile)} tips={help.tips} tipsOff={help.tipsOff} helpful={help.helpful} lang={help.lang} />;
}
/** Published FAQs (Admin → Website Content → FAQs) for the How to Use page. */
async function howToUseFaqs(): Promise<HowToUseFaq[]> {
  const { data } = await createAdminClient().from("cms_entries").select("id, title, body").eq("type", "faq").eq("published", true).order("sort_order").limit(30);
  return (data ?? []) as HowToUseFaq[];
}

/** The How to Use home (courseId null) or one course — the same page, with the video window. */
async function LearnView({ profile, courseId }: { profile: Profile; courseId: string | null }) {
  const data = await getLearnData(profile);
  if (!data || !data.settings.panels[data.panel].learn) notFound();
  const base = await portalBase(profile);
  if (courseId && !data.courses.some((c) => c.id === courseId)) notFound();
  const panel = data.panel === "creator" || data.panel === "sales" ? data.panel : "brand";
  const faqs = courseId ? [] : await howToUseFaqs();
  if (!data.courses.length)
    return (
      <div className="lr-page">
        <section className="lr-hero htu-hero">
          <div className="lr-hero-l">
            <span className="lr-eyebrow">How to Use</span>
            <h2>Welcome{profile.full_name ? `, ${(profile.business_name || profile.full_name).split(" ")[0]}` : ""} 👋</h2>
            <p>{HOW_TO_USE_INTRO}</p>
          </div>
        </section>
        <HowToUseLinks base={base} />
        <div id="htu-videos">
          <EmptyState icon="video" title="Video tutorials are on their way" desc="Short how-to videos for this portal will show up here soon. Start with the steps below." />
        </div>
        <HowToUseSections base={base} panel={panel} faqs={faqs} />
      </div>
    );
  const pages = portalPages(data.panel);
  const tryLinks = Object.fromEntries(
    data.courses.flatMap((c) => c.lessons).filter((l) => l.try_path).map((l) => [l.id, { href: linkFor(base, l.try_path!), label: pages.find((p) => p.path === l.try_path)?.label ?? "the page" }]),
  );
  // The intro video from Admin → Tutorials → Settings comes first on the home page.
  const intro = data.settings.panels[data.panel].intro;
  const courses = intro ? data.courses.map((c) => ({ ...c, lessons: [...c.lessons].sort((a, b) => (a.id === intro ? -1 : b.id === intro ? 1 : 0)) })) : data.courses;
  return (
    <LearnRich
      courses={courses}
      progress={data.progress}
      base={base}
      name={profile.business_name || profile.full_name || profile.username || ""}
      courseId={courseId}
      tryLinks={tryLinks}
      defaultLang={data.settings.lang}
      allowDownload={data.settings.download}
      askHelpful={data.settings.helpful}
      now={nowMs()}
      quickLinks={courseId ? undefined : <HowToUseLinks base={base} />}
      below={courseId ? undefined : <HowToUseSections base={base} panel={panel} faqs={faqs} />}
    />
  );
}

export async function LearnHome({ profile }: { profile: Profile }) {
  return <LearnView profile={profile} courseId={null} />;
}

export async function LearnCourse({ profile, id }: { profile: Profile; id: string }) {
  return <LearnView profile={profile} courseId={id} />;
}

export async function LearnLesson({ profile, id }: { profile: Profile; id: string }) {
  const data = await getLearnData(profile);
  if (!data || !data.settings.panels[data.panel].learn) notFound();
  const course = data.courses.find((c) => c.lessons.some((l) => l.id === id));
  const lesson = course?.lessons.find((l) => l.id === id);
  if (!course || !lesson) notFound();
  const base = await portalBase(profile);
  const tryLabel = lesson.try_path ? (portalPages(data.panel).find((p) => p.path === lesson.try_path)?.label ?? "the page") : null;
  return (
    <LessonClient
      lesson={lesson}
      base={base}
      course={{ id: course.id, title: course.title, icon: course.icon }}
      outline={course.lessons.map((l) => ({ id: l.id, title: l.title, duration_sec: l.duration_sec, done: !!data.progress[l.id]?.done }))}
      startAt={data.progress[lesson.id]?.pos ?? 0}
      tryHref={lesson.try_path ? linkFor(base, lesson.try_path) : null}
      tryLabel={tryLabel}
      defaultLang={data.settings.lang}
      allowDownload={data.settings.download}
      askHelpful={data.settings.helpful}
    />
  );
}
