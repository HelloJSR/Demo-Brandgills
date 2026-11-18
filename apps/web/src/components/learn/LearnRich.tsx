"use client";

import "@/app/tutorials.css";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Icon, type IconName } from "@/components/icons/Icon";
import { HOW_TO_USE_INTRO } from "@/lib/how-to-use";
import { LessonPlayer } from "@/components/learn/LessonPlayer";
import { LessonHelpful } from "@/components/learn/LessonHelpful";
import { recordTutorialView } from "@/lib/tutorial-actions";
import { fmtTime, isTextGuide, type TutorialCourse, type TutorialLesson } from "@/lib/tutorials-shared";

export type RichCourse = TutorialCourse & { lessons: TutorialLesson[] };
type Progress = Record<string, { pos: number; done: boolean }>;

/** One solid colour per course (top line of its thumbnails and cover). */
const TINTS = ["#d9a856", "#e08a4a", "#b9a06a", "#f2c14e", "#a8865a", "#c7924a"];
const WEEK = 7 * 86_400_000;

const blurbOf = (l: TutorialLesson) => {
  const labels = l.steps.map((s) => s[0]).filter(Boolean).map((t) => (/^[A-Z][a-z]/.test(t) ? t.charAt(0).toLowerCase() + t.slice(1) : t));
  if (!labels.length) return "";
  const list = labels.length > 1 ? `${labels.slice(0, -1).join(", ")} and ${labels[labels.length - 1]}` : labels[0];
  return `In this video, you'll learn how to ${list}.`;
};
const dateOf = (iso: string | null | undefined) => {
  const d = iso ? new Date(iso) : null;
  return d && !Number.isNaN(d.getTime()) ? d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }) : "";
};
const shortTitle = (t: string) => t.replace(/^how to /i, "");

/** The video thumbnail: the real picture when the video has one, otherwise a designed card. */
function Thumb({ l, tint, children }: { l: TutorialLesson; tint: string; children?: React.ReactNode }) {
  return (
    <span className="lr-th" style={{ ["--tint" as string]: tint }}>
      {l.thumbnail_url ? (
        // eslint-disable-next-line @next/next/no-img-element -- thumbnails come from YouTube / Vimeo / Loom
        <img src={l.thumbnail_url} alt="" loading="lazy" />
      ) : (
        <>
          <span className="tx">
            <span className="tt">{shortTitle(l.title)}</span>
            {l.steps[0]?.[0] && <span className="st">{l.steps[0][0]}</span>}
          </span>
          <span className="scr" />
        </>
      )}
      <span className="logo">BrandGills</span>
      {children}
    </span>
  );
}

