"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Icon, type IconName } from "@/components/icons/Icon";
import { deleteCourse, reorderCourses, saveCourse, setCourseVisible } from "@/app/admin/tutorials/actions";
import { COURSE_ICONS, PANEL_ICON, PANEL_LABEL, PANEL_PLURAL, TUTORIAL_PANELS, type TutorialPanel } from "@/lib/tutorials-shared";
import { Switch, useConfirm, useToast, type AdminLessonRow, type Course } from "./ui";
import { FieldSuggest } from "@/components/ui/FieldSuggest";

export function CoursesTab({ courses, lessons, canEdit, onEdit, onGoto }: { courses: Course[]; lessons: AdminLessonRow[]; canEdit: boolean; onEdit: (c: Course | null, panel?: TutorialPanel) => void; onGoto: (courseId: string) => void }) {
  const router = useRouter();
  const toast = useToast();
  const confirm = useConfirm();
  const [, start] = useTransition();
  const [drag, setDrag] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);

  const run = (p: Promise<{ ok: boolean; error?: string }>, msg: string, undo?: () => Promise<unknown>) =>
    start(async () => {
      const r = await p;
      if (!r.ok) return toast(r.error ?? "Something went wrong.");
      router.refresh();
      toast(msg, undo ? async () => { await undo(); router.refresh(); } : undefined);
    });

  const remove = async (c: Course) => {
    const n = lessons.filter((l) => l.course_id === c.id).length;
    if (n) {
      if (await confirm({ title: "Move its lessons first", text: `“${c.title}” still has ${n} lesson${n > 1 ? "s" : ""}. Move them to another guide (Lessons tab → select → Move to guide) or delete them, then delete the guide.`, ok: "Go to its lessons" })) onGoto(c.id);
      return;
    }
    if (await confirm({ title: "Delete this guide?", text: `“${c.title}” is empty and will be removed.`, ok: "Delete guide", danger: true })) run(deleteCourse(c.id), "Guide deleted", () => deleteCourse(c.id, true));
  };
  const drop = (target: Course) => {
    const a = courses.find((c) => c.id === drag);
    setDrag(null);
    setOver(null);
    if (!a || a.id === target.id || a.panel !== target.panel) return;
    const ids = courses.filter((c) => c.panel === a.panel).map((c) => c.id).filter((id) => id !== a.id);
    ids.splice(ids.indexOf(target.id), 0, a.id);
    run(reorderCourses(a.panel, ids), "Guide order saved");
  };

  return (
    <div className="tu-stack lg">
      {TUTORIAL_PANELS.map((p) => {
        const cs = courses.filter((c) => c.panel === p);
        return (
          <section key={p} className="tu-psec">
            <h3>
              <span className="tu-pill gold">
                <Icon name={PANEL_ICON[p]} size={12} /> {PANEL_LABEL[p]}
              </span>
              <span className="tu-muted">
                {cs.length} guide{cs.length === 1 ? "" : "s"}
                {p === "brand" ? " · Agencies see these too" : p === "agency" ? " · shown to Agencies on top of the Brand guides" : ""}
                {canEdit && cs.length > 1 ? " · drag to change the order" : ""}
              </span>
            </h3>
            <div className="tu-cgrid">
              {cs.map((c) => {
                const ls = lessons.filter((l) => l.course_id === c.id);
                const mins = Math.round(ls.reduce((n, l) => n + l.duration_sec, 0) / 60);
                const done = ls.map((l) => l.comp).filter((x): x is number => x !== null);
                return (
                  <div
                    key={c.id}
                    className={`card tu-ccard${c.visible ? "" : " off"}${drag === c.id ? " drag" : ""}${over === c.id ? " over" : ""}`}
                    draggable={canEdit}
                    onDragStart={() => setDrag(c.id)}
                    onDragEnd={() => { setDrag(null); setOver(null); }}
                    onDragOver={(e) => { const a = courses.find((x) => x.id === drag); if (a && a.panel === c.panel && a.id !== c.id) { e.preventDefault(); setOver(c.id); } }}
                    onDragLeave={() => setOver((o) => (o === c.id ? null : o))}
                    onDrop={(e) => { e.preventDefault(); drop(c); }}
                  >
                    <div className="top">
                      <span className="tu-ci lg">
                        <Icon name={c.icon as IconName} size={18} />
                      </span>
                      <b>{c.title}</b>
                      {canEdit && <Switch on={c.visible} label={`Show ${c.title} on the Learn page`} onChange={(v) => run(setCourseVisible(c.id, v), v ? `“${c.title}” is shown on the Learn page` : `“${c.title}” is hidden — its lessons stay saved`, () => setCourseVisible(c.id, !v))} />}
                    </div>
                    <p>{c.blurb || <span className="tu-muted">No description yet.</span>}</p>
                    <div className="stats">
                      <span>
                        <strong>{ls.length}</strong> lessons
                      </span>
                      <span>
                        <strong>{mins}</strong> min
                      </span>
                      <span>
                        <strong>{done.length ? `${Math.round(done.reduce((a, b) => a + b, 0) / done.length)}%` : "—"}</strong> finish
                      </span>
                    </div>
                    <div className="foot">
                      {c.visible ? <span className="tu-pill ok">Shown</span> : <span className="tu-pill draft">Hidden</span>}
                      <span className="tu-sp" />
                      <button type="button" className="btn btn-secondary btn-sm" onClick={() => onGoto(c.id)}>
                        Lessons
                      </button>
                      {canEdit && (
                        <>
                          <button type="button" className="icon-btn" onClick={() => onEdit(c)} title="Edit" aria-label="Edit guide">
                            <Icon name="edit" size={15} />
                          </button>
                          <button type="button" className="icon-btn" onClick={() => remove(c)} title="Delete" aria-label="Delete guide">
                            <Icon name="trash" size={15} />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
              {canEdit && (
                <button type="button" className="tu-addcard" onClick={() => onEdit(null, p)}>
                  <Icon name="plus" size={18} />
                  New {PANEL_LABEL[p]} course
                </button>
              )}
            </div>
          </section>
        );
      })}
    </div>
  );
}

export function CourseModal({ course, panel, onClose }: { course: Course | null; panel: TutorialPanel; onClose: () => void }) {
  const router = useRouter();
  const toast = useToast();
  const [pending, start] = useTransition();
  const [d, setD] = useState({ title: course?.title ?? "", blurb: course?.blurb ?? "", panel: course?.panel ?? panel, icon: (course?.icon as string) ?? "rocket" });
  const [err, setErr] = useState<string | null>(null);
  const save = () =>
    start(async () => {
      if (!d.title.trim()) return setErr("Give the guide a name.");
      const r = await saveCourse({ id: course?.id, ...d });
      if (!r.ok) return setErr(r.error);
      onClose();
      router.refresh();
      toast(course ? "Guide saved" : `Guide created for ${PANEL_PLURAL[d.panel]} — add its first lesson`);
    });
  return (
    <div className="tu-modal" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-labelledby="tu-cm-t">
        <h3 id="tu-cm-t">{course ? "Edit guide" : `New ${PANEL_LABEL[d.panel]} guide`}</h3>
        <label className="tu-f">
          <span>Guide name</span>
          <input className={`input${err && !d.title.trim() ? " input-error" : ""}`} value={d.title} onChange={(e) => { setD({ ...d, title: e.target.value }); setErr(null); }} placeholder="e.g. Run a campaign" maxLength={80} autoFocus />
          <FieldSuggest kind="course_title" starters />
        </label>
        <label className="tu-f">
          <span>Short description</span>
          <textarea className="input" rows={2} value={d.blurb} onChange={(e) => setD({ ...d, blurb: e.target.value })} placeholder="One line about what people learn" maxLength={200} />
          <FieldSuggest kind="course_blurb" />
        </label>
        <label className="tu-f">
          <span>Panel</span>
          <select className="input" value={d.panel} onChange={(e) => setD({ ...d, panel: e.target.value as TutorialPanel })}>
            {TUTORIAL_PANELS.map((p) => (
              <option key={p} value={p}>
                {PANEL_LABEL[p]}
                {p === "brand" ? " (Agencies see it too)" : ""}
              </option>
            ))}
          </select>
        </label>
        <div className="tu-f">
          <span>Icon</span>
          <div className="tu-icons">
            {COURSE_ICONS.map((i) => (
              <button key={i} type="button" className={d.icon === i ? "on" : ""} onClick={() => setD({ ...d, icon: i })} aria-label={i} aria-pressed={d.icon === i}>
                <Icon name={i} size={16} />
              </button>
            ))}
          </div>
        </div>
        {err && <span className="tu-err">{err}</span>}
        <div className="tu-modal-a">
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn btn-gold" onClick={save} disabled={pending}>
            {pending ? "Saving…" : course ? "Save guide" : "Create guide"}
          </button>
        </div>
      </div>
    </div>
  );
}
