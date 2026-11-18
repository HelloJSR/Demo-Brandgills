import type { IconName } from "@/components/icons/Icon";

// Tutorials (Admin → Tutorials, each portal's Learn page, "Watch how" buttons):
// types and helpers that run in the browser and on the server alike.

export const TUTORIAL_PANELS = ["brand", "agency", "creator", "sales"] as const;
export type TutorialPanel = (typeof TUTORIAL_PANELS)[number];
export const PANEL_LABEL: Record<TutorialPanel, string> = { brand: "Brand", agency: "Agency", creator: "Creator", sales: "Sales" };
export const PANEL_PLURAL: Record<TutorialPanel, string> = { brand: "Brands", agency: "Agencies", creator: "Creators", sales: "Sales team" };
export const PANEL_ICON: Record<TutorialPanel, IconName> = { brand: "brands", agency: "building", creator: "creators", sales: "sales" };
/** Brand courses are shown to agencies too. */
export const coursePanels = (panel: TutorialPanel): TutorialPanel[] => (panel === "brand" ? ["brand", "agency"] : [panel]);

export const COURSE_ICONS: IconName[] = ["rocket", "campaigns", "chatDouble", "ai", "wallet", "star", "users", "building", "dirham", "sales", "reports", "shield", "calendar", "marketing", "mediakit", "target"];

export const LESSON_STATUSES = ["draft", "published", "scheduled"] as const;
export type LessonStatus = (typeof LESSON_STATUSES)[number];

export const CAPTION_LANGS: Record<string, string> = { en: "English", hi: "हिन्दी · Hindi", ar: "العربية · Arabic", ur: "اردو · Urdu", ml: "മലയാളം · Malayalam", ta: "தமிழ் · Tamil", bn: "বাংলা · Bengali" };
export const RTL_LANGS = ["ar", "ur"];

export const FILTER_OPTIONS = {
  plan: { label: "Plan", opts: { all: "Every plan", free: "Free plan only", paid: "Paid plans only", trial: "On a free trial" } },
  users: { label: "Users", opts: { all: "Everyone", new: "New users (first 30 days)", unverified: "Not verified yet" } },
  country: { label: "Country", opts: { all: "All countries", AE: "UAE", IN: "India" } },
} as const;
export type LessonFilters = { plan: keyof typeof FILTER_OPTIONS.plan.opts; users: keyof typeof FILTER_OPTIONS.users.opts; country: string };
export const DEFAULT_FILTERS: LessonFilters = { plan: "all", users: "all", country: "all" };

export const FEEDBACK_REASONS = ["Too fast", "Video unclear", "Steps don't match the screen", "Didn't answer my question"] as const;

export type CaptionLine = [number, string];
export type Captions = Record<string, CaptionLine[]>;
export type Step = [string, string];

export interface TutorialCourse {
  id: string;
  panel: TutorialPanel;
  title: string;
  blurb: string;
  icon: IconName;
  visible: boolean;
  sort_order: number;
}

export interface TutorialLesson {
  id: string;
  course_id: string;
  title: string;
  video_url: string;
  provider: VideoProvider;
  duration_sec: number;
  thumbnail_url: string | null;
  audience: TutorialPanel[];
  filters: LessonFilters;
  steps: Step[];
  captions: Captions;
  try_path: string | null;
  watch_paths: string[];
  status: LessonStatus;
  publish_at: string | null;
  sort_order: number;
  updated_at: string;
}

export interface PanelSettings {
  learn: boolean;
  banner: boolean;
  intro: string | null;
  tips: boolean;
}
export interface TutorialSettings {
  panels: Record<TutorialPanel, PanelSettings>;
  /** "panel:path" of pages whose "New here?" tip is switched off. */
  tipsOff: string[];
  lang: string;
  download: boolean;
  helpful: boolean;
  /** Admin roles (besides super admin) allowed to edit tutorials. */
  roles: { operations: boolean; finance: boolean; support: boolean; content: boolean };
}
export const DEFAULT_SETTINGS: TutorialSettings = {
  panels: {
    brand: { learn: true, banner: true, intro: null, tips: true },
    agency: { learn: true, banner: true, intro: null, tips: true },
    creator: { learn: true, banner: true, intro: null, tips: true },
    sales: { learn: true, banner: true, intro: null, tips: true },
  },
  tipsOff: [],
  lang: "en",
  download: true,
  helpful: true,
  roles: { operations: false, finance: false, support: false, content: true },
};

