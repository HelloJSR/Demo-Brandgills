"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, useTransition } from "react";
import { Icon, type IconName } from "@/components/icons/Icon";
import { uiZoom } from "@/lib/ui-zoom";
import { deleteLessons, duplicateLesson, moveLessons, reorderLessons, setLessonsStatus } from "@/app/admin/tutorials/actions";
import { FILTER_OPTIONS, PANEL_LABEL, PANEL_PLURAL, PROVIDER_LABEL, TUTORIAL_PANELS, captionLangs, coursePanels, fmtTime, type TutorialPanel } from "@/lib/tutorials-shared";
import { Check, StatusPill, useConfirm, useToast, type AdminLessonRow, type Course } from "./ui";

const filterChips = (f: AdminLessonRow["filters"]) =>
  (Object.entries(f) as [keyof typeof FILTER_OPTIONS, string][])
    .filter(([, v]) => v && v !== "all")
    .map(([k, v]) => (FILTER_OPTIONS[k].opts as Record<string, string>)[v] ?? v);

export function LessonsTab({
  courses,
  lessons,
  canEdit,
  now,
  onEdit,
  onNew,
  onPreview,
  onEditCourse,
  onFeedback,
  pageLabel,
  initialCourse,
}: {
  courses: Course[];
  lessons: AdminLessonRow[];
  canEdit: boolean;
  now: number;
  onEdit: (id: string) => void;
  onNew: (courseId?: string) => void;
  onPreview: (l: AdminLessonRow) => void;
  onEditCourse: (c: Course) => void;
  onFeedback: () => void;
  pageLabel: (path: string) => string;
  initialCourse?: string;
}) {
  const router = useRouter();
  const toast = useToast();
  const confirm = useConfirm();
  const [, start] = useTransition();
  const [q, setQ] = useState("");
  const [panel, setPanel] = useState<"all" | TutorialPanel>("all");
  const [status, setStatus] = useState("all");
  const [course, setCourse] = useState(initialCourse ?? "all");
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [order, setOrder] = useState(() => lessons.map((l) => l.id));
  const [drag, setDrag] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [menu, setMenu] = useState<{ id: string; x: number; y: number } | null>(null);

  // New data from the server (after any change) resets the local order.
  const key = lessons.map((l) => `${l.id}:${l.sort_order}:${l.course_id}`).join(",");
  const [seenKey, setSeenKey] = useState(key);
  if (seenKey !== key) {
    setSeenKey(key);
    setOrder(lessons.map((l) => l.id));
  }

  useEffect(() => {
    if (!menu) return;
    const close = () => setMenu(null);
    document.addEventListener("click", close);
    return () => document.removeEventListener("click", close);
  }, [menu]);

  const byId = useMemo(() => new Map(lessons.map((l) => [l.id, l])), [lessons]);
  const ql = q.trim().toLowerCase();
  const filtering = !!ql || status !== "all";
  const match = (l: AdminLessonRow) =>
    (panel === "all" || l.audience.includes(panel)) &&
    (status === "all" || l.status === status) &&
    (course === "all" || l.course_id === course) &&
    (!ql || [l.title, ...l.steps.flat(), ...(l.captions.en ?? []).map((x) => x[1])].join(" ").toLowerCase().includes(ql));
  const ordered = order.map((id) => byId.get(id)).filter((l): l is AdminLessonRow => !!l);
  const list = ordered.filter(match);
  const groups = courses
    .filter((c) => (course === "all" || course === c.id) && (panel === "all" || coursePanels(c.panel).includes(panel)))
    .map((c) => ({ c, ls: list.filter((l) => l.course_id === c.id) }))
    .filter((g) => g.ls.length || !filtering);

  const pub = lessons.filter((l) => l.status === "published");
  const avg = (k: "comp" | "up") => {
    const v = pub.map((l) => l[k]).filter((x): x is number => x !== null);
    return v.length ? `${Math.round(v.reduce((a, b) => a + b, 0) / v.length)}%` : "—";
  };
  const openNotes = lessons.reduce((n, l) => n + l.openNotes, 0);

  const run = (p: Promise<{ ok: boolean; error?: string }>, msg: string, undo?: () => Promise<unknown>) =>
    start(async () => {
      const r = await p;
      if (!r.ok) return toast(r.error ?? "Something went wrong.");
      setSel(new Set());
      router.refresh();
      toast(msg, undo ? async () => { await undo(); router.refresh(); } : undefined);
    });

  const toggle = (id: string) => setSel((p) => { const n = new Set(p); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const bulkDelete = async (idsToDelete: string[]) => {
    const one = idsToDelete.length === 1 ? byId.get(idsToDelete[0]) : null;
    const ok = await confirm({
      title: one ? "Delete this lesson?" : `Delete ${idsToDelete.length} lessons?`,
      text: one ? `“${one.title}” disappears from the Learn page${one.watch_paths.length ? ` and from the “Watch how” button on ${one.watch_paths.length} page${one.watch_paths.length > 1 ? "s" : ""}` : ""}. You can undo for a few seconds.` : "They disappear from every Learn page and “Watch how” button straight away. You can undo for a few seconds.",
      ok: one ? "Delete lesson" : "Delete",
      danger: true,
    });
    if (ok) run(deleteLessons(idsToDelete), one ? "Lesson deleted" : `${idsToDelete.length} lessons deleted`, () => deleteLessons(idsToDelete, true));
  };
  const drop = (target: AdminLessonRow) => {
    const a = drag ? byId.get(drag) : null;
    setDrag(null);
    setOver(null);
    if (!a || a.id === target.id || a.course_id !== target.course_id) return;
    const next = order.filter((id) => id !== a.id);
    next.splice(next.indexOf(target.id), 0, a.id);
    setOrder(next);
    const courseIds = next.filter((id) => byId.get(id)?.course_id === a.course_id);
    run(reorderLessons(a.course_id, courseIds), "Order saved — users see the new order now");
  };
  const menuLesson = menu ? byId.get(menu.id) : null;

  return (
    <div className="tu-stack">
      <div className="tu-kpis">
        <div className="card tu-kpi">
          <small>Published lessons</small>
          <b>{pub.length}</b>
          <em>{lessons.length - pub.length} draft or scheduled</em>
        </div>
        <div className="card tu-kpi">
          <small>Lesson views · 30 days</small>
          <b>{pub.reduce((n, l) => n + l.views, 0).toLocaleString("en-IN")}</b>
          <em>Learn page + “Watch how”</em>
        </div>
        <div className="card tu-kpi">
          <small>Watched to the end</small>
          <b>{avg("comp")}</b>
          <em>average across lessons</em>
        </div>
        <div className="card tu-kpi">
          <small>Rated helpful</small>
          <b>{avg("up")}</b>
          <em>
            {openNotes ? (
              <button type="button" className="tu-link bad" onClick={onFeedback}>
                {openNotes} note{openNotes > 1 ? "s" : ""} to read →
              </button>
            ) : (
              "no open notes"
            )}
          </em>
        </div>
      </div>

      <div className="tu-tool">
        <label className="tu-search">
          <Icon name="search" size={15} />
          <input className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search lessons, steps or captions" aria-label="Search lessons" />
        </label>
        <div className="tu-seg">
          {(["all", ...TUTORIAL_PANELS] as const).map((p) => (
            <button key={p} type="button" className={panel === p ? "on" : ""} onClick={() => setPanel(p)}>
              {p === "all" ? "All panels" : PANEL_LABEL[p]}
            </button>
          ))}
        </div>
        <select className="input tu-sel" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status">
          <option value="all">Any status</option>
          <option value="published">Published</option>
          <option value="draft">Draft</option>
          <option value="scheduled">Scheduled</option>
        </select>
        <select className="input tu-sel" value={course} onChange={(e) => setCourse(e.target.value)} aria-label="Course">
          <option value="all">All courses</option>
          {courses.map((c) => (
            <option key={c.id} value={c.id}>
              {PANEL_LABEL[c.panel]} · {c.title}
            </option>
          ))}
        </select>
        <span className="tu-sp" />
        <span className="tu-muted">
          {list.length} lesson{list.length === 1 ? "" : "s"}
        </span>
      </div>

      {sel.size > 0 && canEdit && (
        <div className="tu-bulk">
          <b>{sel.size} selected</b>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => { const s = [...sel]; const before = s.map((id) => byId.get(id)?.status); run(setLessonsStatus(s, "published"), `${s.length} published`, before.every((b) => b === "draft") ? () => setLessonsStatus(s, "draft") : undefined); }}>
            <Icon name="check" size={13} /> Publish
          </button>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => { const s = [...sel]; run(setLessonsStatus(s, "draft"), `${s.length} moved to drafts`); }}>
            Unpublish
          </button>
          <select className="input tu-sel" value="" onChange={(e) => { const c = courses.find((x) => x.id === e.target.value); if (c) run(moveLessons([...sel], c.id), `Moved to “${c.title}”`); }} aria-label="Move to course">
            <option value="">Move to course…</option>
            {courses.map((c) => (
              <option key={c.id} value={c.id}>
                {PANEL_LABEL[c.panel]} · {c.title}
              </option>
            ))}
          </select>
          <button type="button" className="btn btn-secondary btn-sm tu-bad" onClick={() => bulkDelete([...sel])}>
            <Icon name="trash" size={13} /> Delete
          </button>
          <span className="tu-sp" />
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setSel(new Set())}>
            Clear
          </button>
        </div>
      )}

      {groups.length === 0 ? (
        <div className="card tu-empty">
          <b>{courses.length ? "Nothing matches" : "No courses yet"}</b>
          {courses.length ? "Try a different search or clear the filters." : "Create a course first (Courses tab), then add lessons to it."}
        </div>
      ) : (
        groups.map(({ c, ls }) => {
          const allSel = ls.length > 0 && ls.every((l) => sel.has(l.id));
          const some = ls.some((l) => sel.has(l.id));
          return (
            <div key={c.id} className="card tu-cg">
              <div className="tu-cg-h">
                {canEdit && (
                  <button type="button" className="tu-cbb" onClick={() => setSel((p) => { const n = new Set(p); ls.forEach((l) => (allSel ? n.delete(l.id) : n.add(l.id))); return n; })} aria-label={`Select all in ${c.title}`}>
                    <Check on={allSel} part={some} />
                  </button>
                )}
                <span className="tu-ci">
                  <Icon name={c.icon as IconName} size={16} />
                </span>
                <div>
                  <b>{c.title}</b> {!c.visible && <span className="tu-pill draft">Hidden</span>}
                  <small>
                    {PANEL_LABEL[c.panel]} course{c.panel === "brand" ? " · also shown to Agencies" : ""} · {ls.length} lesson{ls.length === 1 ? "" : "s"}
                    {!filtering && canEdit && ls.length > 1 ? " · drag rows to change the order" : ""}
                  </small>
                </div>
                <span className="tu-sp" />
                {canEdit && (
                  <>
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => onNew(c.id)}>
                      <Icon name="plus" size={13} /> Add lesson
                    </button>
                    <button type="button" className="icon-btn" onClick={() => onEditCourse(c)} title="Edit course" aria-label="Edit course">
                      <Icon name="edit" size={15} />
                    </button>
                  </>
                )}
              </div>
              {ls.length === 0 ? (
                <div className="tu-empty">
                  <b>No lessons in this course yet</b>
                  It shows on the {PANEL_LABEL[c.panel]} Learn page as soon as you publish its first lesson.
                </div>
              ) : (
                <>
                  <div className="tu-lrow head">
                    <span />
                    <span />
                    <span>Lesson</span>
                    <span className="c-wh">“Watch how” on</span>
                    <span>Status</span>
                    <span className="c-num">Views</span>
                    <span className="c-comp">Watched to end</span>
                    <span className="c-hp">Helpful</span>
                    <span />
                  </div>
                  {ls.map((l) => (
                    <div
                      key={l.id}
                      className={`tu-lrow${sel.has(l.id) ? " sel" : ""}${drag === l.id ? " drag" : ""}${over === l.id ? " over" : ""}`}
                      draggable={canEdit && !filtering}
                      onDragStart={(e) => { setDrag(l.id); e.dataTransfer.effectAllowed = "move"; }}
                      onDragEnd={() => { setDrag(null); setOver(null); }}
                      onDragOver={(e) => { const a = drag ? byId.get(drag) : null; if (a && a.course_id === l.course_id && a.id !== l.id) { e.preventDefault(); setOver(l.id); } }}
                      onDragLeave={() => setOver((o) => (o === l.id ? null : o))}
                      onDrop={(e) => { e.preventDefault(); drop(l); }}
                    >
                      {canEdit ? (
                        <button type="button" className="tu-cbb" onClick={() => toggle(l.id)} aria-label="Select">
                          <Check on={sel.has(l.id)} />
                        </button>
                      ) : (
                        <span />
                      )}
                      <span className="tu-grip">{canEdit && !filtering && <Icon name="moreHoriz" size={14} />}</span>
                      <div className="tu-lt">
                        <span className="tu-thumb" style={l.thumbnail_url ? { backgroundImage: `url(${l.thumbnail_url})` } : undefined}>
                          <Icon name="play" size={11} />
                          <span className="d">{fmtTime(l.duration_sec)}</span>
                        </span>
                        <div>
                          <button type="button" className="tu-title" onClick={() => onEdit(l.id)}>
                            {l.title}
                          </button>
                          <small>
                            {PROVIDER_LABEL[l.provider]} · {l.audience.map((a) => PANEL_LABEL[a]).join(", ")}
                            <span className="tu-tag">CC {captionLangs(l).map((k) => k.toUpperCase()).join(" ")}</span>
                            {filterChips(l.filters).map((f) => (
                              <span key={f} className="tu-tag gold">
                                {f}
                              </span>
                            ))}
                          </small>
                        </div>
                      </div>
                      <span className="tu-wh c-wh">{l.watch_paths.length ? <><Icon name="link" size={13} /><span>{pageLabel(l.watch_paths[0])}{l.watch_paths.length > 1 ? ` +${l.watch_paths.length - 1}` : ""}</span></> : <span className="tu-muted">—</span>}</span>
                      <span>
                        <StatusPill l={l} now={now} />
                      </span>
                      <span className="c-num">{l.status === "draft" ? "—" : l.views}</span>
                      <span className="tu-minibar c-comp">{l.comp === null ? <span className="tu-muted">—</span> : <><span className="tu-bar"><i style={{ width: `${l.comp}%` }} /></span>{l.comp}%</>}</span>
                      <span className={`tu-hp c-hp${l.up !== null && l.up < 75 ? " low" : ""}`}>
                        {l.up === null ? <span className="tu-muted">—</span> : `${l.up}%`}
                        {l.openNotes > 0 && <small>{l.openNotes} open note{l.openNotes > 1 ? "s" : ""}</small>}
                      </span>
                      <span className="tu-racts">
                        <button type="button" className="icon-btn" onClick={() => onPreview(l)} title="Preview" aria-label="Preview">
                          <Icon name="eye" size={15} />
                        </button>
                        {canEdit && (
                          <>
                            <button type="button" className="icon-btn" onClick={() => onEdit(l.id)} title="Edit" aria-label="Edit">
                              <Icon name="edit" size={15} />
                            </button>
                            <button type="button" className="icon-btn" onClick={(e) => { e.stopPropagation(); const r = e.currentTarget.getBoundingClientRect(); const z = uiZoom(); setMenu({ id: l.id, x: r.right / z, y: r.bottom / z }); }} title="More" aria-label="More actions">
                              <Icon name="moreHoriz" size={15} />
                            </button>
                          </>
                        )}
                      </span>
                    </div>
                  ))}
                </>
              )}
            </div>
          );
        })
      )}

      {menu && menuLesson && (
        <div className="tu-menu" style={{ top: menu.y + 6, left: Math.max(8, menu.x - 220) }} onClick={(e) => e.stopPropagation()}>
          <button type="button" onClick={() => { setMenu(null); run(duplicateLesson(menuLesson.id), "Copy made as a draft — its “Watch how” pages were left empty"); }}>
            <Icon name="copy" size={14} /> Duplicate
          </button>
          <button
            type="button"
            onClick={() => {
              setMenu(null);
              const pubNow = menuLesson.status !== "published";
              run(setLessonsStatus([menuLesson.id], pubNow ? "published" : "draft"), pubNow ? `Published — ${menuLesson.audience.map((a) => PANEL_PLURAL[a]).join(", ")} see it now` : "Moved to drafts — users no longer see it", () => setLessonsStatus([menuLesson.id], pubNow ? "draft" : "published"));
            }}
          >
            <Icon name={menuLesson.status === "published" ? "eyeOff" : "checkCircle"} size={14} /> {menuLesson.status === "published" ? "Unpublish (move to drafts)" : "Publish now"}
          </button>
          <button type="button" onClick={() => { setMenu(null); onPreview(menuLesson); }}>
            <Icon name="eye" size={14} /> Preview as {PANEL_LABEL[menuLesson.audience[0] ?? "brand"]}
          </button>
          <hr />
          <button type="button" className="bad" onClick={() => { setMenu(null); void bulkDelete([menuLesson.id]); }}>
            <Icon name="trash" size={14} /> Delete
          </button>
        </div>
      )}
    </div>
  );
}
