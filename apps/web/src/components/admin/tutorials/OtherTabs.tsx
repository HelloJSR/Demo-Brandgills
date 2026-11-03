"use client";

import { useRouter, useSearchParams, usePathname } from "next/navigation";
import { useState, useTransition } from "react";
import { Icon } from "@/components/icons/Icon";
import { saveTutorialSettings, setFeedbackFixed, setPageTip, setWatchPage } from "@/app/admin/tutorials/actions";
import { CAPTION_LANGS, PANEL_ICON, PANEL_LABEL, PANEL_PLURAL, TUTORIAL_PANELS, fmtTime, type TutorialPanel, type TutorialSettings } from "@/lib/tutorials-shared";
import { Check, Switch, useToast, type AdminLessonRow, type FeedbackRow, type Pages, type TutorialAnalytics } from "./ui";

function useRun() {
  const router = useRouter();
  const toast = useToast();
  const [pending, start] = useTransition();
  const run = (p: Promise<{ ok: boolean; error?: string }>, msg?: string, undo?: () => Promise<unknown>) =>
    start(async () => {
      const r = await p;
      if (!r.ok) return toast(r.error ?? "Something went wrong.");
      router.refresh();
      if (msg) toast(msg, undo ? async () => { await undo(); router.refresh(); } : undefined);
    });
  return { run, pending };
}

