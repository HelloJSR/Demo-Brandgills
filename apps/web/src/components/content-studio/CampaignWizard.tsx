"use client";

import { useEffect, useMemo, useState, useSyncExternalStore, useTransition, type KeyboardEvent, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Icon, type IconName } from "@/components/icons/Icon";
import { Modal } from "@/components/ui/Modal";
import { DatePicker } from "@/components/ui/DatePicker";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { HtmlThumb, MiniEmail } from "@/components/content-studio/EmailThumbs";
import { WaBubble, WaPhone } from "@/components/whatsapp/WaBubble";
import { VariableFields, emptyValues, templateError, type Values } from "@/components/whatsapp/WaCampaignWizard";
import { launchWizardCampaign } from "@/lib/actions/campaign-wizard";
import { sendTemplateTest } from "@/lib/actions/studio-email-send";
import { fillEmail } from "@/lib/email-suite/types";
import { dynamicButtons, headerNeedsValue, renderTemplate, templateVariables } from "@/lib/whatsapp/types";
import type { StudioTemplate } from "@/lib/content-studio/email-types";
import type { WaTemplate } from "@/lib/whatsapp/types";
import type { CampaignPerson, CampaignWizardData, WizardChannel } from "@/lib/content-studio/campaign-wizard-types";

// AI Content Studio → New campaign. Six steps: Run cause (Instant or Schedule), Configure
// (the date and time, or a switch to schedule after all), Targeting (who gets it), Content
// (Email or WhatsApp, with how many of them each one reaches), Template (grid by default),
// Review (then Send now or Schedule). A draft is kept in this browser.

const STEPS = ["Run cause", "Configure", "Targeting", "Content", "Template", "Review"];
const SAMPLE = { name: "Aditi Sharma", phone: "919876543210" };
const MAX_DAYS = 90;
const PEOPLE_SHOWN = 200;

const pad = (n: number) => String(n).padStart(2, "0");
const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const fmt = (n: number) => n.toLocaleString("en-IN");
const TIMES = Array.from({ length: 96 }, (_, i) => {
  const h = Math.floor(i / 4);
  const m = pad((i % 4) * 15);
  return { value: `${pad(h)}:${m}`, label: `${h % 12 || 12}:${m} ${h < 12 ? "am" : "pm"}` };
});
const longWhen = (d: Date) => d.toLocaleString("en-IN", { weekday: "short", day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", hour12: true });
const shortWhen = (d: Date) => d.toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true });
const clock = (d: Date) => d.toLocaleString("en-IN", { hour: "numeric", minute: "2-digit", hour12: true });

function fromNow(d: Date, now: number): string {
  const m = Math.round((d.getTime() - now) / 60_000);
  if (m < 60) return `in ${m} minute${m === 1 ? "" : "s"}`;
  const h = Math.round(m / 60);
  if (h < 24) return `in about ${h} hour${h === 1 ? "" : "s"}`;
  const days = Math.round(h / 24);
  return `in ${days} day${days === 1 ? "" : "s"}`;
}

/** One-click times on the Configure step. */
function quickTimes(now: number): [string, string, string][] {
  const d = new Date(now);
  const next = new Date(Math.ceil((now + 60 * 60_000) / (15 * 60_000)) * 15 * 60_000);
  const day = (add: number) => {
    const x = new Date(d);
    x.setDate(d.getDate() + add);
    return ymd(x);
  };
  const nextDow = (dow: number) => ((dow - d.getDay() + 7) % 7) || 7;
  return [
    ["In 1 hour", ymd(next), `${pad(next.getHours())}:${pad(next.getMinutes())}`],
    ["Tomorrow, 10 am", day(1), "10:00"],
    ["Saturday, 9 am", day(nextDow(6)), "09:00"],
    ["Monday, 10 am", day(nextDow(1)), "10:00"],
  ];
}

// The clock, to the minute (0 until the page is running in the browser).
const subscribeClock = (cb: () => void) => {
  const t = setInterval(cb, 20_000);
  return () => clearInterval(t);
};
const minuteNow = () => Math.floor(Date.now() / 60_000) * 60_000;
const useNow = () => useSyncExternalStore(subscribeClock, minuteNow, () => 0);

function zoneLabel(): string {
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return tz === "Asia/Kolkata" || tz === "Asia/Calcutta" ? "India (IST)" : `${tz.replace(/_/g, " ")} (your time)`;
}

