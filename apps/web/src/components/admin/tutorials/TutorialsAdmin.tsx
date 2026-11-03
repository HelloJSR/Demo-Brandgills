"use client";

import "@/app/tutorials.css";
import { useState } from "react";
import { Icon, type IconName } from "@/components/icons/Icon";
import type { HistoryEntry } from "@/components/admin/TrialPanels";
import type { TutorialPanel, TutorialSettings } from "@/lib/tutorials-shared";
import { ConfirmHost, SideDrawer, ToastHost, type AdminLessonRow, type Course, type FeedbackRow, type Pages, type TutorialAnalytics } from "./ui";
import { LessonsTab } from "./LessonsTab";
import { CourseModal, CoursesTab } from "./CoursesTab";
import { AnalyticsTab, FeedbackTab, PagesTab, SettingsTab } from "./OtherTabs";
import { LessonEditor } from "./LessonEditor";
import { TutorialPreview } from "./TutorialPreview";

const TABS: [string, string, IconName][] = [
  ["lessons", "Lessons", "video"],
  ["courses", "Courses", "grid"],
  ["pages", "“Watch how” pages", "link"],
  ["feedback", "Feedback", "chat"],
  ["analytics", "Analytics", "reports"],
  ["settings", "Settings", "settings"],
];

// Admin → Content & Support → Tutorials.
export function TutorialsAdmin(props: {
  initialTab: string;
  courses: Course[];
  lessons: AdminLessonRow[];
  feedback: FeedbackRow[];
  analytics: TutorialAnalytics;
  settings: TutorialSettings;
  pages: Pages;
  history: HistoryEntry[];
  canEdit: boolean;
  isSuper: boolean;
  missingTables: boolean;
  now: number;
}) {
  return (
    <ToastHost>
      <ConfirmHost>
        <Inner {...props} />
      </ConfirmHost>
    </ToastHost>
  );
}

