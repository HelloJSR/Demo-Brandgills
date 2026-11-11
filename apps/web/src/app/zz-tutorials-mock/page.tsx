import { TutorialsAdmin } from "@/components/admin/tutorials/TutorialsAdmin";
import { portalPages } from "@/lib/tutorials";
import { nowMs } from "@/lib/format";
import { TUTORIAL_PANELS, type TutorialPanel } from "@/lib/tutorials-shared";
import { analytics, courses, feedback, lessons, settings } from "./sample";

// LOCAL PREVIEW ONLY (never commit): Admin → Tutorials with sample data.
export default function ZzTutorialsMock() {
  const pages = Object.fromEntries(TUTORIAL_PANELS.map((p) => [p, portalPages(p)])) as Record<TutorialPanel, { path: string; label: string }[]>;
  return (
    <div style={{ padding: 24 }}>
      <TutorialsAdmin initialTab="lessons" courses={courses} lessons={lessons} feedback={feedback} analytics={analytics} settings={settings} pages={pages} history={[{ id: "1", who: "Harshit", when: "Today, 11:20", what: "Published lessons (2)" }]} canEdit isSuper missingTables={false} now={nowMs()} />
    </div>
  );
}