const initials = (p: CampaignPerson) =>
  (p.name || p.email || "?")
    .split(/[\s@.]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join("");

type Run = "instant" | "schedule";
type AudMode = "all" | "tags" | "people";

interface WState {
  step: number;
  reached: number;
  name: string;
  run: Run | null;
  date: string;
  time: string;
  aud: AudMode;
  tags: string[];
  exclude: string[];
  showExclude: boolean;
  picked: string[];
  ch: WizardChannel | null;
  tplId: string | null;
  waValues: Values;
}
interface SavedDraft {
  w: WState;
  savedAt: number;
}
type ModalState = { kind: "preview"; id: string } | { kind: "confirm" } | { kind: "leave" } | null;
interface Done {
  scheduled: boolean;
  people: number;
  at: Date | null;
  id: string;
  message: string;
}

/** A WhatsApp template with variables, a header to fill or link buttons asks for their values. */
const needsFill = (t: WaTemplate) => templateVariables(t.body).length > 0 || headerNeedsValue(t) || dynamicButtons(t.buttons).length > 0;

const NO_VALUES: Values = { variables: {}, headerValue: "", buttonValues: [] };

function readDraft(key: string): SavedDraft | null {
  if (typeof window === "undefined") return null;
  try {
    const d = JSON.parse(window.localStorage.getItem(key) ?? "null") as SavedDraft | null;
    return d && d.w && typeof d.savedAt === "number" ? d : null;
  } catch {
    return null;
  }
}

export interface CampaignWizardProps extends CampaignWizardData {
  /** The studio's address in this portal (/brand/ai-studio or /agency/ai-studio). */
  base: string;
  /** Who the browser draft belongs to. */
  draftKey: string;
  initialChannel: WizardChannel | null;
  canSend: boolean;
}

export function CampaignWizard(props: CampaignWizardProps) {
  const { base, draftKey, initialChannel, canSend, brandName, people, truncated, emailTemplates, waTemplates, emailBlocked, whatsappBlocked, cost, balance, emailRemainingToday, testEmail, whatsappTestMode } = props;
  const router = useRouter();
  const now = useNow();
  const storageKey = `bg-campaign-draft:${draftKey}`;

  const [w, setW] = useState<WState>(() => {
    const t = new Date(Date.now() + 86_400_000);
    return {
      step: 0,
      reached: 0,
      name: `Campaign ${shortWhen(new Date())}`,
      run: null,
      date: ymd(t),
      time: "10:00",
      aud: "all",
      tags: [],
      exclude: [],
      showExclude: false,
      picked: [],
      ch: initialChannel && !(initialChannel === "email" ? emailBlocked : whatsappBlocked) ? initialChannel : null,
      tplId: null,
      waValues: NO_VALUES,
    };
  });
  const [draft, setDraft] = useState<SavedDraft | null>(() => readDraft(storageKey));
  const [dirty, setDirty] = useState(false);
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const [editingName, setEditingName] = useState(false);
  const [pq, setPq] = useState("");
  const [layout, setLayout] = useState<"grid" | "list">("grid");
  const [tq, setTq] = useState("");
  const [ttag, setTtag] = useState("");
  const [test, setTest] = useState(testEmail);
  const [err, setErr] = useState("");
  const [modal, setModal] = useState<ModalState>(null);
  const [done, setDone] = useState<Done | null>(null);
  const [toast, setToast] = useState("");
  const [pending, start] = useTransition();
  const [testing, startTest] = useTransition();

  /** Every change to the campaign marks the draft unsaved. */
  const set = (patch: Partial<WState>) => {
    setW((cur) => ({ ...cur, ...patch }));
    setDirty(true);
    setErr("");
  };

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(""), 2600);
    return () => clearTimeout(t);
  }, [toast]);

  // Leaving the page with unsaved changes asks first.
  useEffect(() => {
    if (!dirty || done) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty, done]);

  // ---- Derived ---------------------------------------------------------------
  const tagCounts = useMemo(() => {
    const m = new Map<string, { tag: string; n: number }>();
    for (const p of people)
      for (const t of p.tags) {
        const k = t.toLowerCase();
        const cur = m.get(k);
        if (cur) cur.n++;
        else m.set(k, { tag: t, n: 1 });
      }
    return [...m.values()].sort((a, b) => b.n - a.n || a.tag.localeCompare(b.tag));
  }, [people]);

  const audience = useMemo(() => {
    const has = (p: CampaignPerson, list: string[]) => {
      const set = new Set(list.map((t) => t.toLowerCase()));
      return p.tags.some((t) => set.has(t.toLowerCase()));
    };
    const picked = new Set(w.picked);
    let list = w.aud === "all" ? people : w.aud === "tags" ? people.filter((p) => has(p, w.tags)) : people.filter((p) => picked.has(p.key));
    if (w.aud !== "people" && w.exclude.length) list = list.filter((p) => !has(p, w.exclude));
    return { list, email: list.filter((p) => p.emailId).length, wa: list.filter((p) => p.waId).length };
  }, [people, w.aud, w.tags, w.exclude, w.picked]);

  const reach = w.ch === "email" ? audience.email : w.ch === "whatsapp" ? audience.wa : audience.list.length;
  const sendAt = w.run === "schedule" ? new Date(`${w.date}T${w.time}:00`) : null;
  const emailTpl = w.ch === "email" ? (emailTemplates.find((t) => t.id === w.tplId) ?? null) : null;
  const waTpl = w.ch === "whatsapp" ? (waTemplates.find((t) => t.id === w.tplId) ?? null) : null;
  const tplName = emailTpl?.name ?? waTpl?.name ?? null;
  const chLabel = (ch: WizardChannel | null) => (ch === "email" ? "Email" : "WhatsApp");
  const audLabel =
    (w.aud === "all" ? "All customers" : w.aud === "tags" ? (w.tags.length ? `Tagged ${w.tags.join(", ")}` : "No tag chosen yet") : `${fmt(w.picked.length)} picked by hand`) +
    (w.exclude.length && w.aud !== "people" ? `, except ${w.exclude.join(", ")}` : "");
  const channelBlocked = (ch: WizardChannel) => (ch === "email" ? emailBlocked : whatsappBlocked);

  /** Why a step can't continue yet ("" = ready). */
  const blocked = (step: number): string => {
    if (step === 0) return w.run ? "" : "Choose how this campaign runs.";
    if (step === 1) {
      if (w.run !== "schedule" || !sendAt) return "";
      if (!w.date || Number.isNaN(sendAt.getTime())) return "Pick a date and time.";
      if (now && sendAt.getTime() < now + 5 * 60_000) return "Pick a time at least 5 minutes from now.";
      if (now && sendAt.getTime() > now + MAX_DAYS * 86_400_000) return `Pick a time within the next ${MAX_DAYS} days.`;
      return "";
    }
    if (step === 2) {
      if (w.aud === "tags" && !w.tags.length) return "Choose at least one tag.";
      if (w.aud === "people" && !w.picked.length) return "Pick at least one person.";
      return audience.list.length ? "" : "Nobody matches this audience.";
    }
    if (step === 3) {
      if (!w.ch) return "Choose Email or WhatsApp.";
      return channelBlocked(w.ch) || (reach ? "" : `Nobody in this audience can get ${chLabel(w.ch)}.`);
    }
    if (step === 4) {
      if (!w.tplId || (!emailTpl && !waTpl)) return "Choose a template.";
      return waTpl ? templateError(waTpl, w.waValues) : "";
    }
    return "";
  };
  const firstBlocked = () => [0, 1, 2, 3, 4].find((s) => blocked(s));

  // ---- Moving between steps ----------------------------------------------------
  const toTop = () => document.querySelector(".content")?.scrollTo({ top: 0, behavior: "smooth" });
  const goto = (i: number) => {
    if (i > w.reached) return;
    setW((cur) => ({ ...cur, step: i }));
    setErr("");
    toTop();
  };
  const next = () => {
    const why = blocked(w.step);
    if (why) return setErr(why);
    setW((cur) => ({ ...cur, step: cur.step + 1, reached: Math.max(cur.reached, cur.step + 1) }));
    setErr("");
    toTop();
  };
  const prev = () => goto(Math.max(0, w.step - 1));
  const launch = () => {
    const bad = firstBlocked();
    if (bad !== undefined) {
      setW((cur) => ({ ...cur, step: bad }));
      setErr(blocked(bad));
      return;
    }
    if (!canSend) return setErr("Your role can't send campaigns. Ask a workspace admin for editor access.");
    setModal({ kind: "confirm" });
  };

  const saveDraft = () => {
    const at = Date.now();
    try {
      window.localStorage.setItem(storageKey, JSON.stringify({ w, savedAt: at } satisfies SavedDraft));
      setSavedAt(at);
      setDirty(false);
      setDraft(null);
      setToast("Draft saved in this browser");
      return true;
    } catch {
      setToast("Couldn't save the draft in this browser");
      return false;
    }
  };
  const resume = (d: SavedDraft) => {
    setW({ ...d.w, step: Math.min(d.w.step, d.w.reached) });
    setSavedAt(d.savedAt);
    setDraft(null);
    setDirty(false);
  };
  const dropDraft = () => {
    window.localStorage.removeItem(storageKey);
    setDraft(null);
  };
  const backHref = `${base}/${w.ch === "whatsapp" ? "messaging" : "emails"}`;
  const leave = () => (dirty ? setModal({ kind: "leave" }) : router.push(backHref));

  const confirmSend = () => {
    const ids = audience.list.map((p) => (w.ch === "email" ? p.emailId : p.waId)).filter((x): x is string => !!x);
    start(async () => {
      const res = await launchWizardCampaign({
        name: w.name,
        channel: w.ch as WizardChannel,
        templateId: w.tplId ?? "",
        scheduledAt: sendAt ? sendAt.toISOString() : null,
        audience: { mode: w.aud, tags: w.tags, exclude: w.exclude, picked: [] },
        ids,
        wa: w.ch === "whatsapp" ? w.waValues : undefined,
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      });
      setModal(null);
      if ("error" in res) {
        setErr(res.error);
        return;
      }
      window.localStorage.removeItem(storageKey);
      setDirty(false);
      setDone({ scheduled: !!sendAt, people: ids.length, at: sendAt, id: res.id, message: res.success });
      toTop();
    });
  };

  const sendTest = () => {
    if (!emailTpl) return;
    startTest(async () => {
      const res = await sendTemplateTest(emailTpl.id, test);
      setToast(res?.error ?? res?.success ?? "Test sent");
    });
  };

  const pickTemplate = (id: string) => {
    if (w.ch === "whatsapp") set({ tplId: id, waValues: id === w.tplId ? w.waValues : emptyValues(waTemplates.find((t) => t.id === id)) });
    else set({ tplId: id });
  };
  const onKeyPick = (e: KeyboardEvent, id: string) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      pickTemplate(id);
    }
  };

  // Not rendered on the server: dates and the draft come from this browser.
  if (!now) return <div className="ncw ncw-loading" aria-busy="true" />;

  if (done) {
    const href = `${base}/${w.ch === "whatsapp" ? "messaging" : "emails"}/campaigns/${done.id}`;
    return (
      <div className="ncw">
        <section className="ncw-card ncw-done">
          <span className="big">
            <Icon name={done.scheduled ? "clock" : "checkCircle"} size={34} />
          </span>
          <h2>{done.scheduled ? "Campaign scheduled" : "Campaign is on its way"}</h2>
          <p>
            {done.scheduled && done.at ? (
              <>
                <b>{w.name}</b> goes to {fmt(done.people)} {done.people === 1 ? "person" : "people"} by {chLabel(w.ch)} on <b>{longWhen(done.at)}</b>. You can cancel it from the campaign list until then.
              </>
            ) : (
              <>
                <b>{w.name}</b> is going out to {fmt(done.people)} {done.people === 1 ? "person" : "people"} by {chLabel(w.ch)}. Numbers show on the campaign as they come in.
              </>
            )}
          </p>
          {w.ch === "whatsapp" && whatsappTestMode && <p className="ncw-note">WhatsApp is in test mode: messages wait until BrandGills&apos; WhatsApp line is connected.</p>}
          <div className="acts">
            <button type="button" className="btn btn-secondary" onClick={() => window.location.reload()}>
              <Icon name="plus" size={14} /> Create another
            </button>
            {done.id && (
              <Link href={href} className="btn ncw-go">
                <Icon name="reports" size={14} /> View campaign
              </Link>
            )}
          </div>
        </section>
      </div>
    );
  }

  const last = w.step === STEPS.length - 1;
  const why = blocked(w.step);
  const goLabel = last ? (w.run === "schedule" ? "Schedule" : "Send now") : "Continue";
  const goIcon: IconName = last ? (w.run === "schedule" ? "clock" : "send") : "arrowRight";
  const goBtn = (footer: boolean) => (
    <button type="button" className="btn ncw-go" onClick={last ? launch : next} aria-disabled={why ? true : undefined} title={why || undefined} disabled={pending}>
      {last ? (
        <>
          <Icon name={goIcon} size={14} />
          {footer ? (w.run === "schedule" && sendAt ? `Schedule for ${shortWhen(sendAt)}` : `Send now to ${fmt(reach)}`) : goLabel}
        </>
      ) : (
        <>
          {goLabel} <Icon name="arrowRight" size={14} />
        </>
      )}
    </button>
  );

  // ---- Steps ---------------------------------------------------------------------
  const stepRun = () => {
    const RUN: Record<Run, { ic: IconName; t: string; s: string; good: string; when: string }> = {
      instant: { ic: "send", t: "Instant", s: "Goes out as soon as you press Send", good: "Today's offers, flash sales, quick updates", when: "Right after you press Send on the last step" },
      schedule: { ic: "clock", t: "Schedule", s: "Goes out on a date and time you pick", good: "Weekend offers, festive campaigns, newsletters", when: "On the date and time you set in the next step" },
    };
    const sel = w.run ? RUN[w.run] : null;
    return (
      <>
        <Head title="How should this campaign run?" sub="The next step only asks for what this choice needs." />
        <div className="ncw-opts" role="radiogroup" aria-label="How it runs">
          {(Object.keys(RUN) as Run[]).map((k) => (
            <button key={k} type="button" role="radio" aria-checked={w.run === k} className={`ncw-opt${w.run === k ? " on" : ""}`} onClick={() => set({ run: k })}>
              <span className="rd" />
              <span className="ic">
                <Icon name={RUN[k].ic} size={18} />
              </span>
              <span className="tx">
                <b>{RUN[k].t}</b>
                <span>{RUN[k].s}</span>
              </span>
            </button>
          ))}
        </div>
        {sel && (
          <div className="ncw-tiles">
            <div className="ncw-tile">
              <small>When it goes</small>
              <b>{sel.when}</b>
            </div>
            <div className="ncw-tile">
              <small>Good for</small>
              <b>{sel.good}</b>
            </div>
          </div>
        )}
      </>
    );
  };

  const stepConfigure = () => {
    const sched = w.run === "schedule";
    const bad = sched ? blocked(1) : "";
    const sw = (
      <div className="ncw-switchrow">
        <span className="tx">
          <b>Schedule for later</b>
          <span>{sched ? "Turn off to send it right away instead." : "Turn on to pick a date and time instead of sending now."}</span>
        </span>
        <button type="button" className="ncw-sw" role="switch" aria-checked={sched} aria-label="Schedule for later" onClick={() => set({ run: sched ? "instant" : "schedule" })} />
      </div>
    );
    if (!sched) {
      return (
        <>
          <Head title="Send right away" sub="Nothing to set up: it starts the moment you press Send on the last step." />
          <div className="ncw-now">
            <span className="big">
              <Icon name="send" size={22} />
            </span>
            <span className="tx">
              <b>Instant</b>
              <span>
                If you send now, it goes out at about <b>{clock(new Date(now))}</b> today. Most people get it within a few minutes.
              </span>
            </span>
          </div>
          {sw}
        </>
      );
    }
    return (
      <>
        <Head title="When should it go out?" sub="Pick a date and time. You can still cancel it from the campaign list before then." />
        {sw}
        <div className="ncw-row2">
          <div className="field">
            <label htmlFor="ncw-date">Date</label>
            <DatePicker id="ncw-date" name="send_date" value={w.date} onChange={(v) => set({ date: v })} min={ymd(new Date(now))} max={ymd(new Date(now + MAX_DAYS * 86_400_000))} placeholder="Pick a date" />
          </div>
          <div className="field">
            <label>Time</label>
            <CustomSelect value={w.time} onChange={(v) => set({ time: v })} options={TIMES} ariaLabel="Send time" icon="clock" />
          </div>
        </div>
        <div className="ncw-quickwrap">
          <p className="ncw-sub">Quick picks</p>
          <div className="ncw-chips">
            {quickTimes(now).map(([label, d, t]) => (
              <button key={label} type="button" className={`st-chip${w.date === d && w.time === t ? " on" : ""}`} onClick={() => set({ date: d, time: t })}>
                {label}
              </button>
            ))}
          </div>
        </div>
        <div className={`ncw-when${bad ? " bad" : ""}`}>
          <Icon name={bad ? "warning" : "clock"} size={16} />
          <span>
            {bad || (sendAt ? (
              <>
                Goes out <b>{longWhen(sendAt)}</b>, {fromNow(sendAt, now)}. Time zone: {zoneLabel()}.
              </>
            ) : null)}
          </span>
        </div>
      </>
    );
  };

  const stepTarget = () => {
    const MODES: [AudMode, IconName, string, string][] = [
      ["all", "users", "All customers", `${fmt(people.length)} ${people.length === 1 ? "person" : "people"}`],
      ["tags", "flag", "By tags", tagCounts.length ? `${tagCounts.length} tag${tagCounts.length === 1 ? "" : "s"}` : "No tags yet"],
      ["people", "check", "Pick people", "Choose one by one"],
    ];
    const toggle = (list: string[], t: string) => (list.some((x) => x.toLowerCase() === t.toLowerCase()) ? list.filter((x) => x.toLowerCase() !== t.toLowerCase()) : [...list, t]);
    const inList = (list: string[], t: string) => list.some((x) => x.toLowerCase() === t.toLowerCase());
    const q = pq.trim().toLowerCase();
    const matches = w.aud === "people" ? (q ? people.filter((p) => `${p.name} ${p.email ?? ""} ${p.phone ?? ""} ${p.tags.join(" ")}`.toLowerCase().includes(q)) : people) : [];
    const shown = matches.slice(0, PEOPLE_SHOWN);
    const picked = new Set(w.picked);
    const allShown = shown.length > 0 && shown.every((p) => picked.has(p.key));
    return (
      <>
        <Head title="Who should get it?" sub="Pick your audience. On the next step you'll see how many of them can get email or WhatsApp." />
        {!people.length ? (
          <div className="ncw-empty">
            <Icon name="users" size={22} />
            <span>No customers yet. Add customers under Emails or contacts under Messaging, then come back.</span>
          </div>
        ) : (
          <>
            <div className="ncw-opts three" role="radiogroup" aria-label="Audience">
              {MODES.map(([k, ic, t, s]) => (
                <button key={k} type="button" role="radio" aria-checked={w.aud === k} className={`ncw-opt${w.aud === k ? " on" : ""}`} onClick={() => set({ aud: k })}>
                  <span className="ic">
                    <Icon name={ic} size={18} />
                  </span>
                  <span className="tx">
                    <b>{t}</b>
                    <span>{s}</span>
                  </span>
                </button>
              ))}
            </div>
            {w.aud === "tags" && (
              <div className="ncw-panel">
                <div className="ncw-panel-top">
                  <span>
                    Customers with <b>any</b> of these tags
                  </span>
                  <span className="sp" />
                  {w.tags.length > 0 && (
                    <button type="button" className="ncw-link" onClick={() => set({ tags: [] })}>
                      Clear
                    </button>
                  )}
                </div>
                {tagCounts.length ? (
                  <div className="ncw-chips">
                    {tagCounts.map(({ tag, n }) => (
                      <button key={tag} type="button" className={`st-chip${inList(w.tags, tag) ? " on" : ""}`} aria-pressed={inList(w.tags, tag)} onClick={() => set({ tags: toggle(w.tags, tag) })}>
                        {inList(w.tags, tag) && <Icon name="check" size={12} />}
                        {tag} <span className="n">{fmt(n)}</span>
                      </button>
                    ))}
                  </div>
                ) : (
                  <span className="ncw-muted">Your customers have no tags yet. Add tags under Emails → Customers or Messaging → Contacts.</span>
                )}
              </div>
            )}
            {w.aud === "people" && (
              <div className="ncw-panel">
                <div className="ncw-panel-top">
                  <div className="ncw-search">
                    <Icon name="search" size={14} />
                    <input value={pq} onChange={(e) => setPq(e.target.value)} placeholder="Search by name, email, phone or tag" aria-label="Search customers" autoComplete="off" />
                  </div>
                  <button
                    type="button"
                    className="ncw-link"
                    onClick={() => {
                      const keys = new Set(shown.map((p) => p.key));
                      set({ picked: allShown ? w.picked.filter((k) => !keys.has(k)) : [...new Set([...w.picked, ...keys])] });
                    }}
                  >
                    {allShown ? "Unselect shown" : "Select shown"}
                  </button>
                </div>
                <div className="ncw-people">
                  {shown.length ? (
                    shown.map((p) => {
                      const on = picked.has(p.key);
                      return (
                        <button key={p.key} type="button" className={`ncw-person${on ? " on" : ""}`} aria-pressed={on} onClick={() => set({ picked: on ? w.picked.filter((k) => k !== p.key) : [...w.picked, p.key] })}>
                          <span className="ncw-box">{on && <Icon name="check" size={12} />}</span>
                          <span className="ncw-av">{initials(p)}</span>
                          <span className="tx">
                            <b>{p.name || p.email || p.phone}</b>
                            <small>
                              {[p.email, p.phone ? `+${p.phone}` : null].filter(Boolean).join(" · ")}
                              {p.tags.length ? ` · ${p.tags.join(", ")}` : ""}
                            </small>
                          </span>
                          <span className="ncw-has">
                            <span className={p.emailId ? "" : "no"} title={p.emailId ? "Gets email" : "No email"}>
                              <Icon name="mail" size={12} />
                            </span>
                            <span className={p.waId ? "" : "no"} title={p.waId ? "Opted in on WhatsApp" : "Not on WhatsApp"}>
                              <Icon name="chatDouble" size={12} />
                            </span>
                          </span>
                        </button>
                      );
                    })
                  ) : (
                    <div className="ncw-empty">Nobody matches “{pq}”.</div>
                  )}
                </div>
                <small className="ncw-muted">
                  {fmt(w.picked.length)} picked{matches.length > PEOPLE_SHOWN ? ` · showing the first ${PEOPLE_SHOWN} of ${fmt(matches.length)}, search to find more` : ""}
                </small>
              </div>
            )}
            {w.aud !== "people" &&
              tagCounts.length > 0 &&
              (w.showExclude || w.exclude.length ? (
                <div className="ncw-panel">
                  <div className="ncw-panel-top">
                    <span>Leave out customers tagged</span>
                    <span className="sp" />
                    {w.exclude.length > 0 && (
                      <button type="button" className="ncw-link" onClick={() => set({ exclude: [] })}>
                        Clear
                      </button>
                    )}
                  </div>
                  <div className="ncw-chips">
                    {tagCounts.map(({ tag, n }) => (
                      <button key={tag} type="button" className={`st-chip${inList(w.exclude, tag) ? " on" : ""}`} aria-pressed={inList(w.exclude, tag)} onClick={() => set({ exclude: toggle(w.exclude, tag) })}>
                        {inList(w.exclude, tag) && <Icon name="close" size={12} />}
                        {tag} <span className="n">{fmt(n)}</span>
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <button type="button" className="ncw-link ncw-link-start" onClick={() => set({ showExclude: true })}>
                  + Leave out customers with a tag
                </button>
              ))}
            <div className="ncw-reach">
              <div>
                <small>
                  <Icon name="users" size={13} /> In this audience
                </small>
                <b>{fmt(audience.list.length)}</b>
              </div>
              <div>
                <small>
                  <Icon name="mail" size={13} /> Can get email
                </small>
                <b>{fmt(audience.email)}</b>
              </div>
              <div>
                <small>
                  <Icon name="chatDouble" size={13} /> Opted in on WhatsApp
                </small>
                <b>{fmt(audience.wa)}</b>
              </div>
            </div>
            {truncated && <span className="ncw-muted">You have more than 20,000 customers on a list: the first 20,000 are shown here.</span>}
          </>
        )}
      </>
    );
  };

  const stepContent = () => {
    const CH: [WizardChannel, IconName, string, number, string, string][] = [
      ["email", "mail", "Email", audience.email, `${fmt(audience.email)} of ${fmt(audience.list.length)} people can get email`, "Designed emails · opens and clicks tracked"],
      ["whatsapp", "chatDouble", "WhatsApp", audience.wa, `${fmt(audience.wa)} of ${fmt(audience.list.length)} people opted in`, "Approved messages only · reads and replies tracked"],
    ];
    return (
      <>
        <Head title="How should it reach them?" sub="Choose the channel. Next you'll pick one of its templates." />
        <div className="ncw-opts" role="radiogroup" aria-label="Channel">
          {CH.map(([k, ic, t, n, s, note]) => {
            const off = channelBlocked(k);
            return (
              <button
                key={k}
                type="button"
                role="radio"
                aria-checked={w.ch === k}
                className={`ncw-opt${w.ch === k ? " on" : ""}`}
                disabled={!!off || !n}
                onClick={() => set({ ch: k, tplId: w.ch === k ? w.tplId : null, waValues: w.ch === k ? w.waValues : NO_VALUES })}
              >
                <span className="rd" />
                <span className="ic">
                  <Icon name={ic} size={18} />
                </span>
                <span className="tx">
                  <b>{t}</b>
                  <span>{off || s}</span>
                  {!off && <em>{note}</em>}
                </span>
              </button>
            );
          })}
        </div>
        {w.ch && (
          <div className="ncw-tiles">
            <div className="ncw-tile">
              <small>Will get it</small>
              <b>
                {fmt(reach)} {w.ch === "email" ? "people with an email" : "people opted in on WhatsApp"}
              </b>
            </div>
            <div className="ncw-tile">
              <small>Left out</small>
              <b>
                {fmt(audience.list.length - reach)} {w.ch === "email" ? "without an email (or unsubscribed)" : "not on WhatsApp (or opted out)"}
              </b>
            </div>
          </div>
        )}
        {w.ch === "email" && emailRemainingToday !== null && reach > emailRemainingToday && (
          <div className="ncw-when bad">
            <Icon name="warning" size={16} />
            <span>
              Your account can send {fmt(emailRemainingToday)} more emails today. Choose a smaller audience, or schedule it for another day.
            </span>
          </div>
        )}
      </>
    );
  };

  const stepTemplate = () => {
    const wa = w.ch === "whatsapp";
    const list: (StudioTemplate | WaTemplate)[] = wa ? waTemplates : emailTemplates;
    const tagsOf = (t: StudioTemplate | WaTemplate) => (wa ? [(t as WaTemplate).category === "utility" ? "Utility" : "Marketing"] : (t as StudioTemplate).tags);
    const sub = (t: StudioTemplate | WaTemplate) => (wa ? (t as WaTemplate).body.replace(/\s+/g, " ") : fillEmail((t as StudioTemplate).subject, { name: SAMPLE.name, brandName }));
    const chips = [...new Set(list.flatMap(tagsOf))];
    const q = tq.trim().toLowerCase();
    const shown = list.filter((t) => (!ttag || tagsOf(t).includes(ttag)) && (!q || `${t.name} ${sub(t)}`.toLowerCase().includes(q)));
    const newHref = wa ? `${base}/messaging?create=message` : `${base}/emails?view=templates&create=email`;
    const thumb = (t: StudioTemplate | WaTemplate) =>
      wa ? (
        <span className="cmsg-chat" aria-hidden>
          <WaBubble direction="in" headerType={(t as WaTemplate).header_type} header={(t as WaTemplate).header_text} headerMedia={(t as WaTemplate).header_media_url} body={(t as WaTemplate).body} footer={(t as WaTemplate).footer} buttons={(t as WaTemplate).buttons} />
        </span>
      ) : (t as StudioTemplate).html ? (
        <HtmlThumb html={(t as StudioTemplate).html as string} />
      ) : (
        <MiniEmail t={t as StudioTemplate} brandName={brandName} />
      );
    const tagLine = (t: StudioTemplate | WaTemplate) => (
      <span className="ncw-tags">
        {wa && <span className="ok">Approved</span>}
        {tagsOf(t).map((g) => (
          <span key={g}>{g}</span>
        ))}
      </span>
    );
    return (
      <>
        <Head title={wa ? "Choose a WhatsApp message" : "Choose an email template"} sub={wa ? "Only messages WhatsApp has approved can be sent to many people at once." : "Pick the email to send. Names in it are filled in for each person."} />
        <div className="ncw-tbar">
          <div className="ncw-search">
            <Icon name="search" size={14} />
            <input value={tq} onChange={(e) => setTq(e.target.value)} placeholder="Search templates" aria-label="Search templates" autoComplete="off" />
          </div>
          <span className="sp" />
          <a href={newHref} target="_blank" rel="noopener" className="btn btn-sm btn-secondary">
            <Icon name="plus" size={13} /> New template
          </a>
          <button type="button" className="btn btn-sm btn-secondary" onClick={() => router.refresh()} title="Show templates made in another tab">
            <Icon name="refresh" size={13} /> Refresh
          </button>
          <div className="ncw-seg" role="group" aria-label="Layout">
            <button type="button" className={layout === "grid" ? "on" : ""} aria-pressed={layout === "grid"} onClick={() => setLayout("grid")} aria-label="Grid" title="Grid">
              <Icon name="grid" size={15} />
            </button>
            <button type="button" className={layout === "list" ? "on" : ""} aria-pressed={layout === "list"} onClick={() => setLayout("list")} aria-label="List" title="List">
              <Icon name="list" size={15} />
            </button>
          </div>
        </div>
        {chips.length > 0 && (
          <div className="ncw-chips">
            {[["", "All", list.length] as const, ...chips.map((g) => [g, g, list.filter((t) => tagsOf(t).includes(g)).length] as const)].map(([k, l, n]) => (
              <button key={k || "all"} type="button" className={`st-chip${ttag === k ? " on" : ""}`} aria-pressed={ttag === k} onClick={() => setTtag(k)}>
                {l} <span className="n">{n}</span>
              </button>
            ))}
          </div>
        )}
        {!list.length ? (
          <div className="ncw-empty">
            <Icon name={wa ? "chatDouble" : "mail"} size={22} />
            <span>{wa ? "No approved WhatsApp messages yet. Make one under Messaging; once WhatsApp approves it, it shows here." : "No email templates yet. Make one with New template, then press Refresh."}</span>
          </div>
        ) : !shown.length ? (
          <div className="ncw-empty">
            <Icon name="search" size={20} />
            <span>No templates match.</span>
            <button
              type="button"
              className="ncw-link"
              onClick={() => {
                setTq("");
                setTtag("");
              }}
            >
              Clear search
            </button>
          </div>
        ) : layout === "grid" ? (
          <div className="ncw-grid" role="radiogroup" aria-label="Templates">
            {shown.map((t) => {
              const on = w.tplId === t.id;
              return (
                <div key={t.id} className={`ncw-tpl${on ? " on" : ""}`} role="radio" aria-checked={on} aria-label={t.name} tabIndex={0} onClick={() => pickTemplate(t.id)} onKeyDown={(e) => onKeyPick(e, t.id)}>
                  {on && (
                    <span className="ncw-check">
                      <Icon name="check" size={14} />
                    </span>
                  )}
                  <div className="ncw-tpl-pic">
                    <div className={`cem-thumb${wa ? " cmsg-thumb" : ""}`}>{thumb(t)}</div>
                    <button
                      type="button"
                      className="btn btn-sm btn-secondary ncw-pv"
                      onClick={(e) => {
                        e.stopPropagation();
                        setModal({ kind: "preview", id: t.id });
                      }}
                    >
                      <Icon name="eye" size={13} /> Preview
                    </button>
                  </div>
                  <div className="ncw-tpl-b">
                    <b>{t.name}</b>
                    <small>{sub(t)}</small>
                    {tagLine(t)}
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="ncw-list" role="radiogroup" aria-label="Templates">
            {shown.map((t) => {
              const on = w.tplId === t.id;
              return (
                <div key={t.id} className={`ncw-lrow${on ? " on" : ""}`} role="radio" aria-checked={on} aria-label={t.name} tabIndex={0} onClick={() => pickTemplate(t.id)} onKeyDown={(e) => onKeyPick(e, t.id)}>
                  <span className="rd" />
                  <b>{t.name}</b>
                  <small>{sub(t)}</small>
                  {tagLine(t)}
                  <button
                    type="button"
                    className="btn btn-sm btn-secondary"
                    onClick={(e) => {
                      e.stopPropagation();
                      setModal({ kind: "preview", id: t.id });
                    }}
                  >
                    <Icon name="eye" size={13} /> Preview
                  </button>
                </div>
              );
            })}
          </div>
        )}
        {waTpl && needsFill(waTpl) && (
          <div className="ncw-panel ncw-fill">
            <div className="ncw-panel-top">
              <span>
                Fill in <b>{waTpl.name}</b>
              </span>
            </div>
            <VariableFields template={waTpl} values={w.waValues} onChange={(v) => set({ waValues: v })} />
          </div>
        )}
      </>
    );
  };

  const emailPreview = (t: StudioTemplate) =>
    t.html ? (
      <iframe className="ncw-pvframe" title="Email preview" sandbox="" srcDoc={fillEmail(t.html, { name: SAMPLE.name, brandName })} />
    ) : (
      <div className="ncw-plain">
        <span className="cem-mail-brand">{brandName}</span>
        <b>{fillEmail(t.subject, { name: SAMPLE.name, brandName })}</b>
        {fillEmail(t.body, { name: SAMPLE.name, brandName })
          .trim()
          .split(/\n{2,}/)
          .map((p, i) => (
            <p key={i}>{p}</p>
          ))}
      </div>
    );
  const waPreview = (t: WaTemplate, values: Values) => (
    <div className="ncw-pvwa">
      <WaPhone title={brandName}>
        <WaBubble
          direction="in"
          headerType={t.header_type}
          header={t.header_text ? renderTemplate(t.header_text, values.variables, SAMPLE) : t.header_text}
          headerMedia={values.headerValue || t.header_media_url}
          body={renderTemplate(t.body, values.variables, SAMPLE)}
          footer={t.footer}
          buttons={t.buttons}
        />
      </WaPhone>
    </div>
  );

  const stepReview = () => {
    const rows: [IconName, string, ReactNode, number][] = [
      ["clock", "Runs", w.run === "schedule" ? "Scheduled" : "Instant", 0],
      [
        "calendar",
        "When",
        w.run === "schedule" && sendAt ? (
          <>
            {longWhen(sendAt)}
            <small>
              {fromNow(sendAt, now)} · {zoneLabel()}
            </small>
          </>
        ) : (
          "Right after you press Send"
        ),
        1,
      ],
      [
        "users",
        "Audience",
        <>
          {audLabel}
          <small>{fmt(audience.list.length)} people in this audience</small>
        </>,
        2,
      ],
      [
        w.ch === "email" ? "mail" : "chatDouble",
        "Channel",
        <>
          {chLabel(w.ch)}
          <small>
            {fmt(reach)} will get it · {fmt(audience.list.length - reach)} left out
          </small>
        </>,
        3,
      ],
      [
        "edit",
        "Template",
        <>
          {tplName}
          <small>{emailTpl ? fillEmail(emailTpl.subject, { name: SAMPLE.name, brandName }) : waTpl?.body.replace(/\s+/g, " ")}</small>
        </>,
        4,
      ],
    ];
    const short = cost > balance;
    return (
      <>
        <Head title={w.run === "schedule" ? "Check and schedule" : "Check and send"} sub="Everything is ready. Change anything with Edit." />
        <div className="ncw-rv">
          <div className="ncw-rv-l">
            <div className="ncw-rv-list">
              {rows.map(([ic, label, value, s]) => (
                <div key={label} className="ncw-rv-row">
                  <Icon name={ic} size={16} />
                  <span>{label}</span>
                  <b>{value}</b>
                  <button type="button" className="ncw-link" onClick={() => goto(s)}>
                    Edit
                  </button>
                </div>
              ))}
            </div>
            <div className="ncw-cost">
              <div>
                <span>Recipients</span>
                <b>{fmt(reach)}</b>
              </div>
              <div>
                <span>Cost of this campaign</span>
                <b>{cost ? `${fmt(cost)} credits` : "Free"}</b>
              </div>
              {cost > 0 && (
                <div className="tot">
                  <span>Credits left after</span>
                  <b>{short ? "Not enough credits" : `${fmt(balance - cost)} of ${fmt(balance)}`}</b>
                </div>
              )}
            </div>
            {short && (
              <div className="ncw-when bad">
                <Icon name="warning" size={16} />
                <span>
                  This campaign needs {fmt(cost)} credits and you have {fmt(balance)}. Buy credits first, then send it.
                </span>
              </div>
            )}
            {emailTpl && (
              <div className="field">
                <label htmlFor="ncw-test">
                  Send a test first <span className="ncw-muted">(optional, free)</span>
                </label>
                <div className="ncw-test">
                  <input id="ncw-test" type="email" value={test} onChange={(e) => setTest(e.target.value)} placeholder="you@example.com" autoComplete="off" />
                  <button type="button" className="btn btn-secondary" onClick={sendTest} disabled={testing || !test.trim()}>
                    <Icon name="send" size={13} /> {testing ? "Sending…" : "Send test"}
                  </button>
                </div>
              </div>
            )}
            <div className="ncw-when">
              <Icon name="info" size={16} />
              <span>
                {w.run === "schedule"
                  ? `${cost ? "Credits are used when you schedule. " : ""}You can cancel it from the campaign list before it goes out.`
                  : w.ch === "email"
                    ? "Emails can't be recalled once sent."
                    : "WhatsApp messages can't be recalled once sent."}
                {w.ch === "whatsapp" && whatsappTestMode ? " WhatsApp is in test mode: messages wait until BrandGills' WhatsApp line is connected." : ""}
              </span>
            </div>
          </div>
          <div className="ncw-pvbox">
            <span className="lbl">Preview · what {SAMPLE.name.split(" ")[0]} sees</span>
            {emailTpl && (
              <>
                <span className="ncw-subj">
                  <small>Subject</small> {fillEmail(emailTpl.subject, { name: SAMPLE.name, brandName })}
                </span>
                {emailPreview(emailTpl)}
              </>
            )}
            {waTpl && waPreview(waTpl, w.waValues)}
          </div>
        </div>
      </>
    );
  };

  const side = () => {
    const rows: [IconName, string, string | null][] = [
      ["clock", "Runs", w.run ? (w.run === "schedule" ? "Scheduled" : "Instant") : null],
      ["calendar", "When", w.run === "schedule" ? (blocked(1) || !sendAt ? null : shortWhen(sendAt)) : w.run ? "Right away" : null],
      ["users", "Audience", w.reached >= 2 ? `${fmt(audience.list.length)} · ${audLabel}` : null],
      ["send", "Channel", w.ch && w.reached >= 3 ? `${chLabel(w.ch)} · ${fmt(reach)} will get it` : null],
      ["edit", "Template", tplName],
    ];
    return (
      <aside className="ncw-card ncw-side" aria-label="Campaign summary">
        <div className="ncw-side-h">Your campaign</div>
        {rows.map(([ic, label, v]) => (
          <div key={label} className={`ncw-side-row${v ? " ok" : ""}`}>
            <span className="ic">
              <Icon name={v ? "check" : ic} size={13} />
            </span>
            <div>
              <small>{label}</small>
              <b className={v ? "" : "none"}>{v ?? "Not set yet"}</b>
            </div>
          </div>
        ))}
        <div className="ncw-side-foot">{cost ? `${fmt(cost)} credits when it ${w.run === "schedule" ? "is scheduled" : "goes out"}. You have ${fmt(balance)}.` : "Sending a campaign is free on your plan."}</div>
      </aside>
    );
  };

  const previewTpl = modal?.kind === "preview" ? (emailTemplates.find((t) => t.id === modal.id) ?? waTemplates.find((t) => t.id === modal.id) ?? null) : null;
  const previewIsWa = !!previewTpl && w.ch === "whatsapp";

  return (
    <div className="ncw">
      {draft && (
        <div className="ncw-draftbar" role="status">
          <Icon name="edit" size={15} />
          <span>
            You have a draft saved on {shortWhen(new Date(draft.savedAt))}
            {draft.w.name ? ` (${draft.w.name})` : ""}.
          </span>
          <span className="sp" />
          <button type="button" className="ncw-link" onClick={dropDraft}>
            Delete it
          </button>
          <button type="button" className="btn btn-sm btn-secondary" onClick={() => resume(draft)}>
            Continue draft
          </button>
        </div>
      )}

      <header className="ncw-head">
        <button type="button" className="ncw-back" onClick={leave} aria-label="Back" title="Back">
          <Icon name="chevronLeft" size={18} />
        </button>
        <div className="ncw-name">
          {editingName ? (
            <input
              className="ncw-name-in"
              value={w.name}
              maxLength={90}
              aria-label="Campaign name"
              autoFocus
              onChange={(e) => set({ name: e.target.value })}
              onBlur={() => {
                if (!w.name.trim()) set({ name: `Campaign ${shortWhen(new Date(now))}` });
                setEditingName(false);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === "Escape") (e.target as HTMLInputElement).blur();
              }}
            />
          ) : (
            <button type="button" className="ncw-name-btn" onClick={() => setEditingName(true)} title="Rename">
              <span>{w.name}</span>
              <Icon name="edit" size={14} />
            </button>
          )}
          <span className={`ncw-state${dirty ? " dirty" : ""}`}>
            <i />
            {dirty ? "Draft · unsaved changes" : savedAt ? `Draft · saved in this browser at ${clock(new Date(savedAt))}` : "New campaign"}
          </span>
        </div>
        <div className="ncw-head-acts">
          <button type="button" className="btn btn-secondary ncw-save" onClick={saveDraft}>
            Save draft
            {dirty && <span className="ncw-dot" aria-label="Unsaved changes" />}
          </button>
          {goBtn(false)}
        </div>
      </header>

      <nav className="ncw-steps" aria-label="Steps">
        {STEPS.map((s, i) => {
          const on = i === w.step;
          const reached = i <= w.reached && !on;
          return (
            <button key={s} type="button" className={`ncw-step${on ? " on" : reached ? " done" : ""}`} onClick={() => goto(i)} disabled={!reached} aria-current={on ? "step" : undefined}>
              <span className="n">{reached && i < w.reached ? <Icon name="check" size={13} /> : i + 1}</span>
              <span>{s}</span>
            </button>
          );
        })}
      </nav>
      <div className="ncw-mstep">
        <div>
          <b>
            {w.step + 1}. {STEPS[w.step]}
          </b>
          <span className="ncw-muted">
            Step {w.step + 1} of {STEPS.length}
          </span>
        </div>
        <div className="bar">
          <i style={{ width: `${((w.step + 1) / STEPS.length) * 100}%` }} />
        </div>
      </div>

      <div className="ncw-body">
        <section className="ncw-card ncw-main">
          <div className="ncw-in">{[stepRun, stepConfigure, stepTarget, stepContent, stepTemplate, stepReview][w.step]()}</div>
          <footer className="ncw-foot">
            {w.step > 0 && (
              <button type="button" className="btn btn-secondary" onClick={prev}>
                <Icon name="chevronLeft" size={14} /> Back
              </button>
            )}
            <span className="sp" />
            {err ? (
              <span className="ncw-err" role="alert">
                <Icon name="warning" size={14} /> {err}
              </span>
            ) : (
              <small>
                Step {w.step + 1} of {STEPS.length}
                {last && sendAt ? ` · goes out ${fromNow(sendAt, now)}` : ""}
              </small>
            )}
            {goBtn(true)}
          </footer>
        </section>
        {side()}
      </div>

      <Modal open={!!previewTpl} onClose={() => setModal(null)} title={previewTpl?.name ?? ""} wide>
        {previewTpl && (
          <div className="ncw-pvmodal">
            {previewIsWa ? (
              waPreview(previewTpl as WaTemplate, previewTpl.id === w.tplId ? w.waValues : emptyValues(previewTpl as WaTemplate))
            ) : (
              <>
                <p className="ncw-subj">
                  <small>Subject</small> {fillEmail((previewTpl as StudioTemplate).subject, { name: SAMPLE.name, brandName })}
                </p>
                {emailPreview(previewTpl as StudioTemplate)}
              </>
            )}
          </div>
        )}
        <div className="modal-footer ccal-form-ft">
          <button type="button" className="btn btn-secondary" onClick={() => setModal(null)}>
            Close
          </button>
          {previewTpl && (
            <button
              type="button"
              className="btn ncw-go"
              onClick={() => {
                pickTemplate(previewTpl.id);
                setModal(null);
              }}
            >
              <Icon name="check" size={14} /> Use this template
            </button>
          )}
        </div>
      </Modal>

      <Modal open={modal?.kind === "confirm"} onClose={() => !pending && setModal(null)} title={w.run === "schedule" ? `Schedule for ${fmt(reach)} ${reach === 1 ? "person" : "people"}?` : `Send to ${fmt(reach)} ${reach === 1 ? "person" : "people"} now?`}>
        <p className="ncw-confirm">
          {w.run === "schedule" && sendAt
            ? `It goes out ${longWhen(sendAt)} by ${chLabel(w.ch)}. ${cost ? `${fmt(cost)} credits are used now; ` : ""}You can cancel it before then.`
            : `It starts going out by ${chLabel(w.ch)} right away and can't be recalled.${cost ? ` ${fmt(cost)} credits are used.` : ""}`}
        </p>
        <div className="modal-footer ccal-form-ft">
          <button type="button" className="btn btn-secondary" onClick={() => setModal(null)} disabled={pending}>
            Back
          </button>
          <button type="button" className="btn ncw-go" onClick={confirmSend} disabled={pending}>
            <Icon name={w.run === "schedule" ? "clock" : "send"} size={14} />
            {pending ? (w.run === "schedule" ? "Scheduling…" : "Sending…") : w.run === "schedule" ? "Yes, schedule" : "Yes, send now"}
          </button>
        </div>
      </Modal>

      <Modal open={modal?.kind === "leave"} onClose={() => setModal(null)} title="Leave this campaign?">
        <p className="ncw-confirm">You have changes that aren&apos;t saved. Save a draft in this browser to finish it later.</p>
        <div className="modal-footer ccal-form-ft">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => {
              setDirty(false);
              setModal(null);
              router.push(backHref);
            }}
          >
            Leave without saving
          </button>
          <button
            type="button"
            className="btn ncw-go"
            onClick={() => {
              if (!saveDraft()) return;
              setModal(null);
              router.push(backHref);
            }}
          >
            Save draft and leave
          </button>
        </div>
      </Modal>

      {toast && (
        <div className="ccal-toast" role="status">
          <Icon name="check" size={15} />
          {toast}
        </div>
      )}
    </div>
  );
}

function Head({ title, sub }: { title: string; sub: string }) {
  return (
    <div className="ncw-h">
      <h2>{title}</h2>
      <p>{sub}</p>
    </div>
  );
}