export function parseSettings(raw: unknown): TutorialSettings {
  const r = (raw && typeof raw === "object" ? raw : {}) as Partial<TutorialSettings>;
  const panels = { ...DEFAULT_SETTINGS.panels };
  for (const p of TUTORIAL_PANELS) panels[p] = { ...DEFAULT_SETTINGS.panels[p], ...(r.panels?.[p] ?? {}) };
  return {
    panels,
    tipsOff: Array.isArray(r.tipsOff) ? r.tipsOff.filter((x): x is string => typeof x === "string") : [],
    lang: typeof r.lang === "string" && r.lang in CAPTION_LANGS ? r.lang : "en",
    download: r.download !== false,
    helpful: r.helpful !== false,
    roles: { ...DEFAULT_SETTINGS.roles, ...(r.roles ?? {}) },
  };
}

/* ---------------- video links ---------------- */

/** "text": a written guide (steps only), no video. */
export type VideoProvider = "youtube" | "vimeo" | "loom" | "drive" | "file" | "text";
export const PROVIDER_LABEL: Record<VideoProvider, string> = { youtube: "YouTube", vimeo: "Vimeo", loom: "Loom", drive: "Google Drive", file: "Video file", text: "Text guide" };
/** A lesson with no video link: a written, step-by-step guide. */
export const isTextGuide = (l: { video_url?: string | null }) => !String(l.video_url ?? "").trim();

/** Which service a pasted link is from, and its video id — null when it isn't a video link we can play. */
export function parseVideoUrl(raw: string): { provider: VideoProvider; id: string } | null {
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    return null;
  }
  if (u.protocol !== "https:") return null;
  const host = u.hostname.replace(/^www\.|^m\./, "");
  const seg = u.pathname.split("/").filter(Boolean);
  if (host === "youtu.be" && seg[0]) return { provider: "youtube", id: seg[0] };
  if (host === "youtube.com" || host === "youtube-nocookie.com") {
    const id = u.searchParams.get("v") || (["embed", "shorts", "live"].includes(seg[0]) ? seg[1] : null);
    return id && /^[\w-]{6,20}$/.test(id) ? { provider: "youtube", id } : null;
  }
  if (host === "vimeo.com" || host === "player.vimeo.com") {
    const id = seg.find((s) => /^\d+$/.test(s));
    return id ? { provider: "vimeo", id } : null;
  }
  if (host === "loom.com" && ["share", "embed"].includes(seg[0]) && seg[1]) return { provider: "loom", id: seg[1] };
  if (host === "drive.google.com") {
    const id = seg[0] === "file" && seg[1] === "d" ? seg[2] : u.searchParams.get("id");
    return id ? { provider: "drive", id } : null;
  }
  if (/\.(mp4|webm|mov|m4v)$/i.test(u.pathname)) return { provider: "file", id: u.toString() };
  return null;
}

/** The URL to put in the player (iframe src, or the file itself). */
export function embedUrl(provider: VideoProvider, id: string): string {
  switch (provider) {
    case "youtube":
      return `https://www.youtube.com/embed/${id}?enablejsapi=1&rel=0&modestbranding=1&playsinline=1`;
    case "vimeo":
      return `https://player.vimeo.com/video/${id}?title=0&byline=0&portrait=0&dnt=1`;
    case "loom":
      return `https://www.loom.com/embed/${id}?hide_owner=true&hideEmbedTopBar=true`;
    case "drive":
      return `https://drive.google.com/file/d/${id}/preview`;
    default:
      return id;
  }
}

