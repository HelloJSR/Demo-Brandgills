"use client";

import { useEffect, useState } from "react";
import { Icon, type IconName } from "@/components/icons/Icon";
import { LessonPlayer } from "@/components/learn/LessonPlayer";
import { FILTER_OPTIONS, PANEL_LABEL, PANEL_PLURAL, TUTORIAL_PANELS, coursePanels, fmtTime, type TutorialPanel, type TutorialSettings } from "@/lib/tutorials-shared";
import type { AdminLessonRow, Course, Pages } from "./ui";

// Admin preview: what a Brand / Agency / Creator / Sales user sees — the
// lesson, their Learn page, or the page with the "Watch how" button.
export function TutorialPreview({ lesson, panel: panel0, courses, lessons, settings, pages, onClose }: { lesson: AdminLessonRow | null; panel: TutorialPanel; courses: Course[]; lessons: AdminLessonRow[]; settings: TutorialSettings; pages: Pages; onClose: () => void }) {
  const [panel, setPanel] = useState(panel0);
  const [mode, setMode] = useState<"lesson" | "home" | "page">(lesson ? "lesson" : "home");
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  const ps = settings.panels[panel];
  const sees = !lesson || lesson.audience.includes(panel);
  const chips = lesson ? (Object.entries(lesson.filters) as [keyof typeof FILTER_OPTIONS, string][]).filter(([, v]) => v !== "all").map(([k, v]) => (FILTER_OPTIONS[k].opts as Record<string, string>)[v] ?? v) : [];
  const pageLabel = (path: string) => pages[panel].find((p) => p.path === path)?.label ?? path;
  const live = (l: AdminLessonRow) => l.status !== "draft" && l.audience.includes(panel);
  const own = (c: Course) => (coursePanels(c.panel).includes(panel) ? 0 : 1);
  const visibleCourses = courses.filter((c) => c.visible).sort((a, b) => own(a) - own(b)).map((c) => ({ c, ls: lessons.filter((l) => l.course_id === c.id && live(l)) })).filter((x) => x.ls.length);
  const intro = lessons.find((l) => l.id === ps.intro && live(l)) ?? visibleCourses[0]?.ls[0];

  let body;
  if (!ps.learn) body = <div className="tu-note warn"><Icon name="warning" size={15} /> The Learn page is switched off for {PANEL_PLURAL[panel]} (Settings tab) — they don&apos;t see any of this.</div>;
  else if (!sees && lesson) body = <div className="tu-note warn"><Icon name="info" size={15} /> {PANEL_PLURAL[panel]} won&apos;t see this lesson — it&apos;s only for {lesson.audience.map((a) => PANEL_PLURAL[a]).join(", ")}.</div>;
  else if (mode === "home")
    body = (
      <>
        {ps.banner && intro && (
          <div className="card ln-hero pv">
            <div>
              <span className="ln-eyebrow">Start here</span>
              <h2>Welcome to BrandGills</h2>
              <p>Most lessons take under 3 minutes. Watch, then press “Try it now” to do it yourself.</p>
            </div>
            <span className="ln-thumb">
              {intro.thumbnail_url ? <img src={intro.thumbnail_url} alt="" /> : <span className="ln-thumb-art" />}
              <span className="ln-thumb-t"><small>Intro · {fmtTime(intro.duration_sec)}</small>{intro.title}</span>
              <span className="ln-play"><Icon name="play" size={18} /></span>
            </span>
          </div>
        )}
        <div className="ln-sec-h"><h3>Guides</h3><span>{visibleCourses.length} guide{visibleCourses.length === 1 ? "" : "s"}</span></div>
        {visibleCourses.length ? (
          <div className="ln-courses">
            {visibleCourses.map(({ c, ls }) => (
              <div key={c.id} className="card ln-course">
                <span className="ci"><Icon name={c.icon as IconName} size={18} /></span>
                <span className="ttl"><b>{c.title}</b></span>
                <p>{c.blurb}</p>
                <span className="foot"><span>{ls.length} lesson{ls.length === 1 ? "" : "s"}</span></span>
              </div>
            ))}
          </div>
        ) : (
          <div className="card tu-empty"><b>Nothing to show yet</b>Publish a lesson for {PANEL_PLURAL[panel]} and it appears here.</div>
        )}
      </>
    );
  else if (mode === "page" && lesson)
    body = (
      <div className="card tu-pv-page">
        <div className="tu-row">
          <h2>{pageLabel(lesson.watch_paths[0])}</h2>
          <span className="tu-pill gold">The ▶ Watch how button sits in the bottom-right corner of this page</span>
        </div>
        <div className="tu-pv-sk"><i /><i className="tall" /><i /></div>
        <button type="button" className="wh-btn static" onClick={() => setMode("lesson")}>
          <span className="pi"><Icon name="play" size={11} /></span>Watch how <small>· {fmtTime(lesson.duration_sec)}</small>
        </button>
      </div>
    );
  else if (lesson)
    body = (
      <div className="card ln-main">
        <LessonPlayer
          key={`${lesson.id}:${lesson.video_url}:${panel}`}
          lesson={lesson}
          track={false}
          defaultLang={settings.lang}
          allowDownload={settings.download}
          head={
            <div className="ln-head">
              <div>
                <span className="ln-eyebrow">{courses.find((c) => c.id === lesson.course_id)?.title ?? "Guide"}</span>
                <h1>{lesson.title}</h1>
                <div className="ln-meta">{fmtTime(lesson.duration_sec)} · {lesson.steps.length} steps</div>
              </div>
              {lesson.try_path && <span className="btn btn-gold">Try it now — open {pageLabel(lesson.try_path)} <Icon name="arrowRight" size={14} /></span>}
            </div>
          }
          steps={
            <>
              <h4>Do it in {lesson.steps.length} steps</h4>
              <ol className="ln-steps">{lesson.steps.map((s, k) => <li key={k}><div><b>{s[0]}</b><span>{s[1]}</span></div></li>)}</ol>
            </>
          }
        />
        {settings.helpful && <div className="lh"><span className="lh-q">Was this lesson helpful?</span><span className="lh-rate">👍 Yes</span><span className="lh-rate">👎 No</span></div>}
      </div>
    );

  return (
    <div className="tu-pv" role="dialog" aria-modal="true" aria-label="Preview">
      <div className="tu-pv-bar">
        <Icon name="eye" size={15} />
        <span>
          <b>Preview</b> — as {panel === "agency" ? "an" : "a"} {PANEL_LABEL[panel]}. Only you can see this.
        </span>
        <span className="tu-sp" />
        <div className="tu-seg">
          {TUTORIAL_PANELS.map((p) => (
            <button key={p} type="button" className={panel === p ? "on" : ""} onClick={() => setPanel(p)}>
              {PANEL_LABEL[p]}
            </button>
          ))}
        </div>
        {lesson && (
          <div className="tu-seg">
            <button type="button" className={mode === "lesson" ? "on" : ""} onClick={() => setMode("lesson")}>Lesson</button>
            <button type="button" className={mode === "home" ? "on" : ""} onClick={() => setMode("home")}>Learn page</button>
            {lesson.watch_paths.length > 0 && <button type="button" className={mode === "page" ? "on" : ""} onClick={() => setMode("page")}>On {pageLabel(lesson.watch_paths[0])}</button>}
          </div>
        )}
        <button type="button" className="btn btn-sm tu-pv-close" onClick={onClose}>Close preview</button>
      </div>
      <div className="tu-pv-body">
        <div className="tu-pv-in">
          {lesson && lesson.status === "draft" && <div className="tu-note gold"><Icon name="info" size={15} /> This lesson is a draft — users don&apos;t see it yet.</div>}
          {chips.length > 0 && sees && <div className="tu-note gold"><Icon name="filter" size={15} /> Only shown to people who match: {chips.join(" · ")}</div>}
          {body}
        </div>
      </div>
    </div>
  );
}
