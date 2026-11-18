"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Icon, type IconName } from "@/components/icons/Icon";
import { LessonPlayer, type PlayerLesson } from "@/components/learn/LessonPlayer";
import { LessonHelpful } from "@/components/learn/LessonHelpful";
import { recordTutorialView } from "@/lib/tutorial-actions";
import { fmtTime, isTextGuide } from "@/lib/tutorials-shared";

export interface OutlineItem {
  id: string;
  title: string;
  duration_sec: number;
  done: boolean;
}

// One lesson on the Learn page: video, steps, transcript, "Try it now", the
// helpful question, and the rest of the course on the side.
export function LessonClient({
  lesson,
  base,
  course,
  outline,
  startAt,
  tryHref,
  tryLabel,
  defaultLang,
  allowDownload,
  askHelpful,
}: {
  lesson: PlayerLesson;
  base: string;
  course: { id: string; title: string; icon: IconName };
  outline: OutlineItem[];
  startAt: number;
  tryHref: string | null;
  tryLabel: string | null;
  defaultLang: string;
  allowDownload: boolean;
  askHelpful: boolean;
}) {
  const [doneIds, setDoneIds] = useState(() => new Set(outline.filter((o) => o.done).map((o) => o.id)));
  const i = outline.findIndex((o) => o.id === lesson.id);
  const next = outline[i + 1];
  const isDone = doneIds.has(lesson.id);

  useEffect(() => {
    void recordTutorialView(lesson.id, "learn");
  }, [lesson.id]);

  return (
    <div className="ln-page">
      <nav className="ln-crumbs" aria-label="Breadcrumb">
        <Link href={`${base}/learn`}>Learn</Link>
        <Icon name="chevronRight" size={13} />
        <Link href={`${base}/learn/course/${course.id}`}>{course.title}</Link>
      </nav>
      <div className="ln-grid">
        <div className="card ln-main">
          <LessonPlayer
            key={lesson.id}
            lesson={lesson}
            startAt={startAt}
            done={isDone}
            defaultLang={defaultLang}
            allowDownload={allowDownload}
            onDone={() => setDoneIds((p) => new Set(p).add(lesson.id))}
            head={
              <div className="ln-head">
                <div>
                  <span className="ln-eyebrow">{course.title}</span>
                  <h1>{lesson.title}</h1>
                  <div className="ln-meta">
                    {isTextGuide(lesson) ? "Text guide" : fmtTime(lesson.duration_sec)} · {lesson.steps.length} step{lesson.steps.length === 1 ? "" : "s"}
                    {isDone && (
                      <span className="ln-chip ok">
                        <Icon name="check" size={11} /> Done
                      </span>
                    )}
                  </div>
                </div>
                {tryHref && (
                  <Link href={tryHref} className="btn btn-gold">
                    Try it now — open {tryLabel} <Icon name="arrowRight" size={14} />
                  </Link>
                )}
              </div>
            }
            steps={
              <>
                <h4>Step by step</h4>
                <ol className="ln-steps">
                  {lesson.steps.map((s, k) => (
                    <li key={k}>
                      <div>
                        <b>{s[0]}</b>
                        <span>{s[1]}</span>
                      </div>
                    </li>
                  ))}
                </ol>
              </>
            }
          />
          {askHelpful && <LessonHelpful key={`helpful:${lesson.id}`} lessonId={lesson.id} />}
        </div>
        <aside className="card ln-outline">
          <span className="ln-oi-h">
            <Icon name={course.icon} size={16} />
            <b>{course.title}</b>
          </span>
          <small>
            {outline.length} item{outline.length === 1 ? "" : "s"} in this guide
          </small>
          {outline.map((o, k) => (
            <Link key={o.id} href={`${base}/learn/${o.id}`} className={`ln-oi${o.id === lesson.id ? " on" : ""}${doneIds.has(o.id) ? " done" : ""}`}>
              <span className="st">{doneIds.has(o.id) ? <Icon name="check" size={12} /> : k + 1}</span>
              <span className="nm">{o.title}</span>
              <small>{o.duration_sec ? fmtTime(o.duration_sec) : "Guide"}</small>
            </Link>
          ))}
          {next && (
            <Link href={`${base}/learn/${next.id}`} className="ln-next">
              <small>Up next</small>
              <b>{next.title}</b> · {next.duration_sec ? fmtTime(next.duration_sec) : "Guide"}
            </Link>
          )}
        </aside>
      </div>
    </div>
  );
}