/** Players we can read the time from (for captions, the transcript and progress). */
export const TIMED_PROVIDERS: VideoProvider[] = ["youtube", "vimeo", "file"];

/* ---------------- time + captions ---------------- */

export const fmtTime = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;
/** "2:35" or "155" → seconds. */
export function parseTime(s: string): number {
  const p = String(s).trim().split(":").map(Number);
  if (p.some((n) => !Number.isFinite(n))) return 0;
  return Math.max(0, Math.round(p.length === 3 ? p[0] * 3600 + p[1] * 60 + p[2] : p.length === 2 ? p[0] * 60 + p[1] : p[0]));
}

/** Chapters come from the steps, spread evenly over the video. */
export function chaptersOf(steps: Step[], durationSec: number): { t: number; label: string; text: string }[] {
  const n = steps.length || 1;
  return steps.map((s, i) => ({ t: Math.round((durationSec * i) / n), label: s[0], text: s[1] }));
}

/** English captions made from the steps — a starting point the admin can edit. */
export function captionsFromSteps(title: string, steps: Step[], durationSec: number, tryLabel?: string | null): CaptionLine[] {
  const d = Math.max(30, durationSec), ch = chaptersOf(steps, d), out: CaptionLine[] = [[0, `In this video: ${title || "how it works"}.`]];
  ch.forEach((c, i) => {
    const end = i + 1 < ch.length ? ch[i + 1].t : d;
    out.push([c.t + (i ? 0 : 5), `${c.label}.`]);
    if (c.text) out.push([Math.round(c.t + (end - c.t) * 0.45), c.text]);
  });
  out.push([Math.max(d - 8, out[out.length - 1][0] + 3), tryLabel ? `That's it — press Try it now to open ${tryLabel}.` : "That's it — thanks for watching."]);
  return out;
}

/** Reads a .vtt or .srt file into caption lines. */
export function parseCaptionFile(text: string): CaptionLine[] {
  const out: CaptionLine[] = [];
  const blocks = text.replace(/\r/g, "").split(/\n\s*\n/);
  for (const b of blocks) {
    const lines = b.split("\n").map((l) => l.trim()).filter(Boolean);
    const ti = lines.findIndex((l) => l.includes("-->"));
    if (ti < 0) continue;
    const start = lines[ti].split("-->")[0].trim().replace(",", ".");
    const parts = start.split(":").map(Number);
    const sec = parts.length === 3 ? parts[0] * 3600 + parts[1] * 60 + parts[2] : parts[0] * 60 + parts[1];
    const body = lines.slice(ti + 1).join(" ").replace(/<[^>]+>/g, "").trim();
    if (body && Number.isFinite(sec)) out.push([Math.floor(sec), body]);
  }
  return out.sort((a, b) => a[0] - b[0]);
}

/** The lines to show for a language (English falls back to lines made from the steps). */
export function captionLines(l: Pick<TutorialLesson, "captions" | "title" | "steps" | "duration_sec">, lang: string): CaptionLine[] {
  const own = l.captions?.[lang];
  if (own?.length) return own;
  return captionsFromSteps(l.title, l.steps, l.duration_sec);
}
export const captionLangs = (l: Pick<TutorialLesson, "captions">) => [...new Set(["en", ...Object.keys(l.captions ?? {}).filter((k) => l.captions[k]?.length)])];

/* ---------------- portal pages ---------------- */

/** "/agency/…" pages are the Brand Portal served for agencies. */
export const normalizePath = (path: string) => path.replace(/^\/agency(?=\/|$)/, "/brand").replace(/\/$/, "");

export function lessonVisibleTo(l: Pick<TutorialLesson, "status" | "publish_at" | "audience">, panel: TutorialPanel, now: number): boolean {
  if (!l.audience.includes(panel)) return false;
  if (l.status === "published") return true;
  return l.status === "scheduled" && !!l.publish_at && new Date(l.publish_at).getTime() <= now;
}
