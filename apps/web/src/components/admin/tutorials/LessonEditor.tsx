"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, useTransition, type ChangeEvent } from "react";
import { Icon } from "@/components/icons/Icon";
import { createClient } from "@/lib/supabase/client";
import { deleteLessons, inspectVideo, saveLesson, type LessonInput } from "@/app/admin/tutorials/actions";
import {
  CAPTION_LANGS,
  DEFAULT_FILTERS,
  FILTER_OPTIONS,
  PANEL_LABEL,
  PANEL_PLURAL,
  PROVIDER_LABEL,
  RTL_LANGS,
  TUTORIAL_PANELS,
  captionsFromSteps,
  coursePanels,
  fmtTime,
  parseCaptionFile,
  parseTime,
  parseVideoUrl,
  type TutorialPanel,
} from "@/lib/tutorials-shared";
import { SideDrawer, Check, StatusPill, useConfirm, useToast, type AdminLessonRow, type Course, type FeedbackRow, type Pages } from "./ui";

const MAX_VIDEO = 500 * 1024 * 1024;
type Draft = LessonInput & { thumbnail_url: string | null; durText: string };

const toLocalInput = (iso: string | null) => {
  if (!iso) return "";
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};

// The lesson editor (Admin → Tutorials): video, who sees it, steps, captions in
// any language, where it shows, and publishing.
export function LessonEditor({
  lesson,
  courseId,
  courses,
  lessons,
  pages,
  feedback,
  now,
  onClose,
  onPreview,
}: {
  lesson: AdminLessonRow | null;
  courseId?: string;
  courses: Course[];
  lessons: AdminLessonRow[];
  pages: Pages;
  feedback: FeedbackRow[];
  now: number;
  onClose: () => void;
  onPreview: (draft: AdminLessonRow, panel: TutorialPanel) => void;
}) {
  const router = useRouter();
  const toast = useToast();
  const confirm = useConfirm();
  const [pending, start] = useTransition();
  const c0 = courses.find((c) => c.id === (lesson?.course_id ?? courseId));
  const [d, setD] = useState<Draft>(() =>
    lesson
      ? { ...lesson, durText: fmtTime(lesson.duration_sec), captions: Object.keys(lesson.captions).length ? lesson.captions : { en: [] } }
      : {
          course_id: c0?.id ?? "",
          title: "",
          video_url: "",
          duration_sec: 0,
          durText: "",
          thumbnail_url: null,
          audience: c0 ? coursePanels(c0.panel) : ["brand", "agency"],
          filters: { ...DEFAULT_FILTERS },
          steps: [["", ""]],
          captions: { en: [] },
          try_path: null,
          watch_paths: [],
          status: "draft",
          publish_at: null,
        },
  );
  const [start0] = useState(() => JSON.stringify(d));
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [video, setVideo] = useState<{ state: "idle" | "loading" | "ok" | "error"; msg?: string; title?: string | null }>(lesson ? { state: "ok" } : { state: "idle" });
  const [capLang, setCapLang] = useState("en");
  const [upload, setUpload] = useState<number | null>(null);
  const body = useRef<HTMLDivElement>(null);
  const capFile = useRef<HTMLInputElement>(null);
  const vidFile = useRef<HTMLInputElement>(null);
  const dirty = JSON.stringify(d) !== start0;
  const set = (patch: Partial<Draft>) => setD((p) => ({ ...p, ...patch }));
  const clearErr = (k: string) => errs[k] && setErrs((e) => { const n = { ...e }; delete n[k]; return n; });

  const okCourses = courses.filter((c) => coursePanels(c.panel).some((p) => d.audience.includes(p)));
  const pageList = [...new Map(d.audience.flatMap((a) => pages[a]).map((p) => [p.path, p])).values()];
  const holderOf = (path: string) => lessons.find((l) => l.id !== lesson?.id && l.watch_paths.includes(path));
  const parsed = parseVideoUrl(d.video_url);
  const rows = d.captions[capLang] ?? [];
  const fb = lesson ? feedback.filter((f) => f.lessonId === lesson.id && !f.fixed) : [];

  const close = async () => {
    if (dirty && !(await confirm({ title: "Discard your changes?", text: "You have changes that aren't saved yet.", ok: "Discard", danger: true }))) return;
    onClose();
  };

  const readVideo = async (url: string) => {
    clearErr("video_url");
    const p = parseVideoUrl(url);
    if (!url.trim()) return setVideo({ state: "idle" });
    if (!p) return setVideo({ state: "error", msg: "That doesn't look like a video link — try YouTube, Vimeo, Loom, Google Drive or an https link to an .mp4 file." });
    setVideo({ state: "loading" });
    const r = await inspectVideo(url);
    if (!r.ok) return setVideo({ state: "error", msg: r.error });
    setD((prev) => {
      const next = { ...prev, thumbnail_url: r.thumbnail ?? prev.thumbnail_url };
      if (r.duration && !prev.duration_sec) Object.assign(next, { duration_sec: r.duration, durText: fmtTime(r.duration) });
      if (r.title && !prev.title) next.title = r.title;
      return next;
    });
    setVideo({ state: "ok", title: r.title });
  };

  const onUploadVideo = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!/^video\/(mp4|webm|quicktime|x-m4v)$/.test(file.type)) return toast("Choose an MP4, WebM or MOV video.");
    if (file.size > MAX_VIDEO) return toast("Videos can be up to 500 MB.");
    setUpload(0);
    const ext = (file.name.split(".").pop() || "mp4").toLowerCase().replace(/[^a-z0-9]/g, "") || "mp4";
    const path = `${crypto.randomUUID()}.${ext}`;
    const supabase = createClient();
    const tick = setInterval(() => setUpload((u) => (u === null ? null : Math.min(95, u + 3))), 600);
    const { error } = await supabase.storage.from("tutorial-media").upload(path, file, { contentType: file.type, upsert: false });
    clearInterval(tick);
    setUpload(null);
    if (error) return toast(`Upload failed: ${error.message}`);
    const url = supabase.storage.from("tutorial-media").getPublicUrl(path).data.publicUrl;
    // Read the length from the file itself.
    const v = document.createElement("video");
    v.preload = "metadata";
    v.onloadedmetadata = () => {
      const sec = Math.round(v.duration || 0);
      if (sec) set({ duration_sec: sec, durText: fmtTime(sec) });
      URL.revokeObjectURL(v.src);
    };
    v.src = URL.createObjectURL(file);
    set({ video_url: url });
    setVideo({ state: "ok", title: file.name });
    clearErr("video_url");
    toast("Video uploaded");
  };

  const onCaptionFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const lines = parseCaptionFile(await file.text());
    if (!lines.length) return toast("No caption lines found — use a .vtt or .srt file.");
    set({ captions: { ...d.captions, [capLang]: lines } });
    toast(`${CAPTION_LANGS[capLang]?.split(" · ").pop()} captions added — ${lines.length} lines`);
  };

  const toInput = (status: Draft["status"]): LessonInput => ({ ...d, id: lesson?.id, status, duration_sec: parseTime(d.durText), publish_at: status === "scheduled" && d.publish_at ? new Date(d.publish_at).toISOString() : null });

  const save = (status: Draft["status"]) =>
    start(async () => {
      const e: Record<string, string> = {};
      if (!d.title.trim()) e.title = "Give the lesson a title.";
      if (!d.audience.length) e.audience = "Choose at least one panel.";
      if (!d.course_id) e.course_id = "Choose which guide it belongs to.";
      // The video is optional: without one the lesson is a text guide (its steps).
      if (d.video_url.trim() && !parsed) e.video_url = "This link can't be played — use a YouTube, Vimeo, Loom or Google Drive link, or leave it empty for a text guide.";
      if (parsed && parseTime(d.durText) < 5) e.duration = "Add the video length, e.g. 2:35.";
      if (!d.steps.some((s) => s[0].trim() || s[1].trim())) e.steps = "Add at least one step.";
      if (status === "scheduled" && !d.publish_at) e.publish_at = "Pick when it should go live.";
      setErrs(e);
      if (Object.keys(e).length) {
        const first = body.current?.querySelector(`[data-err="${Object.keys(e)[0]}"]`);
        first?.scrollIntoView({ block: "center", behavior: "smooth" });
        return;
      }
      const r = await saveLesson(toInput(status));
      if (!r.ok) return toast(r.error);
      onClose();
      router.refresh();
      toast(status === "draft" ? "Saved as a draft — only admins can see it" : status === "scheduled" ? "Scheduled — it goes live by itself" : `Live — ${d.audience.map((a) => PANEL_PLURAL[a]).join(", ")} see it now${d.watch_paths.length ? ` (and on ${d.watch_paths.length} page${d.watch_paths.length > 1 ? "s" : ""})` : ""}`);
    });

  const del = async () => {
    if (!lesson) return;
    if (!(await confirm({ title: "Delete this lesson?", text: `“${lesson.title}” disappears from the Learn page and its “Watch how” buttons. You can undo for a few seconds.`, ok: "Delete lesson", danger: true }))) return;
    start(async () => {
      const r = await deleteLessons([lesson.id]);
      if (!r.ok) return toast(r.error);
      onClose();
      router.refresh();
      toast("Lesson deleted", async () => { await deleteLessons([lesson.id], true); router.refresh(); });
    });
  };

  const jump = (id: string) => {
    const el = body.current?.querySelector(`#${id}`) as HTMLElement | null;
    if (el && body.current) body.current.scrollTop = el.offsetTop - 12;
  };
  const sections: [string, string][] = [["tl-basic", "Basics"], ["tl-who", "Who sees it"], ["tl-video", "Video"], ["tl-steps", "Steps"], ["tl-cap", "Captions"], ["tl-where", "Where it shows"], ["tl-pub", "Publishing"], ...(lesson && lesson.status !== "draft" ? ([["tl-perf", "Performance"]] as [string, string][]) : [])];
  const err = (k: string) => (errs[k] ? <span className="tu-err">{errs[k]}</span> : null);
  const previewDraft = (): AdminLessonRow => ({ ...(lesson ?? { id: "preview", views: 0, comp: null, up: null, dropAt: null, openNotes: 0, sort_order: 0, updated_at: "", provider: parsed?.provider ?? "youtube" }), ...d, provider: parsed?.provider ?? "youtube", duration_sec: parseTime(d.durText) || 60, steps: d.steps.filter((s) => s[0] || s[1]) } as AdminLessonRow);

  return (
    <SideDrawer
      open
      wide
      onClose={close}
      eyebrow={lesson ? "Edit lesson" : "New lesson"}
      title={d.title || "Untitled lesson"}
      badge={lesson ? <StatusPill l={lesson} now={now} /> : undefined}
      nav={
        <div className="tu-dr-nav">
          {sections.map(([id, n]) => (
            <button key={id} type="button" onClick={() => jump(id)}>
              {n}
            </button>
          ))}
        </div>
      }
      foot={
        <>
          {lesson && (
            <button type="button" className="icon-btn tu-bad" onClick={del} title="Delete lesson" aria-label="Delete lesson">
              <Icon name="trash" size={15} />
            </button>
          )}
          <PreviewAs panels={d.audience} onPick={(p) => onPreview(previewDraft(), p)} />
          <span className="tu-sp" />
          {dirty && <span className="tu-dirty">Unsaved changes</span>}
          <button type="button" className="btn btn-secondary" disabled={pending} onClick={() => save("draft")}>
            Save draft
          </button>
          <button type="button" className="btn btn-gold" disabled={pending} onClick={() => save(d.status === "scheduled" ? "scheduled" : "published")}>
            {pending ? "Saving…" : d.status === "scheduled" ? "Schedule" : lesson?.status === "published" ? "Save & keep live" : "Publish"}
          </button>
        </>
      }
    >
      <div ref={body} className="tu-ed">
        <section className="tu-sect" id="tl-basic">
          <h5>Basics</h5>
          <label className="tu-f" data-err="title">
            <span>Title</span>
            <input className={`input${errs.title ? " input-error" : ""}`} value={d.title} maxLength={140} onChange={(e) => { set({ title: e.target.value }); clearErr("title"); }} placeholder="e.g. Create your first campaign" />
            {err("title")}
          </label>
          <label className="tu-f" data-err="course_id">
            <span>Guide</span>
            <select className={`input${errs.course_id ? " input-error" : ""}`} value={d.course_id} onChange={(e) => { set({ course_id: e.target.value }); clearErr("course_id"); }}>
              <option value="">Choose a guide…</option>
              {okCourses.map((c) => (
                <option key={c.id} value={c.id}>
                  {PANEL_LABEL[c.panel]} · {c.title}
                </option>
              ))}
            </select>
            {err("course_id")}
          </label>
        </section>

        <section className="tu-sect" id="tl-who">
          <h5>Who sees it</h5>
          <div className="tu-f" data-err="audience">
            <span>Panels</span>
            <div className="tu-pick">
              {TUTORIAL_PANELS.map((p) => (
                <button key={p} type="button" className={d.audience.includes(p) ? "on" : ""} aria-pressed={d.audience.includes(p)} onClick={() => { set({ audience: d.audience.includes(p) ? d.audience.filter((x) => x !== p) : [...d.audience, p] }); clearErr("audience"); }}>
                  <Check on={d.audience.includes(p)} />
                  {PANEL_LABEL[p]}
                </button>
              ))}
            </div>
            {err("audience")}
          </div>
          <div className="tu-f">
            <span>Only show to</span>
            <div className="tu-three">
              {(Object.keys(FILTER_OPTIONS) as (keyof typeof FILTER_OPTIONS)[]).map((k) => (
                <label key={k} className="tu-f sub">
                  <span>{FILTER_OPTIONS[k].label}</span>
                  <select className="input" value={d.filters[k]} onChange={(e) => set({ filters: { ...d.filters, [k]: e.target.value } })}>
                    {Object.entries(FILTER_OPTIONS[k].opts).map(([v, n]) => (
                      <option key={v} value={v}>
                        {n}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
            </div>
            <small>Leave all three on the first option to show it to everyone on the chosen panels.</small>
          </div>
        </section>

        <section className="tu-sect" id="tl-video">
          <h5>Video <small style={{ fontWeight: 400, textTransform: "none", letterSpacing: 0 }}>(optional)</small></h5>
          <label className="tu-f" data-err="video_url">
            <span>Video link</span>
            <input className={`input${errs.video_url || video.state === "error" ? " input-error" : ""}`} value={d.video_url} onChange={(e) => { set({ video_url: e.target.value }); clearErr("video_url"); }} onBlur={(e) => e.target.value !== (lesson?.video_url ?? "") && readVideo(e.target.value)} placeholder="Paste a YouTube, Vimeo, Loom or Google Drive link" />
            {errs.video_url ? err("video_url") : video.state === "error" ? <span className="tu-err">{video.msg}</span> : <small>Optional — leave it empty to publish a text guide (the steps below). Use a public or unlisted video; we read the title, thumbnail and (on Vimeo and Loom) the length.</small>}
          </label>
          {video.state === "loading" && (
            <div className="tu-vprev">
              <span className="tu-thumb lg" />
              <div>
                <b>
                  <span className="tu-spin" /> Reading the video…
                </b>
              </div>
            </div>
          )}
          {video.state === "ok" && parsed && (
            <div className="tu-vprev">
              <span className="tu-thumb lg" style={d.thumbnail_url ? { backgroundImage: `url(${d.thumbnail_url})` } : undefined}>
                <Icon name="play" size={13} />
              </span>
              <div>
                <b>{video.title || d.title || "Your video"}</b>
                <small>{PROVIDER_LABEL[parsed.provider]}{d.durText ? ` · ${d.durText} long` : ""}</small>
                {["loom", "drive"].includes(parsed.provider) && <small className="warn">This player doesn&apos;t share its time — subtitles show as a transcript to read along, and people press “Mark as done”.</small>}
              </div>
            </div>
          )}
          <div className="tu-two">
            <label className="tu-f" data-err="duration">
              <span>Length {!parsed && <small style={{ fontWeight: 400 }}>(only with a video)</small>}</span>
              <input className={`input${errs.duration ? " input-error" : ""}`} value={d.durText} onChange={(e) => { set({ durText: e.target.value }); clearErr("duration"); }} placeholder="m:ss, e.g. 2:35" inputMode="numeric" />
              {err("duration")}
            </label>
            <div className="tu-f">
              <span>Or upload a video</span>
              <button type="button" className="tu-upl" onClick={() => vidFile.current?.click()} disabled={upload !== null}>
                <Icon name="upload" size={15} /> {upload !== null ? `Uploading… ${upload}%` : "MP4, WebM or MOV · up to 500 MB"}
              </button>
              <input ref={vidFile} type="file" accept="video/mp4,video/webm,video/quicktime" hidden onChange={onUploadVideo} />
            </div>
          </div>
        </section>

        <section className="tu-sect" id="tl-steps">
          <h5>
            Steps under the video <small>· they also become the video&apos;s chapters</small>
          </h5>
          <div className="tu-list" data-err="steps">
            {d.steps.map((s, i) => (
              <div key={i} className="tu-lr">
                <span className="n">{i + 1}</span>
                <div className="pair">
                  <input className="input" value={s[0]} maxLength={80} onChange={(e) => { const st = [...d.steps]; st[i] = [e.target.value, s[1]]; set({ steps: st }); clearErr("steps"); }} placeholder="Short label" aria-label={`Step ${i + 1} label`} />
                  <input className="input" value={s[1]} maxLength={300} onChange={(e) => { const st = [...d.steps]; st[i] = [s[0], e.target.value]; set({ steps: st }); clearErr("steps"); }} placeholder="What to do" aria-label={`Step ${i + 1} text`} />
                </div>
                <span className="tu-ctl">
                  <button type="button" onClick={() => { if (i === 0) return; const st = [...d.steps]; [st[i - 1], st[i]] = [st[i], st[i - 1]]; set({ steps: st }); }} title="Move up" aria-label="Move up">
                    <Icon name="chevronUp" size={14} />
                  </button>
                  <button type="button" onClick={() => { if (i === d.steps.length - 1) return; const st = [...d.steps]; [st[i + 1], st[i]] = [st[i], st[i + 1]]; set({ steps: st }); }} title="Move down" aria-label="Move down">
                    <Icon name="chevronDown" size={14} />
                  </button>
                  <button type="button" onClick={() => d.steps.length > 1 && set({ steps: d.steps.filter((_, k) => k !== i) })} title="Remove" aria-label="Remove step">
                    <Icon name="trash" size={14} />
                  </button>
                </span>
              </div>
            ))}
            {err("steps")}
            <button type="button" className="tu-addl" onClick={() => set({ steps: [...d.steps, ["", ""]] })}>
              <Icon name="plus" size={13} /> Add a step
            </button>
          </div>
        </section>

        <section className="tu-sect" id="tl-cap">
          <h5>
            Captions <small>· subtitles on the video and a clickable transcript under it</small>
          </h5>
          <div className="tu-capbox">
            <div className="tu-cap-tabs">
              {Object.keys(d.captions).map((k) => (
                <button key={k} type="button" className={`lt${capLang === k ? " on" : ""}`} onClick={() => setCapLang(k)}>
                  {CAPTION_LANGS[k] ?? k} <i>{(d.captions[k] ?? []).length} lines</i>
                </button>
              ))}
              <select className="input tu-sel" value="" onChange={(e) => { const k = e.target.value; if (!k) return; set({ captions: { ...d.captions, [k]: [] } }); setCapLang(k); }} aria-label="Add a language">
                <option value="">+ Add language</option>
                {Object.entries(CAPTION_LANGS).filter(([k]) => !d.captions[k]).map(([k, n]) => (
                  <option key={k} value={k}>
                    {n}
                  </option>
                ))}
              </select>
              <span className="tu-sp" />
              {capLang !== "en" && (
                <button type="button" className="btn btn-secondary btn-sm tu-bad" onClick={() => { const c = { ...d.captions }; delete c[capLang]; set({ captions: c }); setCapLang("en"); }}>
                  <Icon name="trash" size={13} /> Remove {CAPTION_LANGS[capLang]?.split(" · ").pop()}
                </button>
              )}
            </div>
            <div className="tu-cap-rows" dir={RTL_LANGS.includes(capLang) ? "rtl" : "ltr"}>
              {rows.length ? (
                rows.map((r, i) => (
                  <div key={i} className="tu-crow">
                    <input className="input tm" defaultValue={fmtTime(r[0])} onBlur={(e) => { const lines = [...rows]; lines[i] = [parseTime(e.target.value), r[1]]; lines.sort((a, b) => a[0] - b[0]); set({ captions: { ...d.captions, [capLang]: lines } }); }} aria-label="Time" />
                    <input className="input" value={r[1]} maxLength={400} onChange={(e) => { const lines = [...rows]; lines[i] = [r[0], e.target.value]; set({ captions: { ...d.captions, [capLang]: lines } }); }} aria-label="Caption text" />
                    <span className="tu-ctl">
                      <button type="button" onClick={() => set({ captions: { ...d.captions, [capLang]: rows.filter((_, k) => k !== i) } })} title="Remove line" aria-label="Remove line">
                        <Icon name="trash" size={14} />
                      </button>
                    </span>
                  </div>
                ))
              ) : (
                <div className="tu-muted tu-pad">
                  {capLang === "en" ? "No captions yet — people see lines made from the steps. Upload a .vtt / .srt file, make them from the steps, or add lines." : `No ${CAPTION_LANGS[capLang]} captions yet — upload a .vtt / .srt file or add lines.`}
                </div>
              )}
            </div>
            <div className="tu-cap-f">
              <button type="button" className="tu-addl" onClick={() => set({ captions: { ...d.captions, [capLang]: [...rows, [(rows.at(-1)?.[0] ?? -5) + 5, ""]] } })}>
                <Icon name="plus" size={13} /> Add a line
              </button>
              <span className="tu-sp" />
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => capFile.current?.click()}>
                <Icon name="upload" size={13} /> Upload .vtt / .srt
              </button>
              <input ref={capFile} type="file" accept=".vtt,.srt,text/vtt" hidden onChange={onCaptionFile} />
              {capLang === "en" && (
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => set({ captions: { ...d.captions, en: captionsFromSteps(d.title, d.steps.filter((s) => s[0] || s[1]), parseTime(d.durText) || 60, pageList.find((p) => p.path === d.try_path)?.label) } })}>
                  Make from the steps
                </button>
              )}
            </div>
          </div>
        </section>

        <section className="tu-sect" id="tl-where">
          <h5>Where it shows</h5>
          <label className="tu-f">
            <span>“Try it now” button opens</span>
            <select className="input" value={d.try_path ?? ""} onChange={(e) => set({ try_path: e.target.value || null })}>
              <option value="">No button</option>
              {pageList.map((p) => (
                <option key={p.path} value={p.path}>
                  {p.label}
                </option>
              ))}
            </select>
          </label>
          <div className="tu-f">
            <span>▶ “Watch how” button on these pages</span>
            <div className="tu-pick small">
              {pageList.map((p) => {
                const on = d.watch_paths.includes(p.path);
                const other = !on ? holderOf(p.path) : null;
                return (
                  <button key={p.path} type="button" className={on ? "on" : ""} aria-pressed={on} title={other ? `Now shows “${other.title}” — ticking moves the button to this lesson` : undefined} onClick={() => set({ watch_paths: on ? d.watch_paths.filter((x) => x !== p.path) : [...d.watch_paths, p.path] })}>
                    <Check on={on} />
                    {p.label}
                    {other && <span className="tu-muted"> · taken</span>}
                  </button>
                );
              })}
            </div>
            <small>A page has one “Watch how” video. Ticking a “taken” page moves its button to this lesson when you save.</small>
          </div>
        </section>

        <section className="tu-sect" id="tl-pub">
          <h5>Publishing</h5>
          <div className="tu-row" data-err="publish_at">
            <div className="tu-seg">
              {(["draft", "published", "scheduled"] as const).map((s) => (
                <button key={s} type="button" className={d.status === s ? "on" : ""} onClick={() => set({ status: s })}>
                  {s === "draft" ? "Draft" : s === "published" ? "Published" : "Scheduled"}
                </button>
              ))}
            </div>
            {d.status === "scheduled" && <input type="datetime-local" className={`input tu-sel${errs.publish_at ? " input-error" : ""}`} value={toLocalInput(d.publish_at)} onChange={(e) => { set({ publish_at: e.target.value ? new Date(e.target.value).toISOString() : null }); clearErr("publish_at"); }} aria-label="Go live on" />}
          </div>
          {err("publish_at")}
          <small className="tu-muted">{d.status === "draft" ? "Only admins can see drafts." : d.status === "scheduled" ? "It goes live by itself at that time." : `Live for ${d.audience.map((a) => PANEL_PLURAL[a]).join(", ") || "—"} as soon as you save.`}</small>
        </section>

        {lesson && lesson.status !== "draft" && (
          <section className="tu-sect" id="tl-perf">
            <h5>Performance · last 30 days</h5>
            <div className="tu-perf">
              <div>
                <small>Views</small>
                <b>{lesson.views}</b>
              </div>
              <div>
                <small>Watched to the end</small>
                <b>{lesson.comp === null ? "—" : `${lesson.comp}%`}</b>
              </div>
              <div>
                <small>Rated helpful</small>
                <b className={lesson.up !== null && lesson.up < 75 ? "bad" : ""}>{lesson.up === null ? "—" : `${lesson.up}%`}</b>
              </div>
            </div>
            {lesson.dropAt !== null && <small className="tu-muted">Most people who stop do so at {fmtTime(lesson.dropAt)} — worth checking that part of the video.</small>}
            {fb.length ? (
              fb.map((f) => (
                <div key={f.id} className="tu-fbi">
                  <i>
                    <Icon name="warning" size={12} />
                  </i>
                  <div>
                    <b>{f.reasons.join(", ") || "Not helpful"}</b>
                    {f.note ? ` — “${f.note}”` : ""}
                    <small>
                      {f.who} · {f.when}
                    </small>
                  </div>
                </div>
              ))
            ) : (
              <small className="tu-muted">No open “not helpful” notes.</small>
            )}
          </section>
        )}
      </div>
    </SideDrawer>
  );
}

function PreviewAs({ panels, onPick }: { panels: TutorialPanel[]; onPick: (p: TutorialPanel) => void }) {
  const [p, setP] = useState<TutorialPanel>(panels[0] ?? "brand");
  const cur = panels.includes(p) ? p : (panels[0] ?? "brand");
  return (
    <span className="tu-row tight">
      <select className="input tu-sel" value={cur} onChange={(e) => setP(e.target.value as TutorialPanel)} aria-label="Preview as">
        {(panels.length ? panels : (["brand"] as TutorialPanel[])).map((x) => (
          <option key={x} value={x}>
            as {PANEL_LABEL[x]}
          </option>
        ))}
      </select>
      <button type="button" className="btn btn-secondary" onClick={() => onPick(cur)}>
        <Icon name="eye" size={14} /> Preview
      </button>
    </span>
  );
}