// The Learn pages of every portal: home (welcome, continue watching, search,
// courses, new videos) or one course (all its videos), and a video window
// that opens on top of the page with the player, steps and the course list.
export function LearnRich({
  courses,
  progress: initialProgress,
  base,
  name,
  courseId,
  tryLinks,
  defaultLang,
  allowDownload,
  askHelpful,
  now,
  quickLinks,
  below,
}: {
  courses: RichCourse[];
  progress: Progress;
  base: string;
  name: string;
  /** null = the Learn home. */
  courseId: string | null;
  /** lesson id → the "Try it now" link and its page name. */
  tryLinks: Record<string, { href: string; label: string }>;
  defaultLang: string;
  allowDownload: boolean;
  askHelpful: boolean;
  now: number;
  /** How to Use: the quick links under the header, and Getting Started / FAQs / Support below the videos (home only). */
  quickLinks?: React.ReactNode;
  below?: React.ReactNode;
}) {
  const [progress, setProgress] = useState(initialProgress);
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState("all");
  const [open, setOpen] = useState<string | null>(null);

  const tint = useMemo(() => Object.fromEntries(courses.map((c, i) => [c.id, TINTS[i % TINTS.length]])), [courses]);
  const all = useMemo(() => courses.flatMap((c) => c.lessons), [courses]);
  const courseOf = (id: string) => courses.find((c) => c.lessons.some((l) => l.id === id))!;
  const st = (l: TutorialLesson) => (progress[l.id]?.done ? "done" : progress[l.id]?.pos ? "prog" : "new");
  const isNew = (l: TutorialLesson) => now - new Date(l.publish_at ?? l.updated_at).getTime() < WEEK;
  const courseState = (c: RichCourse) => {
    const d = c.lessons.filter((l) => st(l) === "done").length;
    return d === c.lessons.length ? "done" : c.lessons.some((l) => st(l) !== "new") ? "prog" : "new";
  };

  const openLesson = open ? all.find((l) => l.id === open) ?? null : null;
  useEffect(() => {
    if (!open) return;
    void recordTutorialView(open, "learn");
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(null);
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [open]);

  const videoCard = (l: TutorialLesson, i: number) => {
    const c = courseOf(l.id), s = st(l), p = progress[l.id];
    return (
      <button key={l.id} type="button" className="lr-vcard" style={{ animationDelay: `${Math.min(i, 8) * 40}ms` }} onClick={() => setOpen(l.id)}>
        <span className="lr-vthumb">
          <Thumb l={l} tint={tint[c.id]}>
            <span className="lr-play">
              <Icon name="play" size={20} />
            </span>
            <span className="lr-watch">{s === "done" ? (isTextGuide(l) ? "Read again" : "Watch again") : s === "prog" ? "Continue" : isTextGuide(l) ? "Read guide" : "Watch now"}</span>
            <span className="lr-dur">{isTextGuide(l) ? "Guide" : fmtTime(l.duration_sec)}</span>
            {s === "done" ? (
              <span className="lr-badge done">
                <Icon name="check" size={12} /> Done
              </span>
            ) : isNew(l) ? (
              <span className="lr-badge new">NEW</span>
            ) : null}
            {s === "prog" && (
              <span className="lr-seen">
                <i style={{ width: `${l.duration_sec ? Math.min(100, (p.pos / l.duration_sec) * 100) : 0}%` }} />
              </span>
            )}
          </Thumb>
        </span>
        <span className="lr-vbody">
          <span className="r1">
            <b>
              {l.title}
              {/^how to /i.test(l.title) && !l.title.endsWith("?") ? "?" : ""}
            </b>
            {dateOf(l.publish_at ?? l.updated_at) && <small>{dateOf(l.publish_at ?? l.updated_at)}</small>}
          </span>
          <span className="desc">{blurbOf(l)}</span>
          <span className="tags">
            <span>{c.title}</span>
            <span>
              {l.steps.length} step{l.steps.length === 1 ? "" : "s"}
            </span>
          </span>
        </span>
      </button>
    );
  };

  /* ---------------- course page ---------------- */
  let body: React.ReactNode;
  const course = courseId ? courses.find((c) => c.id === courseId) ?? null : null;
  if (courseId && course) {
    const vs = course.lessons;
    const d = vs.filter((l) => st(l) === "done").length;
    const mins = Math.max(1, Math.round(vs.reduce((n, l) => n + l.duration_sec, 0) / 60));
    const next = vs.find((l) => st(l) === "prog") ?? vs.find((l) => st(l) === "new") ?? vs[0];
    const list = vs.filter((l) => filter === "all" || st(l) === filter);
    const count = (f: string) => vs.filter((l) => st(l) === f).length;
    body = (
      <>
        <nav className="lr-crumb" aria-label="Breadcrumb">
          <Link href={`${base}/learn`}>How to Use</Link>
          <Icon name="chevronRight" size={13} />
          <b>{course.title}</b>
        </nav>
        <section className="lr-chead" style={{ ["--tint" as string]: tint[course.id] }}>
          <span className="big">
            <Icon name={course.icon as IconName} size={30} />
          </span>
          <div>
            <span className="lr-eyebrow">Guide</span>
            <h2>{course.title}</h2>
            {course.blurb && <p>{course.blurb}</p>}
            <div className="facts">
              <span>
                <Icon name="video" size={14} /> {vs.length} video{vs.length === 1 ? "" : "s"}
              </span>
              <span>
                <Icon name="clock" size={14} /> {mins} min total
              </span>
              <span>
                <Icon name="check" size={14} /> {d} done
              </span>
            </div>
          </div>
          <div className="side">
            <span className="lr-ring" style={{ ["--p" as string]: `${(d / vs.length) * 100}%` }}>
              <b>
                {Math.round((d / vs.length) * 100)}%<small>complete</small>
              </b>
            </span>
            <button type="button" className="btn btn-gold" onClick={() => setOpen(next.id)}>
              <Icon name="play" size={13} /> {d === vs.length ? "Watch again" : d || progress[next.id]?.pos ? "Continue" : "Start guide"}
            </button>
          </div>
        </section>
        <div className="lr-bar">
          <h3>All videos in this guide</h3>
          <span className="lr-sp" />
          <div className="lr-chips">
            {[["all", "All", vs.length], ["new", "Not started", count("new")], ["prog", "In progress", count("prog")], ["done", "Done", d]].map(([k, n, c]) => (
              <button key={k} type="button" className={filter === k ? "on" : ""} onClick={() => setFilter(String(k))}>
                {n} <small>{c}</small>
              </button>
            ))}
          </div>
        </div>
        {list.length ? (
          <div className="lr-vgrid">
            {list.map((l, i) => videoCard(l, i))}
          </div>
        ) : (
          <div className="lr-empty">
            <b>No videos here</b>Pick another filter.
          </div>
        )}
      </>
    );
  } else {
    /* ---------------- home ---------------- */
    const done = all.filter((l) => st(l) === "done");
    const mins = Math.round(done.reduce((n, l) => n + l.duration_sec, 0) / 60);
    const cont = all.find((l) => st(l) === "prog") ?? all.find((l) => st(l) === "new") ?? all[0];
    const ql = q.trim().toLowerCase();
    const results = ql ? all.filter((l) => [l.title, ...l.steps.flat()].join(" ").toLowerCase().includes(ql)) : null;
    const shown = courses.filter((c) => filter === "all" || courseState(c) === filter);
    const fresh = all.filter(isNew);
    const ccount = (f: string) => courses.filter((c) => courseState(c) === f).length;
    body = (
      <>
        <section className="lr-hero">
          <div className="lr-hero-l">
            <span className="lr-eyebrow">How to Use</span>
            <h2>Welcome back{name ? `, ${name}` : ""} 👋</h2>
            <p>{HOW_TO_USE_INTRO}</p>
            <div className="lr-stats">
              <div>
                <span className="ic">
                  <Icon name="video" size={16} />
                </span>
                <span>
                  <b>
                    {done.length}/{all.length}
                  </b>
                  <small>videos watched</small>
                </span>
              </div>
              <div>
                <span className="ic">
                  <Icon name="clock" size={16} />
                </span>
                <span>
                  <b>{mins} min</b>
                  <small>time learning</small>
                </span>
              </div>
              <div>
                <span className="ic">
                  <Icon name="star" size={16} />
                </span>
                <span>
                  <b>{ccount("done")}</b>
                  <small>guides completed</small>
                </span>
              </div>
            </div>
            {cont && (
              <div className="lr-row">
                <button type="button" className="btn btn-gold" onClick={() => setOpen(cont.id)}>
                  <Icon name="play" size={13} /> {progress[cont.id]?.pos ? "Continue watching" : "Start watching"}
                </button>
                <a href="#lr-courses" className="btn btn-secondary">
                  Browse all guides
                </a>
              </div>
            )}
          </div>
          {cont && (
            <button type="button" className="lr-cw" onClick={() => setOpen(cont.id)}>
              <Thumb l={cont} tint={tint[courseOf(cont.id).id]}>
                <span className="lr-play">
                  <Icon name="play" size={20} />
                </span>
              </Thumb>
              <span className="lbl">
                <i /> {progress[cont.id]?.pos ? "Continue watching" : "Up next"}
              </span>
              <span className="meta">
                <small>{courseOf(cont.id).title}</small>
                <b>{cont.title}</b>
                <span className="pbar">
                  <i style={{ width: `${progress[cont.id]?.pos && cont.duration_sec ? Math.min(100, (progress[cont.id].pos / cont.duration_sec) * 100) : 0}%` }} />
                </span>
                <span className="r">
                  <span>{progress[cont.id]?.pos ? `${fmtTime(progress[cont.id].pos)} of ${fmtTime(cont.duration_sec)}` : fmtTime(cont.duration_sec)}</span>
                  <em>{progress[cont.id]?.pos ? "Resume" : "Play"} →</em>
                </span>
              </span>
            </button>
          )}
        </section>

        {quickLinks}

        <div className="lr-bar" id="htu-videos">
          <label className="lr-search">
            <Icon name="search" size={16} />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search every video — e.g. “campaign”, “invoice”" aria-label="Search videos" />
          </label>
          {!results && (
            <div className="lr-chips">
              {[["all", "All guides", courses.length], ["prog", "In progress", ccount("prog")], ["new", "Not started", ccount("new")], ["done", "Completed", ccount("done")]].map(([k, n, c]) => (
                <button key={k} type="button" className={filter === k ? "on" : ""} onClick={() => setFilter(String(k))}>
                  {n} <small>{c}</small>
                </button>
              ))}
            </div>
          )}
        </div>

        {results ? (
          <>
            <div className="lr-bar">
              <h3>
                {results.length} video{results.length === 1 ? "" : "s"} for “{q}”
              </h3>
              <span className="lr-sp" />
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setQ("")}>
                Clear search
              </button>
            </div>
            {results.length ? (
              <div className="lr-vgrid">
                {results.map((l, i) => videoCard(l, i))}
              </div>
            ) : (
              <div className="lr-empty">
                <b>Nothing found</b>Try another word, or browse the guides.
              </div>
            )}
          </>
        ) : (
          <>
            <div className="lr-bar" id="lr-courses">
              <h3>Your guides</h3>
              <span className="lr-sub">
                {courses.length} guide{courses.length === 1 ? "" : "s"} · {all.length} video{all.length === 1 ? "" : "s"}
              </span>
            </div>
            {shown.length ? (
              <div className="lr-cgrid">
                {shown.map((c, i) => {
                  const vs = c.lessons, d = vs.filter((l) => st(l) === "done").length, cs = courseState(c);
                  const m = Math.max(1, Math.round(vs.reduce((n, l) => n + l.duration_sec, 0) / 60));
                  return (
                    <Link key={c.id} href={`${base}/learn/course/${c.id}`} className="lr-course" style={{ animationDelay: `${i * 50}ms`, ["--tint" as string]: tint[c.id] }}>
                      <span className="cover">
                        <span className="big">
                          <Icon name={c.icon as IconName} size={24} />
                        </span>
                        <span className="stack">
                          <span />
                          <span />
                          <span />
                        </span>
                        {cs === "done" ? <span className="tag done">✓ Completed</span> : cs === "prog" ? <span className="tag prog">{d} of {vs.length} done</span> : vs.some(isNew) ? <span className="tag new">NEW</span> : null}
                      </span>
                      <span className="cbody">
                        <b>{c.title}</b>
                        <span className="p">{c.blurb}</span>
                        <span className="cmeta">
                          <span>
                            <Icon name="video" size={13} /> {vs.length} video{vs.length === 1 ? "" : "s"}
                          </span>
                          <span>
                            <Icon name="clock" size={13} /> {m} min
                          </span>
                        </span>
                        <span className="cprog">
                          <span className="pb">
                            <i style={{ width: `${(d / vs.length) * 100}%` }} />
                          </span>
                          {Math.round((d / vs.length) * 100)}%
                        </span>
                        <span className="cfoot">
                          <span>{cs === "done" ? "Watch again anytime" : cs === "prog" ? "Pick up where you left off" : "Start in 1 click"}</span>
                          <span className="go">
                            {cs === "done" ? "Review" : cs === "prog" ? "Continue" : "Start"} <Icon name="arrowRight" size={13} />
                          </span>
                        </span>
                      </span>
                    </Link>
                  );
                })}
              </div>
            ) : (
              <div className="lr-empty">
                <b>No guides here</b>Pick another filter.
              </div>
            )}
            {fresh.length > 0 && (
              <>
                <div className="lr-bar">
                  <h3>✨ New this week</h3>
                  <span className="lr-sub">Fresh videos added by the BrandGills team</span>
                </div>
                <div className="lr-rail">
                  {fresh.map((l, i) => videoCard(l, i))}
                </div>
              </>
            )}
          </>
        )}
        {below}
      </>
    );
  }

  /* ---------------- the video window ---------------- */
  let win: React.ReactNode = null;
  if (openLesson) {
    const c = courseOf(openLesson.id), vs = c.lessons, i = vs.findIndex((l) => l.id === openLesson.id);
    const t = tryLinks[openLesson.id];
    win = (
      <div className="lr-veil" onClick={(e) => e.target === e.currentTarget && setOpen(null)}>
        <div className="lr-win" role="dialog" aria-modal="true" aria-label={openLesson.title}>
          <div className="lr-wmain">
            <LessonPlayer
              key={openLesson.id}
              lesson={openLesson}
              startAt={progress[openLesson.id]?.done ? 0 : progress[openLesson.id]?.pos ?? 0}
              done={!!progress[openLesson.id]?.done}
              defaultLang={defaultLang}
              allowDownload={allowDownload}
              onDone={() => setProgress((p) => ({ ...p, [openLesson.id]: { pos: 0, done: true } }))}
              head={
                <div className="lr-whead">
                  <div>
                    <span className="lr-eyebrow">
                      {c.title} · Video {i + 1} of {vs.length}
                    </span>
                    <h3>{openLesson.title}</h3>
                  </div>
                  {t && (
                    <Link href={t.href} className="btn btn-gold btn-sm">
                      Try it now — {t.label} <Icon name="arrowRight" size={13} />
                    </Link>
                  )}
                </div>
              }
              steps={
                <>
                  <h4>Do it in {openLesson.steps.length} steps</h4>
                  <ol className="ln-steps">
                    {openLesson.steps.map((s, k) => (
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
            {askHelpful && <LessonHelpful key={`h:${openLesson.id}`} lessonId={openLesson.id} />}
          </div>
          <aside className="lr-wside">
            <div className="h">
              <b>
                In this guide · {vs.length}
              </b>
              <button type="button" className="icon-btn" onClick={() => setOpen(null)} aria-label="Close">
                <Icon name="close" size={16} />
              </button>
            </div>
            <div className="plist">
              {vs.map((l, k) => (
                <button key={l.id} type="button" className={`lr-pi${l.id === openLesson.id ? " on" : ""}`} onClick={() => setOpen(l.id)}>
                  <span className="mt">
                    <Thumb l={l} tint={tint[c.id]}>
                      <span className="ix">{l.id === openLesson.id ? <Icon name="play" size={12} /> : k + 1}</span>
                      {st(l) === "done" && (
                        <span className="ok">
                          <Icon name="check" size={14} />
                        </span>
                      )}
                    </Thumb>
                  </span>
                  <span>
                    <b>{l.title}</b>
                    <small>
                      {fmtTime(l.duration_sec)}
                      {st(l) === "prog" ? " · in progress" : st(l) === "done" ? " · done" : ""}
                    </small>
                  </span>
                </button>
              ))}
            </div>
            <div className="f">
              <button type="button" className="btn btn-secondary btn-sm" disabled={i === 0} onClick={() => setOpen(vs[i - 1].id)}>
                <Icon name="chevronLeft" size={14} /> Previous
              </button>
              <button type="button" className="btn btn-gold btn-sm" disabled={i === vs.length - 1} onClick={() => setOpen(vs[i + 1].id)}>
                Next <Icon name="chevronRight" size={14} />
              </button>
            </div>
          </aside>
        </div>
      </div>
    );
  }

  return (
    <div className="lr-page">
      {body}
      {win}
    </div>
  );
}