function Inner({ initialTab, courses, lessons, feedback, analytics, settings, pages, history, canEdit, isSuper, missingTables, now }: Parameters<typeof TutorialsAdmin>[0]) {
  const [tab, setTab] = useState(TABS.some((t) => t[0] === initialTab) ? initialTab : "lessons");
  const [editing, setEditing] = useState<{ id: string | null; courseId?: string } | null>(null);
  const [courseEdit, setCourseEdit] = useState<{ course: Course | null; panel: TutorialPanel } | null>(null);
  const [preview, setPreview] = useState<{ lesson: AdminLessonRow | null; panel: TutorialPanel } | null>(null);
  const [hist, setHist] = useState(false);
  const [courseFilter, setCourseFilter] = useState<{ id: string; n: number } | null>(null);
  const openFb = feedback.filter((f) => !f.fixed).length;
  const pageLabel = (path: string) => Object.values(pages).flat().find((p) => p.path === path)?.label ?? path;
  const editLesson = editing?.id ? lessons.find((l) => l.id === editing.id) ?? null : null;
  const goTab = (t: string) => {
    setTab(t);
    const u = new URL(window.location.href);
    u.searchParams.set("tab", t);
    window.history.replaceState(null, "", u.toString());
  };

  if (missingTables)
    return (
      <div className="tu-page">
        <div className="card tu-empty big">
          <Icon name="warning" size={22} />
          <b>Run the Tutorials database update first</b>
          Open Supabase → SQL editor and run <code>supabase/migrations/0079_tutorials.sql</code>. Then refresh this page.
        </div>
      </div>
    );

  return (
    <div className="tu-page">
      <div className="tu-ph">
        <div>
          <h1>Tutorials</h1>
          <p>
            Videos and how-to guides for Brands, Agencies, Creators and the Sales team. They show on each portal&apos;s <b>Learn</b> page and behind the <b>▶ Watch how</b> button on the pages you choose.
          </p>
        </div>
        <div className="tu-acts">
          <button type="button" className="btn btn-secondary" onClick={() => setHist(true)}>
            <Icon name="clock" size={14} /> History
          </button>
          <button type="button" className="btn btn-secondary" onClick={() => setPreview({ lesson: null, panel: "brand" })}>
            <Icon name="eye" size={14} /> Preview Learn page
          </button>
          {canEdit && (
            <button type="button" className="btn btn-gold" onClick={() => setEditing({ id: null })} disabled={!courses.length} title={courses.length ? undefined : "Create a course first"}>
              <Icon name="plus" size={14} /> New lesson
            </button>
          )}
        </div>
      </div>

      {!canEdit && (
        <div className="tu-note">
          <Icon name="lock" size={15} /> You can see tutorials and their numbers. Editing is switched off for your admin role (Settings → Who can edit tutorials).
        </div>
      )}

      <div className="tu-tabs" role="tablist">
        {TABS.map(([k, t, i]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? "on" : ""} onClick={() => goTab(k)}>
            <Icon name={i} size={15} />
            {t}
            {k === "lessons" && <span className="cnt">{lessons.length}</span>}
            {k === "courses" && <span className="cnt">{courses.length}</span>}
            {k === "feedback" && openFb > 0 && <span className="cnt hot">{openFb}</span>}
          </button>
        ))}
      </div>

      {tab === "lessons" && (
        <LessonsTab
          key={courseFilter ? `${courseFilter.id}:${courseFilter.n}` : "all"}
          courses={courses}
          lessons={lessons}
          canEdit={canEdit}
          now={now}
          onEdit={(id) => setEditing({ id })}
          onNew={(courseId) => setEditing({ id: null, courseId })}
          onPreview={(l) => setPreview({ lesson: l, panel: l.audience[0] ?? "brand" })}
          onEditCourse={(c) => setCourseEdit({ course: c, panel: c.panel })}
          onFeedback={() => goTab("feedback")}
          pageLabel={pageLabel}
          initialCourse={courseFilter?.id}
        />
      )}
      {tab === "courses" && <CoursesTab courses={courses} lessons={lessons} canEdit={canEdit} onEdit={(c, p) => setCourseEdit({ course: c, panel: c?.panel ?? p ?? "brand" })} onGoto={(id) => { setCourseFilter({ id, n: Date.now() }); goTab("lessons"); }} />}
      {tab === "pages" && <PagesTab lessons={lessons} pages={pages} settings={settings} canEdit={canEdit} />}
      {tab === "feedback" && <FeedbackTab feedback={feedback} lessons={lessons} canEdit={canEdit} onEdit={(id) => setEditing({ id })} />}
      {tab === "analytics" && <AnalyticsTab a={analytics} lessons={lessons} onEdit={(id) => setEditing({ id })} />}
      {tab === "settings" && <SettingsTab settings={settings} lessons={lessons} canEdit={canEdit} isSuper={isSuper} />}

      {editing && canEdit && (
        <LessonEditor
          key={editing.id ?? `new:${editing.courseId ?? ""}`}
          lesson={editLesson}
          courseId={editing.courseId ?? (courseFilter?.id)}
          courses={courses}
          lessons={lessons}
          pages={pages}
          feedback={feedback}
          now={now}
          onClose={() => setEditing(null)}
          onPreview={(l, p) => setPreview({ lesson: l, panel: p })}
        />
      )}
      {courseEdit && <CourseModal course={courseEdit.course} panel={courseEdit.panel} onClose={() => setCourseEdit(null)} />}
      {preview && <TutorialPreview lesson={preview.lesson} panel={preview.panel} courses={courses} lessons={lessons} settings={settings} pages={pages} onClose={() => setPreview(null)} />}
      <SideDrawer open={hist} onClose={() => setHist(false)} eyebrow="History" title="Every change to tutorials">
        {history.length === 0 ? (
          <p className="tu-muted">No changes yet.</p>
        ) : (
          <div className="tu-hist">
            {history.map((h) => (
              <div key={h.id} className="tu-hrow">
                <span className="av">{h.who.slice(0, 2).toUpperCase()}</span>
                <div>
                  {h.what}
                  <small>
                    {h.who} · {h.when}
                  </small>
                </div>
              </div>
            ))}
          </div>
        )}
      </SideDrawer>
    </div>
  );
}