/* ---------------- "Watch how" pages ---------------- */
export function PagesTab({ lessons, pages, settings, canEdit }: { lessons: AdminLessonRow[]; pages: Pages; settings: TutorialSettings; canEdit: boolean }) {
  const [panel, setPanel] = useState<TutorialPanel>("brand");
  const { run } = useRun();
  const list = pages[panel];
  const holder = (path: string) => lessons.find((l) => l.watch_paths.includes(path) && l.audience.includes(panel)) ?? lessons.find((l) => l.watch_paths.includes(path));
  const covered = list.filter((p) => holder(p.path)).length;
  const opts = lessons.filter((l) => l.audience.includes(panel));
  return (
    <div className="tu-stack">
      <div className="tu-tool">
        <div className="tu-seg">
          {TUTORIAL_PANELS.map((p) => (
            <button key={p} type="button" className={panel === p ? "on" : ""} onClick={() => setPanel(p)}>
              {PANEL_LABEL[p]}
            </button>
          ))}
        </div>
        <span className="tu-sp" />
        <span className="tu-muted">Pick which lesson opens from the ▶ Watch how button on each page.</span>
      </div>
      <div className="card tu-cov">
        <div>
          <small className="tu-muted">Pages with a “Watch how” video</small>
          <div className="big">
            {covered} <span>of {list.length}</span>
          </div>
        </div>
        <span className="tu-bar">
          <i className={covered === list.length ? "ok" : ""} style={{ width: `${list.length ? (covered / list.length) * 100 : 0}%` }} />
        </span>
        {covered < list.length ? <span className="tu-pill warn">{list.length - covered} page{list.length - covered > 1 ? "s" : ""} without help</span> : <span className="tu-pill ok">Every page covered</span>}
      </div>
      {!settings.panels[panel].learn && (
        <div className="tu-note warn">
          <Icon name="warning" size={15} /> The Learn page is switched off for {PANEL_PLURAL[panel]} (Settings) — these buttons don&apos;t show until it&apos;s on.
        </div>
      )}
      <div className="card tu-table">
        <div className="tu-prow head">
          <span>{PANEL_LABEL[panel]} page</span>
          <span>Lesson behind “Watch how”</span>
          <span>“New here?” tip</span>
        </div>
        {list.map((pg) => {
          const l = holder(pg.path);
          const key = `${panel}:${pg.path}`;
          const tip = settings.panels[panel].tips && !settings.tipsOff.includes(key);
          return (
            <div key={pg.path} className={`tu-prow${l ? "" : " missing"}`}>
              <span className="pg">
                <b>{pg.label}</b>
                <small>{pg.path}</small>
                {!l && <span className="tu-pill warn">No video</span>}
              </span>
              <span>
                <select
                  className="input tu-sel wide"
                  value={l?.id ?? ""}
                  disabled={!canEdit}
                  onChange={(e) => {
                    const next = e.target.value || null;
                    const prev = l?.id ?? null;
                    const name = opts.find((o) => o.id === next)?.title;
                    run(setWatchPage(pg.path, next), next ? `${pg.label} now opens “${name}”` : `${pg.label} has no “Watch how” button now`, () => setWatchPage(pg.path, prev));
                  }}
                  aria-label={`Lesson for ${pg.label}`}
                >
                  <option value="">No video</option>
                  {opts.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.title}
                      {o.status !== "published" ? ` (${o.status})` : ""}
                    </option>
                  ))}
                </select>
              </span>
              <span className="tu-tipcell">
                {l ? (
                  <>
                    <Switch on={tip} disabled={!canEdit || !settings.panels[panel].tips} label="First-visit tip" onChange={(v) => run(setPageTip(panel, pg.path, v))} />
                    {!settings.panels[panel].tips ? "Off for all pages" : tip ? "On first visit" : "Off"}
                  </>
                ) : (
                  <span className="tu-muted">—</span>
                )}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ---------------- Feedback ---------------- */
export function FeedbackTab({ feedback, lessons, canEdit, onEdit }: { feedback: FeedbackRow[]; lessons: AdminLessonRow[]; canEdit: boolean; onEdit: (id: string) => void }) {
  const [show, setShow] = useState<"open" | "fixed" | "all">("open");
  const { run } = useRun();
  const title = (id: string) => lessons.find((l) => l.id === id)?.title ?? "Lesson";
  const open = feedback.filter((f) => !f.fixed);
  const list = feedback.filter((f) => show === "all" || (show === "open" ? !f.fixed : f.fixed));
  const counts: Record<string, number> = {};
  open.forEach((f) => (f.reasons.length ? f.reasons : ["Not helpful"]).forEach((r) => (counts[r] = (counts[r] ?? 0) + 1)));
  const max = Math.max(1, ...Object.values(counts));
  const worst = Object.entries(open.reduce<Record<string, number>>((a, f) => ((a[f.lessonId] = (a[f.lessonId] ?? 0) + 1), a), {})).sort((a, b) => b[1] - a[1]).slice(0, 4);
  return (
    <div className="tu-fgrid">
      <div className="tu-stack">
        <div className="card tu-reasons">
          <h4>Why people said “not helpful”</h4>
          {Object.keys(counts).length ? (
            Object.entries(counts).sort((a, b) => b[1] - a[1]).map(([r, n]) => (
              <div key={r} className="rs">
                <div>
                  <span>{r}</span>
                  <b>{n}</b>
                </div>
                <span className="tu-bar">
                  <i className="bad" style={{ width: `${(n / max) * 100}%` }} />
                </span>
              </div>
            ))
          ) : (
            <span className="tu-muted">No open notes 🎉</span>
          )}
        </div>
        {worst.length > 0 && (
          <div className="card tu-reasons">
            <h4>Fix these first</h4>
            {worst.map(([id, n]) => (
              <button key={id} type="button" className="rs link" onClick={() => onEdit(id)}>
                <div>
                  <span>{title(id)}</span>
                  <b className="bad">{n}</b>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="tu-stack">
        <div className="tu-tool">
          <div className="tu-seg">
            {(["open", "fixed", "all"] as const).map((k) => (
              <button key={k} type="button" className={show === k ? "on" : ""} onClick={() => setShow(k)}>
                {k === "open" ? `Open (${open.length})` : k === "fixed" ? "Fixed" : "All"}
              </button>
            ))}
          </div>
          <span className="tu-sp" />
          <span className="tu-muted">Notes come from 👎 under each lesson.</span>
        </div>
        <div className="card">
          {list.length === 0 ? (
            <div className="tu-empty">
              <b>{show === "open" ? "Nothing to fix" : "No notes here"}</b>
              {show === "open" ? "Every “not helpful” note has been handled." : ""}
            </div>
          ) : (
            list.map((f) => (
              <div key={f.id} className={`tu-fitem${f.fixed ? " fixed" : ""}`}>
                <span className="fi">
                  <Icon name={f.fixed ? "check" : "warning"} size={15} />
                </span>
                <div>
                  <button type="button" className="tu-title" onClick={() => onEdit(f.lessonId)}>
                    {title(f.lessonId)}
                  </button>
                  <div className="rr">
                    {(f.reasons.length ? f.reasons : ["Not helpful"]).map((r) => (
                      <span key={r} className="tu-pill bad">
                        {r}
                      </span>
                    ))}
                  </div>
                  {f.note && <q>{f.note}</q>}
                  <div className="meta">
                    {f.who}
                    {f.panel ? ` · ${PANEL_LABEL[f.panel]}` : ""} · {f.when}
                  </div>
                </div>
                <div className="fa">
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => onEdit(f.lessonId)}>
                    <Icon name="edit" size={13} /> Open lesson
                  </button>
                  {canEdit &&
                    (f.fixed ? (
                      <button type="button" className="btn btn-secondary btn-sm" onClick={() => run(setFeedbackFixed(f.id, false))}>
                        Reopen
                      </button>
                    ) : (
                      <button type="button" className="btn btn-secondary btn-sm" onClick={() => run(setFeedbackFixed(f.id, true), "Marked as fixed", () => setFeedbackFixed(f.id, false))}>
                        <Icon name="check" size={13} /> Mark fixed
                      </button>
                    ))}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

/* ---------------- Analytics ---------------- */
export function AnalyticsTab({ a, lessons, onEdit }: { a: TutorialAnalytics; lessons: AdminLessonRow[]; onEdit: (id: string) => void }) {
  const router = useRouter();
  const path = usePathname();
  const sp = useSearchParams();
  const [pending, start] = useTransition();
  const setPeriod = (p: number) => start(() => { const q = new URLSearchParams(sp.toString()); q.set("tab", "analytics"); q.set("period", String(p)); router.push(`${path}?${q.toString()}`, { scroll: false }); });
  const delta = (d: number | null) => (d === null ? <em>no earlier data</em> : <em className={d >= 0 ? "up" : "down"}>{d >= 0 ? "▲" : "▼"} {Math.abs(d)}% vs before</em>);
  const W = 600, H = 160, max = Math.max(1, ...a.days), step = W / Math.max(1, a.days.length - 1);
  const d = a.days.map((v, i) => `${i ? "L" : "M"}${(i * step).toFixed(1)} ${(H - 10 - (v / max) * (H - 30)).toFixed(1)}`).join(" ");
  const pmax = Math.max(1, ...Object.values(a.byPanel));
  const pub = lessons.filter((l) => l.status !== "draft");
  const top = [...pub].sort((x, y) => y.views - x.views).slice(0, 5);
  const attention = pub.filter((l) => (l.comp !== null && l.comp < 60) || (l.up !== null && l.up < 75)).sort((x, y) => (x.comp ?? 100) + (x.up ?? 100) - ((y.comp ?? 100) + (y.up ?? 100))).slice(0, 5);
  return (
    <div className={`tu-stack${pending ? " tu-busy" : ""}`}>
      <div className="tu-tool">
        <div className="tu-seg">
          {[7, 30, 90].map((p) => (
            <button key={p} type="button" className={a.period === p ? "on" : ""} onClick={() => setPeriod(p)}>
              Last {p} days
            </button>
          ))}
        </div>
      </div>
      <div className="tu-kpis five">
        <div className="card tu-kpi"><small>Learners</small><b>{a.learners.toLocaleString("en-IN")}</b>{delta(a.learnersDelta)}</div>
        <div className="card tu-kpi"><small>Lesson views</small><b>{a.views.toLocaleString("en-IN")}</b>{delta(a.viewsDelta)}</div>
        <div className="card tu-kpi"><small>Watched to the end</small><b>{a.comp === null ? "—" : `${a.comp}%`}</b><em>of everyone who started</em></div>
        <div className="card tu-kpi"><small>Rated helpful</small><b>{a.up === null ? "—" : `${a.up}%`}</b><em>of all answers</em></div>
        <div className="card tu-kpi"><small>“Watch how” opens</small><b>{a.watchOpens.toLocaleString("en-IN")}</b><em>from the page buttons</em></div>
      </div>
      <div className="tu-agrid">
        <div className="card tu-chart">
          <h4>Lesson views per day</h4>
          <small>All panels · last {a.period} days</small>
          {a.views ? (
            <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label="Lesson views per day">
              {[0.25, 0.5, 0.75].map((y) => <line key={y} x1="0" x2={W} y1={H * y} y2={H * y} className="grid" />)}
              <path d={`${d} L${W} ${H} L0 ${H}Z`} className="area" />
              <path d={d} className="line" />
            </svg>
          ) : (
            <div className="tu-empty">No views yet in this period.</div>
          )}
        </div>
        <div className="card tu-chart">
          <h4>Learners by panel</h4>
          <small>People who opened at least one lesson</small>
          <div className="tu-pbars">
            {TUTORIAL_PANELS.map((p) => (
              <div key={p} className="pb">
                <div>
                  <span>
                    <Icon name={PANEL_ICON[p]} size={13} /> {PANEL_LABEL[p]}
                  </span>
                  <b>{a.byPanel[p]}</b>
                </div>
                <span className="tu-bar">
                  <i style={{ width: `${(a.byPanel[p] / pmax) * 100}%` }} />
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
      <div className="tu-agrid even">
        <div className="card tu-chart">
          <h4>Most watched</h4>
          <small>Views in the last {a.period} days</small>
          {top.length ? top.map((l, i) => (
            <button key={l.id} type="button" className="tu-trow" onClick={() => onEdit(l.id)}>
              <span className="rk">{i + 1}</span>
              <span className="nm">{l.title}</span>
              <span>{l.views}</span>
              <span className="tu-minibar">{l.comp === null ? "—" : <><span className="tu-bar"><i style={{ width: `${l.comp}%` }} /></span>{l.comp}%</>}</span>
            </button>
          )) : <div className="tu-empty">Nothing published yet.</div>}
        </div>
        <div className="card tu-chart">
          <h4>Needs attention</h4>
          <small>People stop early or say it didn&apos;t help</small>
          {attention.length ? attention.map((l, i) => (
            <button key={l.id} type="button" className="tu-trow" onClick={() => onEdit(l.id)}>
              <span className="rk">{i + 1}</span>
              <span className="nm">{l.title}</span>
              <span className="bad">{l.up !== null && l.up < 75 ? `${l.up}% helpful` : `${l.comp}% finish`}</span>
              <span className="tu-muted">{l.dropAt !== null ? `most stop at ${fmtTime(l.dropAt)}` : ""}</span>
            </button>
          )) : <div className="tu-empty">All good — no lesson needs attention.</div>}
        </div>
      </div>
    </div>
  );
}

/* ---------------- Settings ---------------- */
const ROLE_LABEL = { operations: "Operations", finance: "Finance", support: "Support", content: "Content" } as const;
export function SettingsTab({ settings, lessons, canEdit, isSuper }: { settings: TutorialSettings; lessons: AdminLessonRow[]; canEdit: boolean; isSuper: boolean }) {
  const [s, setS] = useState(settings);
  const [seen, setSeen] = useState(settings);
  if (seen !== settings) {
    setSeen(settings);
    setS(settings);
  }
  const { run, pending } = useRun();
  const dirty = JSON.stringify(s) !== JSON.stringify(settings);
  const setPanel = (p: TutorialPanel, patch: Partial<TutorialSettings["panels"][TutorialPanel]>) => setS({ ...s, panels: { ...s.panels, [p]: { ...s.panels[p], ...patch } } });
  return (
    <div className="tu-stack">
      <div className="tu-sgrid">
        {TUTORIAL_PANELS.map((p) => {
          const ps = s.panels[p];
          const intro = lessons.filter((l) => l.audience.includes(p) && l.status !== "draft");
          return (
            <div key={p} className="card tu-scard">
              <h4>
                <span className="tu-ci">
                  <Icon name={PANEL_ICON[p]} size={15} />
                </span>
                {PANEL_LABEL[p]} portal
              </h4>
              <div className="srow">
                <div>
                  <b>Show “Learn” in the sidebar</b>
                  <small>{ps.learn ? `${PANEL_PLURAL[p]} see the Learn page` : "Hidden — the page and Watch how buttons are off"}</small>
                </div>
                <Switch on={ps.learn} disabled={!canEdit} label="Show Learn" onChange={(v) => setPanel(p, { learn: v })} />
              </div>
              <div className="srow">
                <div>
                  <b>“Start here” banner</b>
                  <small>Welcome video and progress at the top of Learn</small>
                </div>
                <Switch on={ps.banner} disabled={!canEdit} label="Start here banner" onChange={(v) => setPanel(p, { banner: v })} />
              </div>
              <div className="srow">
                <div>
                  <b>Intro video</b>
                  <small>Shown in the “Start here” banner</small>
                </div>
                <select className="input tu-sel" value={ps.intro ?? ""} disabled={!canEdit} onChange={(e) => setPanel(p, { intro: e.target.value || null })} aria-label="Intro video">
                  <option value="">First lesson</option>
                  {intro.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.title}
                    </option>
                  ))}
                </select>
              </div>
              <div className="srow">
                <div>
                  <b>“New here?” tips</b>
                  <small>First-visit tip next to Watch how buttons</small>
                </div>
                <Switch on={ps.tips} disabled={!canEdit} label="New here tips" onChange={(v) => setPanel(p, { tips: v })} />
              </div>
            </div>
          );
        })}
      </div>
      <div className="card tu-scard">
        <h4>
          <span className="tu-ci">
            <Icon name="settings" size={15} />
          </span>
          Everywhere
        </h4>
        <div className="srow">
          <div>
            <b>Default caption language</b>
            <small>Users can still switch under each video</small>
          </div>
          <select className="input tu-sel" value={s.lang} disabled={!canEdit} onChange={(e) => setS({ ...s, lang: e.target.value })} aria-label="Default caption language">
            {Object.entries(CAPTION_LANGS).map(([k, n]) => (
              <option key={k} value={k}>
                {n}
              </option>
            ))}
          </select>
        </div>
        <div className="srow">
          <div>
            <b>Let people copy and download transcripts</b>
            <small>Buttons above the transcript</small>
          </div>
          <Switch on={s.download} disabled={!canEdit} label="Transcript download" onChange={(v) => setS({ ...s, download: v })} />
        </div>
        <div className="srow">
          <div>
            <b>Ask “Was this helpful?”</b>
            <small>👍 / 👎 under every lesson — notes land in Feedback</small>
          </div>
          <Switch on={s.helpful} disabled={!canEdit} label="Helpful question" onChange={(v) => setS({ ...s, helpful: v })} />
        </div>
        <div className="srow">
          <div>
            <b>Who can edit tutorials</b>
            <small>{isSuper ? "Super admins always can. Others only see the numbers." : "Only a super admin can change this."}</small>
          </div>
          <div className="tu-pick small">
            {(Object.keys(ROLE_LABEL) as (keyof typeof ROLE_LABEL)[]).map((k) => (
              <button key={k} type="button" className={s.roles[k] ? "on" : ""} disabled={!isSuper} onClick={() => setS({ ...s, roles: { ...s.roles, [k]: !s.roles[k] } })} aria-pressed={s.roles[k]}>
                <Check on={s.roles[k]} />
                {ROLE_LABEL[k]}
              </button>
            ))}
          </div>
        </div>
      </div>
      {dirty && canEdit && (
        <div className="tu-savebar">
          <span>You have unsaved changes</span>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setS(settings)}>
            Discard
          </button>
          <button type="button" className="btn btn-gold btn-sm" disabled={pending} onClick={() => run(saveTutorialSettings(s), "Settings saved")}>
            {pending ? "Saving…" : "Save changes"}
          </button>
        </div>
      )}
    </div>
  );
}
