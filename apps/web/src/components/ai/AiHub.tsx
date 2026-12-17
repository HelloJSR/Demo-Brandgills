"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { nowMs } from "@/lib/format";
import { uiZoom } from "@/lib/ui-zoom";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Icon, type IconName } from "@/components/icons/Icon";
import { MicButton } from "@/components/ai/MicButton";
import { AiLibrary, RecentCreations, saveMedia } from "@/components/ai/AiLibrary";
import { chatAi } from "@/lib/actions/ai-chat";
import { checkAiVideo, generateAi, listAiMedia, planCampaign, refineAiText, saveBrandVoice, type AiRefineHow, type AiVideoStatus } from "@/lib/actions/ai";
import { aiAssist } from "@/lib/actions/ai-assist";
import type { AiCampaignPlan } from "@/lib/ai-plan";
import { AI_LENGTHS, AI_TONES } from "@brandgills/shared";
import "@/app/ai-home.css";
import { promptSuggestions, type PromptSuggestion } from "@/lib/ai-suggest";
import type { AiAllowance, AiHistoryItem, AiMediaPage, AiUsageRow, BrandVoice, StudioTool } from "@/lib/ai-studio";

// Brand → AI Content Studio (proposal 4.2, 4.6, 4.10, 4.12, 4.16): a home with a
// command bar, a Create workspace, a campaign assistant, the Library and Usage.
// Every action calls the real AI through lib/actions/ai.ts and is charged there.

export interface AiPick {
  id: string;
  name: string;
  avatar: string | null;
  location: string | null;
  niche: string;
  platform: string | null;
  followers: number;
  engagement: number;
  rating: number;
  ratingCount: number;
  verified: boolean;
  score: number;
  reason: string;
}

type Tab = "home" | "create" | "plan" | "library" | "usage";

const TOOL_ICON: Record<string, IconName> = {
  caption: "edit",
  hashtags: "target",
  post: "send",
  script: "video",
  blog: "mediakit",
  ad_copy: "ads",
  email: "mail",
  ideas: "ai",
  image: "image",
  poster: "grid",
  video: "play",
};
const RATIOS = [
  { v: "1:1", l: "Square" },
  { v: "4:5", l: "Portrait" },
  { v: "9:16", l: "Story / Reel" },
  { v: "16:9", l: "Wide" },
];
const STYLES = ["Photo", "Illustration", "3D", "Minimal", "Cinematic", "Flat lay"];
const DURATIONS = ["5s", "8s", "15s"];
const REFINES: { k: AiRefineHow; l: string }[] = [
  { k: "shorter", l: "Shorter" },
  { k: "longer", l: "Longer" },
  { k: "fun", l: "More fun" },
  { k: "professional", l: "More professional" },
  { k: "emoji", l: "Add emoji" },
  { k: "arabic", l: "Arabic" },
  { k: "hindi", l: "Hindi" },
  { k: "hinglish", l: "Hinglish" },
];
const TEMPLATES: { id: string; title: string; sub: string; tool: string; prompt: string; tag: string; colors: [string, string, string] }[] = [
  { id: "launch", title: "Product launch", sub: "Tease, reveal and launch-day posts", tool: "post", prompt: "Announce the launch of our new product, available from Monday", tag: "New in", colors: ["#0b1533", "#1e3a8a", "#6b8fe0"] },
  { id: "promo", title: "Brand promotion", sub: "Show what makes you different", tool: "caption", prompt: "Why customers choose us: what makes our brand different", tag: "Our story", colors: ["#2b1a10", "#7a4a2b", "#c08a5a"] },
  { id: "give", title: "Giveaway", sub: "Rules, entry steps and hype", tool: "post", prompt: "Giveaway: follow us, like this post and tag a friend to win. Winner announced Friday", tag: "Win!", colors: ["#5b2333", "#b4566e", "#f0b8c4"] },
  { id: "festival", title: "Festival greetings", sub: "Eid, Diwali, Christmas, National Day", tool: "caption", prompt: "Festival greeting for our customers with a small special offer", tag: "Celebrate", colors: ["#0f3d2e", "#1f7a52", "#9ed2b3"] },
  { id: "announce", title: "Announcement", sub: "Opening hours, new branch, news", tool: "post", prompt: "We're opening a new branch — announce the date and location", tag: "News", colors: ["#060607", "#1f1d1a", "#5c4a2c"] },
  { id: "offer", title: "Limited-time offer", sub: "Urgency without sounding cheap", tool: "caption", prompt: "Limited-time offer, this month only", tag: "Offer", colors: ["#3b0f0f", "#b13a2c", "#f2a08f"] },
];

interface Out {
  toolId: string;
  prompt: string;
  /** Text results, split into options when the AI numbered them. */
  variants?: string[];
  image?: string;
  video?: string;
  videoJob?: string;
  charged?: number;
  /** An image's Library id, so it can be the starting picture for the next one. */
  logId?: string;
  /** Fresh from the AI: type the text out. */
  fresh?: boolean;
}

/** A starting picture in the box: a file the person added (made smaller here) or one of their Library images. */
interface RefPic {
  /** A small copy, shown in the box and in the conversation. */
  preview: string;
  name: string;
  /** "1080 × 1350 · 420 KB", or "From your Library". */
  meta: string;
  /** An upload, made smaller, to send with the prompt. */
  blob?: Blob;
  /** A Library image's id, sent instead of the picture itself. */
  libId?: string;
}
const PIC_TYPES = /^image\/(jpeg|png|webp)$/;
const PIC_MAX_BYTES = 10 * 1024 * 1024;
/** Longest side sent to the AI: plenty for it, and quick to upload. */
const PIC_MAX_SIDE = 1600;
const fileSize = (n: number) => (n >= 1_048_576 ? `${(n / 1_048_576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

/** Checks a picture and makes it small enough to send quickly (JPEG, longest side 1600 px). */
async function preparePicture(file: File): Promise<RefPic | { error: string }> {
  if (!PIC_TYPES.test(file.type)) return { error: "Use a JPG, PNG or WebP picture." };
  if (file.size > PIC_MAX_BYTES) return { error: "That picture is over 10 MB. Pick a smaller one." };
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const w = img.naturalWidth;
    const h = img.naturalHeight;
    const draw = (max: number) => {
      const k = Math.min(1, max / Math.max(w, h));
      const c = document.createElement("canvas");
      c.width = Math.max(1, Math.round(w * k));
      c.height = Math.max(1, Math.round(h * k));
      const x = c.getContext("2d");
      if (!x) throw new Error("no canvas");
      // See-through parts go white, as JPEG has no transparency.
      x.fillStyle = "#fff";
      x.fillRect(0, 0, c.width, c.height);
      x.drawImage(img, 0, 0, c.width, c.height);
      return c;
    };
    const blob = await new Promise<Blob | null>((done) => draw(PIC_MAX_SIDE).toBlob(done, "image/jpeg", 0.88));
    if (!blob) return { error: "Couldn't open that picture. Try another one." };
    return { preview: draw(240).toDataURL("image/jpeg", 0.8), name: file.name || "Pasted picture", meta: `${w} × ${h} · ${fileSize(file.size)}`, blob };
  } catch {
    return { error: "Couldn't open that picture. Try another one." };
  } finally {
    URL.revokeObjectURL(url);
  }
}

// A saved link, or (when saving to storage failed) the image itself kept in the log.
const toolIdOf = (item: AiHistoryItem) => item.tool.split(".").pop() ?? item.tool;
const initials = (s: string) =>
  s
    .split(/\s+/)
    .filter((w) => /[a-z0-9]/i.test(w))
    .map((w) => w.replace(/[^a-z0-9]/gi, "")[0])
    .slice(0, 2)
    .join("")
    .toUpperCase() || "AI";
const compact = (n: number) => (n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1)}M` : n >= 1000 ? `${Math.round(n / 100) / 10}K` : String(n));
function ago(iso: string): string {
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60_000);
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  if (m < 1440) return `${Math.round(m / 60)} h ago`;
  return `${Math.round(m / 1440)} d ago`;
}

/** "1. … 2. … 3. …" → three options; anything else stays one result. */
function splitVariants(text: string): string[] {
  const t = text.trim();
  const marks = [...t.matchAll(/^\s*(?:\*\*)?(?:Option\s*)?(\d)[.):]\s*(?:\*\*)?\s*/gim)];
  if (marks.length < 2) return [t];
  const parts: string[] = [];
  marks.forEach((m, i) => {
    const start = (m.index ?? 0) + m[0].length;
    const end = i + 1 < marks.length ? (marks[i + 1].index ?? t.length) : t.length;
    const p = t.slice(start, end).trim();
    if (p) parts.push(p);
  });
  return parts.length >= 2 ? parts : [t];
}

/** Hashtag output → labelled groups of tags. */
function hashtagGroups(text: string): { label: string; tags: string[] }[] {
  const groups: { label: string; tags: string[] }[] = [];
  for (const line of text.split(/\n+/)) {
    const tags = line.match(/#[\p{L}\p{N}_]+/gu) ?? [];
    if (!tags.length) continue;
    const head = line.split("#")[0].replace(/[*:\-–•]/g, "").trim();
    groups.push({ label: head || `Group ${groups.length + 1}`, tags: [...new Set(tags)] });
  }
  return groups;
}

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

const REDUCED_QUERY = "(prefers-reduced-motion: reduce)";
function useReducedMotion(): boolean {
  return useSyncExternalStore(
    (cb) => {
      const m = window.matchMedia(REDUCED_QUERY);
      m.addEventListener("change", cb);
      return () => m.removeEventListener("change", cb);
    },
    () => window.matchMedia(REDUCED_QUERY).matches,
    () => false,
  );
}

/** Types fresh AI text out; shows it whole otherwise. Render with key={text} so a new text starts over. */
function Typed({ text, fresh, delay = 0 }: { text: string; fresh: boolean; delay?: number }) {
  const reduced = useReducedMotion();
  const animate = fresh && !reduced;
  const [typed, setN] = useState(0);
  const n = animate ? typed : text.length;
  useEffect(() => {
    if (!animate) return;
    let timer: ReturnType<typeof setInterval> | undefined;
    const start = setTimeout(() => {
      timer = setInterval(() => {
        setN((x) => {
          const next = x + Math.max(2, Math.ceil(text.length / 120));
          if (next >= text.length && timer) clearInterval(timer);
          return Math.min(text.length, next);
        });
      }, 16);
    }, delay);
    return () => {
      clearTimeout(start);
      if (timer) clearInterval(timer);
    };
  }, [text, animate, delay]);
  return (
    <>
      {text.slice(0, n)}
      {n < text.length && <span className="ah-caret" />}
    </>
  );
}

// Polls a video render until it's ready (or failed).
function useVideoJob(jobId: string | null): AiVideoStatus {
  const [status, setStatus] = useState<AiVideoStatus>({ state: "running" });
  useEffect(() => {
    if (!jobId) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const tick = async () => {
      const next = await checkAiVideo(jobId).catch((): AiVideoStatus => ({ state: "running" }));
      if (stopped) return;
      setStatus(next);
      if (next.state === "running") timer = setTimeout(tick, 8000);
    };
    timer = setTimeout(tick, 3000);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [jobId]);
  return status;
}

function ScoreRing({ score, size = 44 }: { score: number; size?: number }) {
  const r = size / 2 - 3;
  const c = 2 * Math.PI * r;
  return (
    <span className="ah-score" style={{ width: size, height: size }}>
      <svg viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <circle className="bg" cx={size / 2} cy={size / 2} r={r} />
        <circle className="fg" cx={size / 2} cy={size / 2} r={r} strokeDasharray={c} strokeDashoffset={c * (1 - score / 100)} />
      </svg>
      <b>{score}</b>
    </span>
  );
}

/** What a pick's match is made of, from the creator's real numbers. */
function pickWhy(p: AiPick): { label: string; v: number }[] {
  const has = (w: string) => p.reason.toLowerCase().includes(w);
  return [
    { label: "Audience match", v: Math.min(99, 55 + (has("niche") ? 25 : 0) + (has("local") ? 10 : 0) + (has("platform") ? 8 : 0)) },
    { label: "Engagement", v: Math.round(Math.min(99, (p.engagement / 6) * 100)) },
    { label: "Profile quality", v: p.verified ? 92 : 64 },
    { label: "Ratings", v: p.ratingCount ? Math.round((p.rating / 5) * 100) : 50 },
    { label: "Past campaigns", v: Math.min(99, 40 + p.ratingCount * 10) },
  ];
}

const NO_MEDIA: AiMediaPage = { items: [], more: false, counts: { image: 0, video: 0 }, months: [] };

export function AiHub({
  tools,
  allowance,
  credits,
  history,
  media = NO_MEDIA,
  usage,
  voice: savedVoice,
  picks,
  brandName,
  logoUrl,
  planName,
  walletHref,
  initialTab,
  accountId,
}: {
  tools: StudioTool[];
  allowance: AiAllowance;
  credits: number;
  history: AiHistoryItem[];
  /** First page of the Library: images and videos. */
  media?: AiMediaPage;
  usage: AiUsageRow[];
  voice: BrandVoice;
  picks: AiPick[];
  brandName: string;
  logoUrl: string | null;
  planName: string | null;
  walletHref: string;
  initialTab: Tab;
  /** Keeps each account's saved chats apart on a shared browser. */
  accountId?: string;
}) {
  const router = useRouter();
  const visible = useMemo(() => tools.filter((t) => !t.off), [tools]);
  const toolById = (id: string) => visible.find((t) => t.id === id);
  const [tab, setTabState] = useState<Tab>(initialTab);
  const [toolId, setToolId] = useState(visible.find((t) => t.available)?.id ?? visible[0]?.id ?? "caption");
  const [prompt, setPrompt] = useState("");
  const [platform] = useState<string>("Instagram");
  const [tone, setTone] = useState<string>("Friendly");
  const [length, setLength] = useState<string>("Medium");
  const [ratio, setRatio] = useState("1:1");
  const [style, setStyle] = useState("Photo");
  const [duration, setDuration] = useState("8s");
  const [out, setOut] = useState<Out | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [pick, setPick] = useState(0);
  const [editing, setEditing] = useState<number | null>(null);
  const [refining, setRefining] = useState<number | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [improving, setImproving] = useState(false);
  const [voice, setVoice] = useState<BrandVoice>(savedVoice);
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  /** A creation to open in the Library viewer (from the recent row on the AI home). */
  const [libOpen, setLibOpen] = useState<string | null>(null);
  /** The starting picture in the AI home box. */
  const [pic, setPic] = useState<RefPic | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const tool = toolById(toolId);
  // Videos come vertical or wide only.
  const ratios = tool?.kind === "video" ? RATIOS.filter((r) => r.v === "9:16" || r.v === "16:9") : RATIOS;
  const ratioNow = ratios.some((r) => r.v === ratio) ? ratio : "9:16";
  const freeLeft = allowance.limit === null ? null : Math.max(0, allowance.limit - allowance.used);
  const isFreeFor = (t?: StudioTool) => !!t && (freeLeft === null || freeLeft > 0 || t.credits === 0);
  const shortFor = (t?: StudioTool) => !!t && !isFreeFor(t) && credits < t.credits;

  function say(t: string) {
    setToast(t);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 2800);
  }
  function setTab(t: Tab) {
    setTabState(t);
    const url = new URL(window.location.href);
    if (t === "home") url.searchParams.delete("tab");
    else url.searchParams.set("tab", t);
    window.history.replaceState(null, "", url.toString());
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
  function openTool(id: string, text?: string) {
    if (!toolById(id)) return;
    setToolId(id);
    if (text !== undefined) setPrompt(text);
    if (out && out.toolId !== id) setOut(null);
    setErr(null);
    setTab("create");
  }

  // Ctrl/⌘ + K jumps to the command bar from anywhere on the page.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setTabState("home");
        setTimeout(() => document.getElementById("ah-cmd")?.focus(), 60);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  async function generate(override?: { toolId: string; prompt: string; pic?: RefPic }): Promise<{ out?: Out; err?: string }> {
    const t = toolById(override?.toolId ?? toolId);
    const text = (override?.prompt ?? prompt).trim();
    const fail = (m: string) => {
      setErr(m);
      return { err: m };
    };
    if (!t || busy) return {};
    if (!t.available) return fail(t.unavailableReason ?? "This tool isn't available right now.");
    if (text.length < 3) return fail("Describe what you want in a few words.");
    if (shortFor(t)) return fail(`You need ${t.credits} credits for this. Top up from your wallet.`);
    const extras =
      t.kind === "image"
        ? `\nStyle: ${style}. Format: ${RATIOS.find((r) => r.v === ratio)?.l ?? "Square"} (${ratio}).`
        : t.kind === "video" && tab !== "home"
          ? `\nLength: about ${duration}. Format: ${ratio === "16:9" ? ratio : "9:16"}.`
          : "";
    const fd = new FormData();
    fd.set("prompt", (text + extras).slice(0, 2000));
    if (t.options.includes("platform")) fd.set("platform", platform);
    if (t.options.includes("tone")) fd.set("tone", tone);
    if (t.options.includes("length")) fd.set("length", length);
    const ref = override?.pic;
    if (ref?.blob) fd.set("ref", ref.blob, "picture.jpg");
    else if (ref?.libId) fd.set("refId", ref.libId);
    setBusy(true);
    setErr(null);
    setOut(null);
    setPick(0);
    setEditing(null);
    try {
      const res = await generateAi(t.id, undefined, fd);
      if (!res || res.error) return fail(res?.error ?? "Couldn't generate this time. Please try again.");
      const variants = res.text ? (t.id === "caption" ? splitVariants(res.text) : [res.text.trim()]) : undefined;
      const o: Out = { toolId: t.id, prompt: text, variants, image: res.image, videoJob: res.videoJob, charged: res.charged, logId: res.logId, fresh: true };
      setOut(o);
      if (t.id === "hashtags" && res.text) setPicked(new Set(hashtagGroups(res.text).flatMap((g) => g.tags).slice(0, 15)));
      router.refresh();
      return { out: o };
    } catch {
      return fail("Couldn't reach BrandGills — check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  async function refine(i: number, how: AiRefineHow) {
    if (!out?.variants || refining !== null) return;
    setRefining(i);
    const res = await refineAiText(out.toolId, out.variants[i], how).catch(() => ({ error: "Couldn't reach BrandGills — try again." }));
    setRefining(null);
    if ("error" in res) return say(res.error);
    setOut({ ...out, variants: out.variants.map((v, j) => (j === i ? res.text : v)), fresh: false });
    say(res.charged ? `Updated · ${res.charged} credit${res.charged === 1 ? "" : "s"} used` : "Updated");
    router.refresh();
  }

  /** Rewrites a prompt so the result is better; null (and a message) when it can't. */
  async function betterPrompt(t: StudioTool, text: string): Promise<string | null> {
    const res = await aiAssist({
      mode: "improve",
      field: `Prompt for the "${t.title}" AI tool`,
      hint: t.placeholder,
      current: text,
      context: [`Brand: ${brandName}`, voice.voice && `Voice: ${voice.voice}`, voice.audience && `Audience: ${voice.audience}`].filter(Boolean).join("\n"),
      maxLength: 600,
    }).catch(() => ({ error: "Couldn't reach BrandGills — try again." }));
    if ("error" in res) {
      say(res.error);
      return null;
    }
    return res.text.slice(0, 2000);
  }
  async function improvePrompt() {
    if (!tool || improving) return;
    if (prompt.trim().length < 3) return say("Write a few words first, then improve them.");
    setImproving(true);
    const better = await betterPrompt(tool, prompt);
    setImproving(false);
    if (better === null) return;
    setPrompt(better);
    say("Prompt improved");
  }

  // ---- AI home: a chat thread, one turn per prompt ----
  const [turns, setTurns] = useState<Turn[]>([]);
  // ---- chat history (this browser): every finished turn is saved into the open chat ----
  const account = accountId ?? brandName;
  const [stored, setStored] = useState<SavedChat[]>([]);
  const [chatId, setChatId] = useState<string | null>(null);
  const [histOpen, setHistOpen] = useState(false);
  // Saved chats live in this browser's storage, so they are read after the page has loaded.
  useEffect(() => {
    let live = true;
    void Promise.resolve().then(() => live && setStored(loadChats(account)));
    return () => {
      live = false;
    };
  }, [account]);
  /** A new chat gets its id with its first message, so every later turn is saved into the same chat. */
  const startChat = () => {
    if (!chatId) setChatId(`c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`);
  };
  // The open chat, built from its finished turns; it sits on top of the saved list.
  const current = useMemo<SavedChat | null>(() => {
    const done = storableTurns(turns);
    if (!chatId || !done.length) return null;
    const prev = stored.find((c) => c.id === chatId);
    return { id: chatId, title: (prev?.title ?? done[0].prompt).replace(/\s+/g, " ").slice(0, 70), at: Math.max(...done.map((t) => t.key)), turns: done };
  }, [turns, chatId, stored]);
  const chats = useMemo(() => (current ? [current, ...stored.filter((c) => c.id !== current.id)] : stored), [current, stored]);
  useEffect(() => {
    if (current) saveChats(account, chats);
  }, [account, chats, current]);
  function newChat() {
    setStored(chats);
    setToolId(visible.find((t) => t.available)?.id ?? visible[0]?.id ?? "caption");
    setTurns([]);
    setChatId(null);
    setHistOpen(false);
    setTimeout(() => document.getElementById("ah-cmd")?.focus(), 60);
  }
  function openChat(c: SavedChat) {
    setStored(chats);
    setTurns(c.turns.map((t) => ({ ...t, done: true })));
    setChatId(c.id);
    setHistOpen(false);
    if (tab !== "home") setTab("home");
  }
  function deleteChat(id: string) {
    const next = chats.filter((c) => c.id !== id);
    saveChats(account, next);
    setStored(next);
    if (id === chatId) {
      setTurns([]);
      setChatId(null);
    }
    say("Chat deleted");
  }
  function clearChats() {
    saveChats(account, []);
    setStored([]);
    setTurns([]);
    setChatId(null);
    say("All chats deleted");
  }
  const [chatBusy, setChatBusy] = useState(false);
  /**
   * A prompt from AI home. "tool" runs the chosen tool, "chat" gives a plain reply ("hii",
   * "make it shorter"). Without a mode the words decide: a tool the person picked, or the
   * first message under "What should the caption be about?", goes to the tool unless it is small talk.
   */
  async function ask(id0: string, text: string, o: { key?: number; mode?: "tool" | "chat"; picked?: boolean; label?: string; pic?: RefPic } = {}) {
    const key = o.key ?? Date.now();
    const direct = o.mode === "tool" || !!o.picked;
    // A message with a picture always goes to a tool: the picture is what to work from.
    const chat = o.pic ? false : o.mode ? o.mode === "chat" : o.picked ? isGreeting(text) : turns.length ? isChatty(text) : isTalk(text);
    // "…image banao" goes to Image, "…video" to Video: the prompt's own words beat the tool nobody picked.
    const named = direct ? null : toolFor(text, !!o.pic);
    const id = named && toolById(named) ? named : id0;
    if (!chat) setToolId(id);
    const turn: Turn = { key, toolId: id, prompt: o.label ?? text, chat, ...(o.label ? { source: text } : {}), ...(o.pic ? { pic: o.pic.preview, ref: o.pic } : {}) };
    startChat();
    setTurns((ts) => (ts.some((x) => x.key === key) ? ts.map((x) => (x.key === key ? turn : x)) : [...ts, turn]));
    if (chat) {
      const history = turns
        .filter((x) => x.done && !x.err && x.key !== key)
        .slice(-6)
        .map((x) => ({ q: x.prompt, a: x.reply ?? (answerText(x.out) || (x.out?.image ? "[an image]" : "")) }));
      setChatBusy(true);
      const r = await chatAi({ message: text, history }).catch(() => ({ error: "Couldn't reach BrandGills — check your connection and try again." }));
      setChatBusy(false);
      setTurns((ts) => ts.map((x) => (x.key === key ? { ...x, done: true, ...("error" in r ? { err: r.error } : { reply: r.text }) } : x)));
      return;
    }
    const r = await generate({ toolId: id, prompt: text, pic: o.pic });
    setErr(null);
    if (!r.out && !r.err) return setTurns((ts) => ts.filter((x) => x.key !== key));
    setTurns((ts) => ts.map((x) => (x.key === key ? { ...x, out: r.out, err: r.err, done: true } : x)));
  }
  /** The first message: the box glides from the middle of the page to the bottom. */
  function firstAsk(id: string, text: string, picked: boolean, withPic?: RefPic) {
    const go = () => void ask(id, text, { picked, pic: withPic });
    type Transition = { ready?: Promise<void>; finished?: Promise<void>; updateCallbackDone?: Promise<void> };
    const doc = document as Document & { startViewTransition?: (cb: () => void) => Transition | undefined };
    if (turns.length || !doc.startViewTransition || document.hidden || window.matchMedia(REDUCED_QUERY).matches) return go();
    const vt = doc.startViewTransition(() => flushSync(go));
    // The browser may skip the animation (tab in the background, layout changing): the chat still opens.
    const quiet = () => undefined;
    vt?.ready?.catch(quiet);
    vt?.finished?.catch(quiet);
    vt?.updateCallbackDone?.catch(quiet);
  }

  /** "Make it shorter", "Write it in Hindi": the changed answer comes as a new message, so the earlier one stays. */
  async function refineTurn(text: string, toolOf: string, how: AiRefineHow, label: string, many: boolean, key = Date.now()) {
    if (busy || chatBusy) return;
    const turn: Turn = { key, toolId: toolOf, prompt: label, refine: { how, text, many } };
    startChat();
    setTurns((ts) => (ts.some((x) => x.key === key) ? ts.map((x) => (x.key === key ? turn : x)) : [...ts, turn]));
    setChatBusy(true);
    const res = await refineAiText(toolOf, text, how).catch(() => ({ error: "Couldn't reach BrandGills — try again." }));
    setChatBusy(false);
    setTurns((ts) =>
      ts.map((x) =>
        x.key !== key ? x : "error" in res ? { ...x, done: true, err: res.error } : { ...x, done: true, out: { toolId: toolOf, prompt: label, variants: many ? splitVariants(res.text) : [res.text], charged: res.charged } },
      ),
    );
    if (!("error" in res)) router.refresh();
  }
  function retryTurn(t: Turn) {
    if (busy || chatBusy) return;
    if (t.refine) return void refineTurn(t.refine.text, t.toolId, t.refine.how, t.prompt, t.refine.many, t.key);
    // A saved chat keeps only a small copy of the picture, not the picture itself.
    if (t.pic && !t.ref) return say("Add the picture again with the paperclip to try this one more time.");
    void ask(t.toolId, t.source ?? t.prompt, { key: t.key, mode: t.chat ? "chat" : "tool", label: t.source ? t.prompt : undefined, pic: t.ref });
  }

  // ---- campaign assistant ----
  const [planForm, setPlanForm] = useState({ goal: "", product: "", audience: "", days: 14 });
  const [planResult, setPlanResult] = useState<AiCampaignPlan | null>(null);
  const [planBusy, setPlanBusy] = useState(false);
  const [planErr, setPlanErr] = useState<string | null>(null);
  async function makePlan() {
    const ideas = toolById("ideas");
    if (planBusy) return;
    if (!ideas || !ideas.available) return setPlanErr(ideas?.unavailableReason ?? "The campaign assistant isn't available right now.");
    if (planForm.goal.trim().length < 3) return setPlanErr("Tell the AI the goal of the campaign.");
    if (shortFor(ideas)) return setPlanErr(`You need ${ideas.credits} credits for this. Top up from your wallet.`);
    setPlanBusy(true);
    setPlanErr(null);
    const res = await planCampaign(planForm).catch(() => ({ error: "Couldn't reach BrandGills — try again." }));
    setPlanBusy(false);
    if ("error" in res) return setPlanErr(res.error);
    setPlanResult(res.plan);
    router.refresh();
  }

  if (visible.length === 0) {
    return (
      <div className="ah-empty card">
        <span className="ah-empty-ic">
          <Icon name="ai" size={26} />
        </span>
        <h3>No AI tools are available right now</h3>
        <p>BrandGills has turned the AI tools off for your account.</p>
      </div>
    );
  }

  return (
    <div className="ah">

      {tab !== "home" && tab !== "library" && (
        <div>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setTab("home")}>
            <Icon name="chevronLeft" size={14} /> Back to AI home
          </button>
        </div>
      )}

      <ChatHistory open={histOpen} chats={chats} currentId={chatId} onClose={() => setHistOpen(false)} onOpen={openChat} onNew={newChat} onDelete={deleteChat} onClear={clearChats} />

      {tab === "home" && (
        <div className={`aih${turns.length ? " chat" : ""}`}>
          <div className="aih-top">
            {turns.length > 0 && (
              <button type="button" className="aih-link" onClick={newChat}>
                <Icon name="edit" size={16} /> New chat
              </button>
            )}
            <button type="button" className="aih-link" onClick={() => setTab("library")}>
              <Icon name="grid" size={16} /> Library
            </button>
            <button type="button" className="aih-link" onClick={() => setHistOpen(true)}>
              <Icon name="clock" size={16} /> History
            </button>
          </div>
          {turns.length > 0 && (
            <ChatThread
              turns={turns}
              toolById={toolById}
              walletHref={walletHref}
              onRetry={retryTurn}
              onLibrary={() => setTab("library")}
              onUsePic={(t) => {
                if (!t.out?.image || !t.out.logId) return;
                setPic({ preview: t.out.image, name: `Your ${(CARD_TITLE[t.toolId] ?? "picture").toLowerCase()}`, meta: "From your Library", libId: t.out.logId });
                setTimeout(() => document.getElementById("ah-cmd")?.focus(), 60);
              }}
              onAsk={(id, text, label) => void ask(id, text, { mode: "tool", label })}
              onRefine={(t, how, label) => {
                const v = t.out?.variants ?? [];
                void refineTurn(v.length > 1 ? v.map((x, i) => `${i + 1}. ${x}`).join("\n\n") : (v[0] ?? ""), t.toolId, how, label, v.length > 1);
              }}
              busy={busy || chatBusy}
              onOpen={(t) => {
                if (t.out) setOut(t.out);
                openTool(t.toolId, t.source ?? t.prompt);
              }}
              say={say}
            />
          )}
          <div className="aih-mid">
            <div className="aih-col">
              {turns.length === 0 && <h1>What shall we create today?</h1>}
              <div className="aih-comp">
                <Composer
                  visible={visible}
                  toolId={toolId}
                  toolById={toolById}
                  onPickTool={setToolId}
                  onGo={firstAsk}
                  pic={pic}
                  onPic={setPic}
                  onPlan={() => setTab("plan")}
                  onImprove={async (id, text) => {
                    const t = toolById(id);
                    return t ? betterPrompt(t, text) : null;
                  }}
                  chat={turns.length > 0}
                  busy={busy || chatBusy}
                  onNotice={say}
                />
              </div>
              {turns.length === 0 && (
                <RecentCreations
                  items={media.items}
                  onAll={() => setTab("library")}
                  onOpen={(id) => {
                    setLibOpen(id);
                    setTab("library");
                  }}
                />
              )}
            </div>
          </div>
          <p className="aih-foot">BrandGills AI can make mistakes. Check important info.</p>
        </div>
      )}

      {tab === "create" && tool && (
        <div className="ah-studio">
          <div className="card ah-panel">
            <div className="ah-psec">
              <h3>
                <Icon name="grid" size={13} /> Tool
              </h3>
              <div className="ah-tsel">
                {visible.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    className={`${t.id === toolId ? "on" : ""}${t.available ? "" : " off"}`}
                    onClick={() => {
                      setToolId(t.id);
                      setErr(null);
                    }}
                    title={t.available ? t.description : t.unavailableReason}
                  >
                    <Icon name={TOOL_ICON[t.id] ?? "ai"} size={16} />
                    {t.title}
                  </button>
                ))}
              </div>
            </div>
            <div className="ah-psec ah-fields">
              <div className="ah-f ah-prompt">
                <label htmlFor="ah-prompt">{tool.kind === "text" ? "What's it about?" : "Describe it"}</label>
                <textarea
                  id="ah-prompt"
                  className="input"
                  rows={4}
                  maxLength={2000}
                  value={prompt}
                  placeholder={tool.available ? tool.placeholder : (tool.unavailableReason ?? "")}
                  disabled={!tool.available}
                  onChange={(e) => setPrompt(e.target.value)}
                  onKeyDown={(e) => {
                    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
                      e.preventDefault();
                      void generate();
                    }
                  }}
                />
                <div className="ah-pbar">
                  <MicButton value={prompt} onChange={setPrompt} onNotice={say} disabled={!tool.available} />
                  <button type="button" className="ah-enh" onClick={improvePrompt} disabled={improving || !tool.available}>
                    {improving ? <span className="spinner" /> : <Icon name="ai" size={13} />} Improve prompt
                  </button>
                  <span className="ah-count">{prompt.length}/2000</span>
                </div>
              </div>
              {tool.options.includes("tone") && <Chips label="Tone" items={[...AI_TONES]} value={tone} onChange={setTone} />}
              {tool.options.includes("length") && <Seg label="Length" items={[...AI_LENGTHS]} value={length} onChange={setLength} />}
              {tool.kind !== "text" && (
                <Chips label="Size" items={ratios.map((r) => r.v)} labels={ratios.map((r) => `${r.l} · ${r.v}`)} value={ratioNow} onChange={setRatio} />
              )}
              {tool.kind === "image" && <Chips label="Style" items={STYLES} value={style} onChange={setStyle} />}
              {tool.kind === "video" && <Seg label="Length" items={DURATIONS} value={duration} onChange={setDuration} />}
            </div>
            <div className="ah-gen">
              <span className="ah-cost">
                {isFreeFor(tool) ? (
                  freeLeft === null || tool.credits === 0 ? (
                    <b>Free</b>
                  ) : (
                    <>
                      <b>Included</b> in your plan · {freeLeft} left this month
                    </>
                  )
                ) : (
                  <>
                    Costs <b>{tool.credits} credits</b> · you have {credits}
                  </>
                )}
              </span>
              {shortFor(tool) ? (
                <Link href={walletHref} className="btn btn-primary">
                  Buy credits
                </Link>
              ) : (
                <button type="button" className="btn btn-primary ah-go" onClick={() => void generate()} disabled={busy || !tool.available}>
                  {busy ? <span className="spinner" /> : <Icon name="ai" size={15} />} {busy ? "Creating…" : "Generate"}
                </button>
              )}
            </div>
          </div>

          <div className="card ah-out">
            {err && (
              <div className="ah-err" role="alert">
                <Icon name="warning" size={14} /> {err}
              </div>
            )}
            {busy ? (
              <OutLoading tool={tool} />
            ) : !out || out.toolId !== toolId ? (
              <OutEmpty tool={tool} onTemplate={(t) => openTool(t.tool, t.prompt)} />
            ) : (
              <Output
                out={out}
                tool={tool}
                platform={platform}
                pick={pick}
                setPick={setPick}
                editing={editing}
                setEditing={setEditing}
                refining={refining}
                onRefine={refine}
                onEdit={(i, text) => setOut({ ...out, variants: out.variants?.map((v, j) => (j === i ? text : v)), fresh: false })}
                picked={picked}
                setPicked={setPicked}
                brandName={brandName}
                logoUrl={logoUrl}
                onRegenerate={() => void generate({ toolId: out.toolId, prompt: out.prompt })}
                onToVideo={(text) => {
                  openTool("video", text.slice(0, 1500));
                  setRatio("9:16");
                  setDuration("15s");
                }}
                say={say}
              />
            )}
          </div>
        </div>
      )}

      {tab === "plan" && (
        <PlanTab
          form={planForm}
          setForm={setPlanForm}
          plan={planResult}
          busy={planBusy}
          err={planErr}
          onMake={makePlan}
          ideasTool={toolById("ideas")}
          isFree={isFreeFor(toolById("ideas"))}
          picks={picks}
          onCreatePosts={(idea) => openTool("caption", `${idea.title}: ${idea.detail}`)}
          say={say}
        />
      )}

      {tab === "library" && (
        <AiLibrary
          initial={media}
          openId={libOpen}
          onBack={() => {
            setLibOpen(null);
            setTab("home");
          }}
          onMakeSimilar={(h) => {
            setLibOpen(null);
            openTool(toolIdOf(h), h.prompt ?? "");
          }}
          onChanged={() => router.refresh()}
          renderPending={(id) => <VideoJob jobId={id} />}
        />
      )}

      {tab === "usage" && <UsageTab usage={usage} allowance={allowance} freeLeft={freeLeft} credits={credits} planName={planName} history={history} toolById={toolById} walletHref={walletHref} />}

      {voiceOpen && (
        <VoiceModal
          voice={voice}
          brandName={brandName}
          onClose={() => setVoiceOpen(false)}
          onSaved={(v) => {
            setVoice(v);
            setVoiceOpen(false);
            say("Brand voice saved. The AI uses it from now on.");
          }}
        />
      )}

      <div className={`ah-toast${toast ? " on" : ""}`} role="status" aria-live="polite">
        {toast}
      </div>
    </div>
  );
}

function Chips({ label, items, labels, value, onChange }: { label: string; items: string[]; labels?: string[]; value: string; onChange: (v: string) => void }) {
  return (
    <div className="ah-f">
      <span className="ah-lbl">{label}</span>
      <div className="ah-chips" role="group" aria-label={label}>
        {items.map((it, i) => (
          <button key={it} type="button" className={value === it ? "on" : ""} aria-pressed={value === it} onClick={() => onChange(it)}>
            {labels?.[i] ?? it}
          </button>
        ))}
      </div>
    </div>
  );
}

function Seg({ label, items, value, onChange }: { label: string; items: string[]; value: string; onChange: (v: string) => void }) {
  return (
    <div className="ah-f">
      <span className="ah-lbl">{label}</span>
      <div className="ah-seg" role="group" aria-label={label}>
        {items.map((it) => (
          <button key={it} type="button" className={value === it ? "on" : ""} aria-pressed={value === it} onClick={() => onChange(it)}>
            {it}
          </button>
        ))}
      </div>
    </div>
  );
}

// ======================= HOME =======================
// One page: the prompt box in the middle. After the first message the conversation sits
// above it and the box moves to the bottom. Styles: app/ai-home.css.
const ASKS: Record<string, string> = {
  caption: "What should the caption be about?",
  hashtags: "What is the post about?",
  post: "What should the post say?",
  script: "What is the reel about?",
  blog: "What is the article about?",
  ad_copy: "What is the ad for?",
  email: "What is the email about?",
  ideas: "What do you need ideas for?",
  image: "Describe the picture you want",
  poster: "What is the poster for?",
  video: "Describe the video you want",
};

/** Ready prompts under "Write a caption" and "Design a poster". */
const IDEAS: Record<string, string[]> = {
  caption: ["Write a caption for our weekend offer", "Write a caption that introduces a new product", "Write a caption to thank our regular customers", "Write a short caption for a festive sale"],
  poster: ["Design a poster for our weekend sale", "Design a poster for a new product launch", "Design a poster for our festive offer", "Design a poster that says we are open late"],
  video: ["Make a short video of our weekend offer", "Make a reel showing a new product", "Make a short video thanking our customers", "Make a festive sale video"],
};

/** A suggestion with the words the person typed in bold. */
function Matched({ text, typed }: { text: string; typed: string }) {
  const words = typed.toLowerCase().split(/[^\p{L}\p{N}%]+/u).filter((w) => w.length >= 2);
  return (
    <>
      {text.split(/(\s+)/).map((part, i) => {
        const w = part.toLowerCase().replace(/[^\p{L}\p{N}%]/gu, "");
        return w && words.some((t) => w.startsWith(t)) ? <b key={i}>{part}</b> : part;
      })}
    </>
  );
}

const costText = (t: StudioTool) => (t.credits === 0 ? "Free" : `${t.credits} credit${t.credits === 1 ? "" : "s"}`);

/** What to write when a picture is in the box, by the kind of tool. */
const PIC_ASKS: Record<StudioTool["kind"], string> = {
  text: "What should it say about this picture?",
  image: "What should change? e.g. put it on a marble table",
  video: "How should it move? e.g. slow zoom in, steam rising",
};
const picAsk = (t: StudioTool) => (t.id === "poster" ? "What is the poster for? e.g. 20% off this weekend" : PIC_ASKS[t.kind]);
/** Ideas under the box once a picture is in. */
const PIC_IDEAS: { tool: string; label: string; prompt: string }[] = [
  { tool: "image", label: "Remove the background", prompt: "Remove the background and place it on a clean white background" },
  { tool: "image", label: "Festive look", prompt: "Put it on a warm festive backdrop with soft lights" },
  { tool: "poster", label: "Sale poster with this", prompt: "A weekend sale poster: 20% off, visit us today" },
  { tool: "video", label: "Turn it into a short video", prompt: "Slow zoom in with gentle movement, cosy mood, about 5 seconds" },
  { tool: "caption", label: "Caption for this photo", prompt: "A fun Instagram caption for this photo" },
];

/** Picks one of the person's own Library images as a starting picture. */
function PicturePicker({ onPick, onClose }: { onPick: (p: RefPic) => void; onClose: () => void }) {
  const [items, setItems] = useState<AiHistoryItem[] | null>(null);
  const [failed, setFailed] = useState(false);
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });
  useEffect(() => {
    let live = true;
    listAiMedia({ kind: "image", q: "", when: "any", sort: "new", offset: 0 })
      .then((r) => live && setItems(r.items.filter((h) => h.status === "success" && !!h.output && /^(https?:\/\/|data:image\/)/.test(h.output))))
      .catch(() => live && setFailed(true));
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close.current();
    window.addEventListener("keydown", onKey);
    return () => {
      live = false;
      window.removeEventListener("keydown", onKey);
    };
  }, []);
  const title = (h: AiHistoryItem) => (h.prompt ?? "").split(/\n/)[0].trim() || "Your picture";
  return (
    <div className="aih-pick-scrim" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="aih-pick" role="dialog" aria-modal="true" aria-labelledby="aih-pick-h">
        <header>
          <b id="aih-pick-h">Choose from your Library</b>
          <button type="button" className="aih-ic" aria-label="Close" onClick={onClose}>
            <Icon name="close" size={16} />
          </button>
        </header>
        <div className="aih-pick-body">
          {failed ? (
            <p className="aih-pick-empty">Couldn&apos;t reach BrandGills. Close this and try again.</p>
          ) : !items ? (
            <p className="aih-pick-empty">
              <span className="aih-spin" aria-hidden /> Loading your pictures…
            </p>
          ) : items.length === 0 ? (
            <p className="aih-pick-empty">No pictures yet. Images and posters you make show up here.</p>
          ) : (
            <div className="aih-pick-grid">
              {items.map((h) => (
                <button key={h.id} type="button" title={title(h)} aria-label={title(h)} onClick={() => onPick({ preview: h.output!, name: title(h), meta: "From your Library", libId: h.id })}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={h.output!} alt="" loading="lazy" />
                </button>
              ))}
            </div>
          )}
        </div>
        <footer>Pick one picture. Videos can&apos;t be used as a starting picture.</footer>
      </div>
    </div>
  );
}

function Composer({
  visible,
  toolId,
  toolById,
  onPickTool,
  onGo,
  pic,
  onPic,
  onPlan,
  onImprove,
  chat,
  busy,
  onNotice,
}: {
  visible: StudioTool[];
  toolId: string;
  toolById: (id: string) => StudioTool | undefined;
  onPickTool: (id: string) => void;
  /** `picked`: the person chose the tool themselves, so the words go straight to it. */
  onGo: (toolId: string, prompt: string, picked: boolean, pic?: RefPic) => void;
  /** The starting picture in the box. */
  pic: RefPic | null;
  onPic: (pic: RefPic | null) => void;
  onPlan: () => void;
  /** Rewrites the prompt; null when it couldn't (the reason has been shown). */
  onImprove: (toolId: string, text: string) => Promise<string | null>;
  /** A conversation is showing above. */
  chat: boolean;
  busy: boolean;
  onNotice: (msg: string) => void;
}) {
  const [cmd, setCmd] = useState("");
  const [before, setBefore] = useState<string | null>(null);
  const [improving, setImproving] = useState(false);
  const [menuIdx, setMenuIdx] = useState(0);
  const [menuOpen, setMenuOpen] = useState(false);
  const [picked, setPicked] = useState(false);
  const [ideasFor, setIdeasFor] = useState<string | null>(null);
  // Suggestions under the box: shown while typing, hidden once one is chosen or the box is left.
  const [sugOn, setSugOn] = useState(false);
  const [sugIdx, setSugIdx] = useState(-1);
  const [picMenu, setPicMenu] = useState(false);
  const [picker, setPicker] = useState(false);
  const [dropping, setDropping] = useState(false);
  const [reading, setReading] = useState(false);
  const dragDepth = useRef(0);
  const fileInput = useRef<HTMLInputElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const current = toolById(toolId) ?? visible[0];
  const available = visible.filter((t) => t.available);
  const slash = cmd.startsWith("/");
  const menu = menuOpen ? available : slash ? available.filter((t) => t.title.toLowerCase().includes(cmd.slice(1).trim().toLowerCase())) : [];
  const ready = !busy && !improving && !slash && cmd.trim().length >= 2;
  const ideas = !chat && ideasFor ? IDEAS[ideasFor] : undefined;
  const allowedIds = useMemo(() => new Set(available.map((t) => t.id)), [available]);
  const sugs: PromptSuggestion[] = useMemo(() => {
    if (!sugOn || slash || menuOpen || improving || !current || isTalk(cmd)) return [];
    const hint = TOOL_WORDS.find(([, re]) => re.test(cmd));
    return promptSuggestions(cmd, { allowed: allowedIds, current: current.id, toolHint: hint?.[0] ?? null, toolWord: hint?.[1] ?? null });
  }, [sugOn, slash, menuOpen, improving, current, cmd, allowedIds]);

  // The box grows with the text, up to about six lines.
  useEffect(() => {
    const el = field.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 180)}px`;
    el.classList.toggle("long", el.scrollHeight > 182);
  }, [cmd, chat]);

  function focus() {
    setTimeout(() => field.current?.focus(), 0);
  }
  function write(text: string) {
    setCmd(text);
    setSugOn(false);
    setSugIdx(-1);
    setBefore(null);
    setMenuIdx(0);
    setMenuOpen(false);
  }
  function choose(id: string) {
    onPickTool(id);
    setPicked(true);
    if (slash) setCmd("");
    setMenuIdx(0);
    setMenuOpen(false);
    setIdeasFor(null);
    focus();
  }
  function quick(id: string) {
    onPickTool(id);
    setPicked(true);
    setMenuOpen(false);
    setIdeasFor((x) => (x === id ? null : id));
  }
  function takeSuggestion(s: PromptSuggestion) {
    onPickTool(s.tool);
    setPicked(true);
    write(s.text);
    setIdeasFor(null);
    setTimeout(() => {
      const el = field.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(el.value.length, el.value.length);
    }, 0);
  }
  async function improve() {
    if (!current || improving) return;
    const was = cmd;
    setImproving(true);
    const better = await onImprove(current.id, was);
    setImproving(false);
    if (better === null) return;
    setCmd(better);
    setBefore(was);
    focus();
  }
  /** A picture is in: a picture usually means "change this picture", so captions switch to Image. */
  function attach(p: RefPic) {
    onPic(p);
    // Not counted as the person's choice: "…make a video" still goes to Video.
    if (current?.kind === "text" && current.id === "caption" && !cmd.trim() && toolById("image")?.available) onPickTool("image");
    setIdeasFor(null);
    focus();
  }
  async function addFile(file?: File | null) {
    if (!file || reading) return;
    setReading(true);
    const p = await preparePicture(file);
    setReading(false);
    if ("error" in p) return onNotice(p.error);
    attach(p);
  }
  function send() {
    if (!ready || !current) return;
    onGo(current.id, cmd.trim(), picked, pic ?? undefined);
    onPic(null);
    write("");
    setPicked(false);
    setIdeasFor(null);
    // On phones the keyboard would cover the answer.
    if (window.matchMedia("(pointer: fine)").matches) focus();
    else field.current?.blur();
  }

  return (
    <>
      <form
        className={`aih-box${improving ? " fixing" : ""}${dropping ? " dropping" : ""}`}
        autoComplete="off"
        onDragEnter={(e) => {
          if (!Array.from(e.dataTransfer.types).includes("Files")) return;
          e.preventDefault();
          dragDepth.current += 1;
          setDropping(true);
        }}
        onDragOver={(e) => {
          if (Array.from(e.dataTransfer.types).includes("Files")) e.preventDefault();
        }}
        onDragLeave={() => {
          dragDepth.current = Math.max(0, dragDepth.current - 1);
          if (!dragDepth.current) setDropping(false);
        }}
        onDrop={(e) => {
          if (!e.dataTransfer.files.length) return;
          e.preventDefault();
          dragDepth.current = 0;
          setDropping(false);
          void addFile(e.dataTransfer.files[0]);
        }}
        onMouseUp={(e) => {
          // A click on the empty part of the box starts typing.
          if (!(e.target as Element).closest("button, textarea, .aih-menu, .aih-att")) field.current?.focus();
        }}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            setMenuOpen(false);
            setPicMenu(false);
            setSugOn(false);
            if (slash) setCmd("");
          } else if (menu.length && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
            e.preventDefault();
            setMenuIdx((i) => (i + (e.key === "ArrowDown" ? 1 : -1) + menu.length) % menu.length);
          } else if (sugs.length && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
            e.preventDefault();
            // -1 is the person's own words.
            setSugIdx((i) => ((i + 1 + (e.key === "ArrowDown" ? 1 : -1) + sugs.length + 1) % (sugs.length + 1)) - 1);
          } else if (sugs.length && sugIdx >= 0 && e.key === "Tab" && !e.shiftKey) {
            e.preventDefault();
            takeSuggestion(sugs[sugIdx]);
          }
        }}
        onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
            setMenuOpen(false);
            setPicMenu(false);
            setSugOn(false);
          }
        }}
        onSubmit={(e) => {
          e.preventDefault();
          if (slash && menu.length) return choose(menu[Math.min(menuIdx, menu.length - 1)].id);
          if (sugIdx >= 0 && sugs[sugIdx]) return takeSuggestion(sugs[sugIdx]);
          send();
        }}
      >
        {dropping && (
          <div className="aih-drop" aria-hidden>
            <span>
              <Icon name="upload" size={18} /> Drop the picture here
            </span>
          </div>
        )}
        {(pic || reading) && (
          <div className="aih-att">
            <span className="aih-att-pic">
              {pic ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={pic.preview} alt="Your picture" />
              ) : (
                <span className="aih-spin" aria-hidden />
              )}
              {pic && (
                <button type="button" className="aih-att-x" aria-label="Remove picture" title="Remove picture" onClick={() => onPic(null)}>
                  <Icon name="close" size={12} />
                </button>
              )}
            </span>
            <span className="aih-att-txt">
              <b>{pic ? pic.name : "Adding your picture…"}</b>
              {pic && (
                <>
                  {pic.meta} ·{" "}
                  <button type="button" onClick={() => setPicMenu(true)}>
                    Change
                  </button>
                </>
              )}
            </span>
          </div>
        )}
        <textarea
          ref={field}
          id="ah-cmd"
          rows={1}
          value={cmd}
          maxLength={2000}
          readOnly={improving}
          aria-label="Describe what to create"
          aria-autocomplete="list"
          aria-controls={sugs.length ? "aih-sug" : undefined}
          aria-activedescendant={sugIdx >= 0 && sugs.length ? `aih-sug-${sugIdx}` : undefined}
          placeholder={pic && current ? picAsk(current) : chat && !picked ? "Ask for a change or something new" : ((current && ASKS[current.id]) ?? "Describe what you want")}
          onPaste={(e) => {
            const file = Array.from(e.clipboardData.files).find((x) => x.type.startsWith("image/"));
            if (!file) return;
            e.preventDefault();
            void addFile(file);
          }}
          onChange={(e) => {
            write(e.target.value);
            setSugOn(true);
          }}
          onKeyDown={(e) => {
            // Enter sends, Shift + Enter starts a new line.
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              e.currentTarget.form?.requestSubmit();
            }
          }}
        />
        <div className="aih-bar">
          <button
            type="button"
            className={`aih-ic aih-clip${pic ? " on" : ""}`}
            aria-label="Add a picture"
            title="Add a picture"
            aria-haspopup="menu"
            aria-expanded={picMenu}
            disabled={busy}
            onClick={() => {
              setMenuOpen(false);
              setPicMenu((o) => !o);
            }}
          >
            <Icon name="paperclip" size={18} />
          </button>
          {current && (
            <button
              type="button"
              className="aih-tool"
              aria-haspopup="listbox"
              aria-expanded={menuOpen}
              title="Choose what to make"
              onClick={() => {
                setPicMenu(false);
                setMenuOpen((o) => !o);
                setMenuIdx(Math.max(0, available.findIndex((t) => t.id === current.id)));
              }}
            >
              <Icon name={TOOL_ICON[current.id] ?? "ai"} size={16} />
              <span>{current.title}</span>
              <Icon name="chevronDown" size={14} />
            </button>
          )}
          <span className="aih-sp" />
          {before !== null ? (
            <button type="button" className="aih-tool aih-fix" onClick={() => write(before)} title="Go back to my words">
              <Icon name="reply" size={16} />
              <span>Undo</span>
            </button>
          ) : (
            cmd.trim().length >= 6 &&
            !slash &&
            !busy && (
              <button type="button" className="aih-tool aih-fix" onClick={() => void improve()} disabled={improving} title="Rewrite my text so the result is better">
                <Icon name={improving ? "refresh" : "ai"} size={16} />
                <span>{improving ? "Improving" : "Improve"}</span>
              </button>
            )
          )}
          <MicButton className="aih-mic" size={18} value={cmd} onChange={write} onNotice={onNotice} disabled={improving} />
          <span className="aih-div" aria-hidden />
          <button type="submit" className={`aih-send${ready ? " ready" : ""}`} aria-label={busy ? "Working" : "Send"} title={busy ? "Working" : "Send (Enter)"} disabled={!ready && !(slash && menu.length)}>
            {busy ? <span className="aih-spin" aria-hidden /> : <Icon name="arrowRight" size={18} />}
          </button>
        </div>
        {sugs.length > 0 && (
          <div className="aih-sug" id="aih-sug" role="listbox" aria-label="Suggestions">
            {sugs.map((x, i) => (
              <button
                key={x.text}
                id={`aih-sug-${i}`}
                type="button"
                role="option"
                tabIndex={-1}
                aria-selected={i === sugIdx}
                className={i === sugIdx ? "at" : undefined}
                onMouseEnter={() => setSugIdx(i)}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => takeSuggestion(x)}
              >
                <Icon name={TOOL_ICON[x.tool] ?? "ai"} size={16} />
                <span>
                  <Matched text={x.text} typed={cmd} />
                </span>
                <small>{toolById(x.tool)?.title}</small>
              </button>
            ))}
          </div>
        )}
        {picMenu && (
          <div className="aih-menu aih-picmenu" role="menu" aria-label="Add a picture">
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setPicMenu(false);
                fileInput.current?.click();
              }}
            >
              <Icon name="upload" size={16} />
              <span>
                Upload a picture
                <small>JPG, PNG or WebP, up to 10 MB</small>
              </span>
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setPicMenu(false);
                setPicker(true);
              }}
            >
              <Icon name="grid" size={16} />
              <span>
                Choose from Library
                <small>Something you made before</small>
              </span>
            </button>
          </div>
        )}
        <input
          ref={fileInput}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          hidden
          onChange={(e) => {
            void addFile(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
        {menu.length > 0 && (
          <div className="aih-menu" role="listbox" aria-label="Tools">
            {menu.map((t, i) => (
              <button key={t.id} type="button" role="option" aria-selected={t.id === current?.id} className={`${t.id === current?.id ? "on" : ""}${i === menuIdx ? " at" : ""}`} title={t.description} onMouseEnter={() => setMenuIdx(i)} onClick={() => choose(t.id)}>
                <Icon name={TOOL_ICON[t.id] ?? "ai"} size={16} />
                <span>{t.title}</span>
                <small>{costText(t)}</small>
              </button>
            ))}
          </div>
        )}
      </form>
      {pic && current && (
        <p className="aih-pichint">
          {current.kind === "video" ? "Faces of real people can't be turned into a video." : "The AI starts from your picture."}
          {!chat && " Paste or drag in another picture to swap it."}
        </p>
      )}
      {picker && (
        <PicturePicker
          onClose={() => setPicker(false)}
          onPick={(p) => {
            setPicker(false);
            attach(p);
          }}
        />
      )}
      {!chat && pic && !cmd.trim() && (
        <div className="aih-quick">
          {PIC_IDEAS.filter((x) => toolById(x.tool)?.available).map((x) => (
            <button key={x.label} type="button" onClick={() => takeSuggestion({ tool: x.tool, text: x.prompt })}>
              <Icon name={TOOL_ICON[x.tool] ?? "ai"} size={16} /> {x.label}
            </button>
          ))}
        </div>
      )}
      {!chat && !(pic && !cmd.trim()) && (
        <div className="aih-quick">
          {toolById("caption")?.available && (
            <button type="button" className={ideasFor === "caption" ? "on" : undefined} aria-expanded={ideasFor === "caption"} onClick={() => quick("caption")}>
              <Icon name="edit" size={16} /> Write a caption
            </button>
          )}
          {toolById("poster")?.available && (
            <button type="button" className={ideasFor === "poster" ? "on" : undefined} aria-expanded={ideasFor === "poster"} onClick={() => quick("poster")}>
              <Icon name="grid" size={16} /> Design a poster
            </button>
          )}
          {toolById("video")?.available && (
            <button type="button" className={ideasFor === "video" ? "on" : undefined} aria-expanded={ideasFor === "video"} onClick={() => quick("video")}>
              <Icon name="video" size={16} /> Make a video
            </button>
          )}
          <button type="button" onClick={onPlan}>
            <Icon name="calendar" size={16} /> Plan a campaign
          </button>
        </div>
      )}
      {ideas && (
        <div className="aih-ideas">
          {ideas.map((x) => (
            <button
              key={x}
              type="button"
              onClick={() => {
                write(x);
                focus();
              }}
            >
              {x}
            </button>
          ))}
        </div>
      )}
    </>
  );
}

// ======================= AI home: chat history =======================
interface SavedChat {
  id: string;
  title: string;
  at: number;
  turns: Turn[];
}
const CHAT_LIMIT = 40;
const chatKey = (account: string) => `bg.aiChats.v1:${account}`;
function loadChats(account: string): SavedChat[] {
  try {
    const raw = JSON.parse(localStorage.getItem(chatKey(account)) ?? "[]");
    return Array.isArray(raw) ? (raw as SavedChat[]).filter((c) => c && c.id && Array.isArray(c.turns)) : [];
  } catch {
    return [];
  }
}
/** Finished turns only; very large inline images are left out so storage stays small. */
function storableTurns(turns: Turn[]): Turn[] {
  return turns
    .filter((t) => t.done)
    .map((t0) => {
      // The picture itself (an upload) isn't kept, only its small copy.
      const t: Turn = { ...t0 };
      delete t.ref;
      if (t.pic && t.pic.length > 250_000) delete t.pic;
      if (!t.out) return t;
      const { fresh: _fresh, ...out } = t.out;
      if (out.image?.startsWith("data:") && out.image.length > 250_000) delete out.image;
      return { ...t, out };
    });
}
function saveChats(account: string, chats: SavedChat[]) {
  let list = chats.slice(0, CHAT_LIMIT);
  if (!list.length) {
    try {
      localStorage.removeItem(chatKey(account));
    } catch {
      /* storage unavailable */
    }
    return;
  }
  while (list.length) {
    try {
      localStorage.setItem(chatKey(account), JSON.stringify(list));
      return;
    } catch {
      list = list.slice(0, -1); // storage full: drop the oldest chat and try again
    }
  }
}
function chatGroup(at: number): string {
  const d0 = new Date();
  d0.setHours(0, 0, 0, 0);
  const t = d0.getTime();
  if (at >= t) return "Today";
  if (at >= t - 86_400_000) return "Yesterday";
  if (at >= t - 7 * 86_400_000) return "Previous 7 days";
  if (at >= t - 30 * 86_400_000) return "Previous 30 days";
  return "Older";
}

function ChatHistory({
  open,
  chats,
  currentId,
  onClose,
  onOpen,
  onNew,
  onDelete,
  onClear,
}: {
  open: boolean;
  chats: SavedChat[];
  currentId: string | null;
  onClose: () => void;
  onOpen: (c: SavedChat) => void;
  onNew: () => void;
  onDelete: (id: string) => void;
  onClear: () => void;
}) {
  const [q, setQ] = useState("");
  const [confirmClear, setConfirmClear] = useState(false);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);
  if (!open) return null;
  const s = q.trim().toLowerCase();
  const shown = s ? chats.filter((c) => c.title.toLowerCase().includes(s) || c.turns.some((t) => t.prompt.toLowerCase().includes(s))) : chats;
  const groups: { label: string; items: SavedChat[] }[] = [];
  for (const c of shown) {
    const label = chatGroup(c.at);
    const g = groups.find((x) => x.label === label);
    if (g) g.items.push(c);
    else groups.push({ label, items: [c] });
  }
  return (
    <>
      <div className="ahx-hist-scrim" onClick={onClose} aria-hidden />
      <aside className="ahx-hist" role="dialog" aria-label="Chat history">
        <div className="ahx-hist-h">
          <b>
            <Icon name="clock" size={16} /> Chats
          </b>
          <button type="button" className="ahx-hist-x" aria-label="Close history" onClick={onClose}>
            <Icon name="close" size={16} />
          </button>
        </div>
        <button type="button" className="ahx-hist-new" onClick={onNew}>
          <Icon name="edit" size={15} /> New chat
        </button>
        <label className="ahx-hist-search">
          <Icon name="search" size={14} />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search chats" aria-label="Search chats" />
        </label>
        <div className="ahx-hist-list">
          {!chats.length ? (
            <div className="ahx-hist-empty">
              <Icon name="chat" size={22} />
              <b>No chats yet</b>
              <span>Your conversations with BrandGills AI show up here.</span>
            </div>
          ) : !shown.length ? (
            <div className="ahx-hist-empty">
              <span>No chat matches “{q}”.</span>
            </div>
          ) : (
            groups.map((g) => (
              <div key={g.label} className="ahx-hist-g">
                <small>{g.label}</small>
                {g.items.map((c) => (
                  <div key={c.id} className={`ahx-hist-row${c.id === currentId ? " on" : ""}`}>
                    <button type="button" className="ahx-hist-open" onClick={() => onOpen(c)} title={c.title}>
                      <span className="ahx-hist-tt">{c.title}</span>
                      <span className="ahx-hist-sub">
                        {c.turns.length} {c.turns.length === 1 ? "message" : "messages"} · {ago(new Date(c.at).toISOString())}
                      </span>
                    </button>
                    <button type="button" className="ahx-hist-del" aria-label={`Delete chat: ${c.title}`} title="Delete" onClick={() => onDelete(c.id)}>
                      <Icon name="trash" size={14} />
                    </button>
                  </div>
                ))}
              </div>
            ))
          )}
        </div>
        {chats.length > 0 && (
          <div className="ahx-hist-f">
            {confirmClear ? (
              <>
                <span>Delete all {chats.length} chats?</span>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setConfirmClear(false)}>
                  Cancel
                </button>
                <button
                  type="button"
                  className="btn btn-sm ahx-hist-danger"
                  onClick={() => {
                    setConfirmClear(false);
                    onClear();
                  }}
                >
                  Delete all
                </button>
              </>
            ) : (
              <>
                <span>Saved on this device</span>
                <button type="button" className="ahx-hist-clear" onClick={() => setConfirmClear(true)}>
                  Clear all
                </button>
              </>
            )}
          </div>
        )}
      </aside>
    </>
  );
}

// ======================= AI home: chat thread =======================
interface Turn {
  key: number;
  toolId: string;
  /** What the person asked, as shown in the conversation. */
  prompt: string;
  /** The full prompt behind a short label ("Add hashtags"). */
  source?: string;
  /** A small copy of the starting picture sent with it. */
  pic?: string;
  /** The starting picture itself, for "Try again" (not saved with the chat). */
  ref?: RefPic;
  /** A changed version of an earlier answer. */
  refine?: { how: AiRefineHow; text: string; many: boolean };
  /** A plain chat message (no tool): the answer is `reply`. */
  chat?: boolean;
  reply?: string;
  out?: Out;
  err?: string;
  done?: boolean;
}

/** Words that ask for new content: these prompts go to the chosen tool. */
const MAKE_RE = /\b(write|create|make|generate|draft|design|captions?|hashtags?|posts?|reels?|script|blog|article|email|newsletter|ads?|copy|poster|banner|flyer|image|photo|picture|video|plan|campaign|likh\w*|bana\w*|bna\w*)\b|लिख|बना/i;
/** Greetings, thanks, small talk. */
const CHAT_RE = /^(hi+|hello+|hey+|helo|hlo|yo|namaste|namaskar|salaam|good (morning|afternoon|evening|night)|thanks?|thank you|thx|ok+|okay|cool|nice|great|bye|kaise ho|kya haal|how are you|who are you|what can you do|help)\b|^(नमस्ते|नमस्कार|हाय|हैलो|धन्यवाद|शुक्रिया|कैसे)/i;
/** Questions ("how do I write a good caption?") get an answer, not a caption. */
const ASK_RE = /^(how|what|why|when|where|which|who|can|could|should|is|are|do|does|kya|kaise|kyu|kyon|kab|kaun|kahan)\b/i;
/** Changes to the last answer ("make it shorter", "isko hindi mein"): the chat keeps the conversation. */
const EDIT_RE = /^(make (it|this|that)|change|rewrite|translate|shorter|longer|more|less|add|remove|isko|ise|isse|ye|yeh|aur)\b/i;
/** The tool a prompt names ("poster banao" → poster), or null to keep the chosen tool. First match wins. */
const TOOL_WORDS: [string, RegExp][] = [
  ["video", /\b(videos?|clips?|animation|animate)\b|वीडियो/i],
  ["poster", /\b(posters?|banners?|flyers?|creatives?)\b|पोस्टर/i],
  ["image", /\b(images?|photos?|pictures?|pics?|picture|tasveer|photo ?shoot|logo|illustration)\b|तस्वीर|फोटो|इमेज/i],
  ["script", /\b(reel|reels|script|shorts)\b/i],
  ["hashtags", /\bhash ?tags?\b|#\s*tags?/i],
  ["blog", /\b(blog|article)\b/i],
  ["ideas", /\b(ideas?|campaign plan|content plan)\b/i],
  ["post", /\b(posts?)\b/i],
  ["caption", /\b(captions?)\b/i],
];
/** With a picture, "this photo" / "this image" means the picture itself, not "make an image". */
function toolFor(text: string, withPic = false): string | null {
  return TOOL_WORDS.find(([id, re]) => !(withPic && id === "image") && re.test(text))?.[0] ?? null;
}

/** Asking for advice in words, not naming a topic ("mujhe batao…", "tell me…"). */
const TALK_RE = /^(tell|explain|suggest|help|advise|i (want|need|have|am)|i'm|my |mujhe|mera|mere|meri|main|batao|bataiye|samjh\w*|मुझे|मेरा|मेरी|मैं|बताओ|बताइए)/i;
/** Just "hii" or "thanks", even though a tool is chosen. */
function isGreeting(text: string): boolean {
  const t = text.trim();
  return CHAT_RE.test(t) && t.split(/\s+/).length <= 3;
}
/** Small talk, a question or a change: never a topic for a tool. */
function isTalk(text: string): boolean {
  const t = text.trim();
  return CHAT_RE.test(t) || ASK_RE.test(t) || EDIT_RE.test(t) || (TALK_RE.test(t) && !MAKE_RE.test(t));
}

function isChatty(text: string): boolean {
  const t = text.trim();
  if (CHAT_RE.test(t) || ASK_RE.test(t) || EDIT_RE.test(t)) return true;
  return !MAKE_RE.test(t);
}

const answerText = (o?: Out) => (o?.variants?.length ? (o.variants.length > 1 ? o.variants.map((v, i) => `Option ${i + 1}\n${v}`).join("\n\n") : o.variants[0]) : "");
/** Markdown signs taken out, for copying. */
const plainText = (t: string) => t.replace(/^#{1,6}\s+/gm, "").replace(/\*\*(.+?)\*\*/g, "$1").trim();

const CARD_TITLE: Record<string, string> = { caption: "Caption", post: "Social post", script: "Reel script", blog: "Article", ideas: "Ideas", image: "Image", poster: "Poster", video: "Video", email: "Email" };
const WAIT_TITLE = { text: "Writing", image: "Making your picture", video: "Starting your video" } as const;

/** What people usually ask next. `how` reworks the answer, `tool` makes something new from it. */
type NextStep = { label: string; how?: AiRefineHow; tool?: string; prompt?: string; usePic?: boolean };
function nextSteps(toolId: string, kind: StudioTool["kind"], text: string, prompt: string): { main: NextStep[]; more: NextStep[] } {
  const base = text.slice(0, 1200);
  const hashtags: NextStep = { label: "Add hashtags", tool: "hashtags", prompt: `Hashtags for this post:\n${base}` };
  if (kind === "image") {
    const caption: NextStep = { label: "Write a caption for it", tool: "caption", prompt: `Caption for a post with this picture: ${prompt}` };
    const light: NextStep = { label: "Light background", tool: toolId, prompt: `${prompt}. Use a light background.` };
    const startFrom: NextStep = { label: "Use as a starting picture", usePic: true };
    return {
      main: toolId === "poster" ? [light, { label: "Bigger heading", tool: toolId, prompt: `${prompt}. Make the heading much bigger.` }, caption, startFrom] : [light, caption, startFrom],
      more: [],
    };
  }
  if (kind === "video") return { main: [{ label: "Write a caption for it", tool: "caption", prompt: `Caption for a reel: ${prompt}` }], more: [] };
  if (toolId === "hashtags") return { main: [{ label: "Write a caption", tool: "caption", prompt: `Caption for: ${prompt}` }], more: [] };
  const shorter: NextStep = { label: "Make it shorter", how: "shorter" };
  const hindi: NextStep = { label: "Write it in Hindi", how: "hindi" };
  const main: NextStep[] =
    toolId === "script"
      ? [shorter, { label: "Write the caption", tool: "caption", prompt: `Caption for this reel:\n${base}` }, hashtags]
      : toolId === "ideas"
        ? [{ label: "Write a reel script", tool: "script", prompt: `Reel script for the first idea here:\n${base}` }, { label: "Write the captions", tool: "caption", prompt: `Captions for the first idea here:\n${base}` }, hindi]
        : toolId === "blog"
          ? [shorter, { label: "Turn it into a post", tool: "post", prompt: `Social post based on this article:\n${base}` }, hindi]
          : [shorter, hindi, hashtags];
  const more: NextStep[] = [
    { label: "Longer", how: "longer" },
    { label: "More fun", how: "fun" },
    { label: "More professional", how: "professional" },
    { label: "Add emoji", how: "emoji" },
    { label: "Hinglish", how: "hinglish" },
    { label: "Arabic", how: "arabic" },
  ];
  return { main, more };
}

/** Copy that is posted as it is: shown exactly as written. */
const VERBATIM = new Set(["caption", "post", "ad_copy", "email"]);
type Block = { k: "h" | "p" | "li"; t: string } | { k: "row"; a: string; t: string } | { k: "tags"; a: string; tags: string[] };
const LABEL_RE = /^(?:[-*•]\s*)?([\p{L}][\p{L}\p{N}&/' -]{0,22}(?:\([^)]{1,16}\))?)\s*:\s+(.+)$/u; // Scene 1: text
const ROW_RES = [
  /^(?:[-*•]\s*)?\*\*([^*]{1,40}?):?\*\*\s*[:–-]?\s+(.+)$/, // **Hook:** text
  /^\[?(\d{1,2}(?::\d{2})?\s*[-–]\s*\d{1,2}(?::\d{2})?\s*(?:s|sec|secs|seconds)?)\]?\s*[:.)–-]?\s+(.+)$/i, // 0:00–0:03 text
  LABEL_RE,
  /^(\d{1,2})[.)]\s+(.+)$/, // 1. text
];
/** Splits an answer into headings, rows (label + text), lists and paragraphs, so it reads as one tidy page. */
function toBlocks(text: string): Block[] {
  const out: Block[] = [];
  let para: string[] = [];
  const flush = () => {
    if (para.length) out.push({ k: "p", t: para.join("\n") });
    para = [];
  };
  // The numbered point a plain line right under it belongs to.
  const open: { row: { a: string; t: string } | null } = { row: null };
  const add = (b: Block) => {
    flush();
    out.push(b);
    open.row = b.k === "row" && /^\d+$/.test(b.a) ? b : null;
  };
  // "Word: text" is a row only when the answer is built that way, not for one title with a colon.
  const labelled = text.split("\n").filter((l) => LABEL_RE.test(l.trim())).length > 1;
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (!line || /^[-*_]{3,}$/.test(line)) {
      flush();
      open.row = null;
      continue;
    }
    const head = line.match(/^#{1,6}\s+(.+)$/) ?? line.match(/^\*\*([^*]+)\*\*:?$/);
    if (head) {
      add({ k: "h", t: head[1].replace(/\*\*/g, "").replace(/:$/, "") });
      continue;
    }
    const tags = line.match(/#[\p{L}\p{N}_]+/gu) ?? [];
    const rest = line.replace(/#[\p{L}\p{N}_]+/gu, "").replace(/[*,:;•–-]/g, " ").replace(/\s+/g, " ").trim();
    if (tags.length && rest.length <= 28 && (tags.length > 1 || !rest)) {
      add({ k: "tags", a: rest, tags });
      continue;
    }
    const row = ROW_RES.map((re) => (re === LABEL_RE && !labelled ? null : line.match(re))).find(Boolean);
    if (row) {
      add({ k: "row", a: row[1].trim(), t: row[2] });
      continue;
    }
    const li = line.match(/^[-*•]\s+(.+)$/);
    if (li) {
      add({ k: "li", t: li[1] });
      continue;
    }
    if (open.row) {
      // First line of the point becomes its title.
      const t = open.row.t;
      open.row.t = t.includes("\n") || t.includes("**") ? `${t}\n${line}` : `**${t}**\n${line}`;
      continue;
    }
    para.push(line);
  }
  flush();
  return out;
}
/** **bold** shown as bold. */
function Inline({ text }: { text: string }) {
  return <>{text.split(/\*\*(.+?)\*\*/g).map((p, i) => (i % 2 ? <b key={i}>{p}</b> : p))}</>;
}
function Answer({ text }: { text: string }) {
  return (
    <>
      {toBlocks(text).map((b, i) =>
        b.k === "h" ? (
          <h3 key={i}>{b.t}</h3>
        ) : b.k === "row" ? (
          <div key={i} className={`aih-row${/^\d+$/.test(b.a) ? " num" : ""}`}>
            <b>{b.a}</b>
            <span>
              <Inline text={b.t} />
            </span>
          </div>
        ) : b.k === "tags" ? (
          <div key={i} className={b.a ? "aih-row" : "aih-tags only"}>
            {b.a && <b>{b.a}</b>}
            <span className="aih-tags">
              {b.tags.map((t, j) => (
                <span key={j}>{t} </span>
              ))}
            </span>
          </div>
        ) : b.k === "li" ? (
          <p key={i} className="aih-li">
            <Inline text={b.t} />
          </p>
        ) : (
          <p key={i}>
            <Inline text={b.t} />
          </p>
        ),
      )}
    </>
  );
}

function ChatThread({
  turns,
  toolById,
  walletHref,
  onRetry,
  onLibrary,
  onUsePic,
  onOpen,
  onAsk,
  onRefine,
  busy,
  say,
}: {
  turns: Turn[];
  toolById: (id: string) => StudioTool | undefined;
  walletHref: string;
  onRetry: (t: Turn) => void;
  onLibrary: () => void;
  /** Puts this turn's picture in the box as the starting picture. */
  onUsePic: (t: Turn) => void;
  onOpen: (t: Turn) => void;
  onAsk: (toolId: string, prompt: string, label: string) => void;
  onRefine: (t: Turn, how: AiRefineHow, label: string) => void;
  busy: boolean;
  say: (t: string) => void;
}) {
  const [more, setMore] = useState<number | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const lastTurn = turns[turns.length - 1];
  const opened = useRef(false);
  // Keep the last question at the top, so an answer is read from its first line.
  useEffect(() => {
    const el = box.current;
    const q = el?.querySelector<HTMLElement>(".aih-turn:last-child");
    if (!el || !q) return;
    const top = el.scrollTop + (q.getBoundingClientRect().top - el.getBoundingClientRect().top) / uiZoom() - 12;
    // A saved chat opens right at its last message; new messages scroll there.
    el.scrollTo({ top, behavior: opened.current ? "smooth" : "auto" });
    opened.current = true;
  }, [lastTurn?.key, lastTurn?.done]);

  const copy = async (text: string, what = "Copied") => say((await copyText(text)) ? what : "Couldn't copy. Select the text instead.");

  return (
    <div className="aih-thread" ref={box}>
      <div className="aih-col" aria-live="polite">
        {turns.map((t, ti) => {
          const tool = toolById(t.toolId);
          const kind = tool?.kind ?? "text";
          const variants = t.out?.variants ?? [];
          const many = variants.length > 1;
          const image = t.out?.image;
          const last = ti === turns.length - 1;
          const text = variants.join("\n\n");
          const steps = t.done && !t.err && !t.chat && last ? nextSteps(t.toolId, kind, text, t.source ?? t.prompt) : null;
          const can = (s: NextStep) => (s.usePic ? !!t.out?.logId && !!image : !s.tool || !!toolById(s.tool)?.available);
          const run = (s: NextStep) => {
            setMore(null);
            if (s.usePic) return onUsePic(t);
            if (s.how) onRefine(t, s.how, s.label);
            else onAsk(s.tool!, s.prompt!, s.label);
          };
          const chip = (s: NextStep) => (
            <button
              key={s.label}
              type="button"
              disabled={busy}
              title={s.usePic ? "Make something new from this picture" : tool ? `Uses ${costText(toolById(s.tool ?? t.toolId) ?? tool).toLowerCase()}, or your monthly free limit` : undefined}
              onClick={() => run(s)}
            >
              {s.label}
            </button>
          );
          return (
            <div key={t.key} className="aih-turn">
              <div className="aih-me">
                {t.pic && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img className="aih-me-pic" src={t.pic} alt="Your picture" />
                )}
                {t.prompt}
              </div>
              {t.chat && !t.err ? (
                t.done ? (
                  <div className="aih-say">
                    <Answer text={t.reply ?? ""} />
                    <button type="button" className="aih-ic" aria-label="Copy" title="Copy" onClick={() => void copy(plainText(t.reply ?? ""))}>
                      <Icon name="copy" size={16} />
                    </button>
                  </div>
                ) : (
                  <div className="aih-dots" aria-label="Writing">
                    <i />
                    <i />
                    <i />
                  </div>
                )
              ) : !t.done ? (
                <article className="aih-card wait" aria-label={WAIT_TITLE[kind]}>
                  <header>
                    <span className="aih-mark" aria-hidden />
                    <div>
                      <h2>{WAIT_TITLE[kind]}</h2>
                      <small>{kind === "image" ? "This can take up to a minute" : "This takes a few seconds"}</small>
                    </div>
                  </header>
                  <div className="aih-body">
                    <i />
                    <i />
                    <i />
                  </div>
                </article>
              ) : t.err ? (
                <article className="aih-card err" role="alert">
                  <header>
                    <span className="aih-mark" aria-hidden />
                    <div>
                      <h2>That didn&apos;t work</h2>
                      <small>No credits were used</small>
                    </div>
                    {/top up|credits? for this/i.test(t.err) ? (
                      <Link href={walletHref} className="aih-main">
                        <Icon name="wallet" size={15} />
                        <span>Buy credits</span>
                      </Link>
                    ) : (
                      <button type="button" className="aih-main" disabled={busy} onClick={() => onRetry(t)}>
                        <Icon name="refresh" size={15} />
                        <span>Try again</span>
                      </button>
                    )}
                  </header>
                  <div className="aih-body">
                    <p>{t.err}</p>
                  </div>
                </article>
              ) : (
                <article className="aih-card">
                  <header>
                    <span className="aih-mark" aria-hidden />
                    <div>
                      <h2>{many ? (tool?.title ?? "Options") : (CARD_TITLE[t.toolId] ?? tool?.title ?? "Result")}</h2>
                      <small>
                        {many ? `${variants.length} options · ` : ""}
                        {t.out?.charged ? `${t.out.charged} credit${t.out.charged === 1 ? "" : "s"} used` : "No credits used"}
                      </small>
                    </div>
                    {last && (
                      <button type="button" className="aih-ic" aria-label="Try again" title="Try again" disabled={busy} onClick={() => onRetry(t)}>
                        <Icon name="refresh" size={17} />
                      </button>
                    )}
                    {image ? (
                      <button type="button" className="aih-main" onClick={async () => say((await saveMedia(image, t.prompt)) ? "Downloaded" : "Opened in a new tab. Save it from there.")}>
                        <Icon name="download" size={15} />
                        <span>Download</span>
                      </button>
                    ) : (
                      text && (
                        <button type="button" className="aih-main" onClick={() => void copy(variants.map(plainText).join("\n\n"))}>
                          <Icon name="copy" size={15} />
                          <span>{many ? "Copy all" : "Copy"}</span>
                        </button>
                      )
                    )}
                  </header>
                  <div className="aih-body">
                    {many
                      ? variants.map((v, i) => (
                          <div key={i} className="aih-row opt">
                            <b>Option {i + 1}</b>
                            <span>
                              <Inline text={v} />
                            </span>
                            <button type="button" className="aih-ic" aria-label={`Copy option ${i + 1}`} title={`Copy option ${i + 1}`} onClick={() => void copy(plainText(v), `Option ${i + 1} copied`)}>
                              <Icon name="copy" size={15} />
                            </button>
                          </div>
                        ))
                      : text && (VERBATIM.has(t.toolId) ? <p>{<Inline text={text} />}</p> : <Answer text={text} />)}
                    {image && (
                      <div className="aih-art">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={image} alt={t.prompt} />
                      </div>
                    )}
                    {t.out?.videoJob && <VideoJob jobId={t.out.videoJob} saved={<SavedNote onLibrary={onLibrary} />} />}
                    {image && <SavedNote onLibrary={onLibrary} />}
                    {!text && !image && !t.out?.videoJob && <p>This result is saved in your Library.</p>}
                  </div>
                  {steps && (
                    <footer>
                      {steps.main.filter(can).map(chip)}
                      {more === t.key && steps.more.map(chip)}
                      {steps.more.length === 0 || more === t.key ? (
                        <button type="button" disabled={busy} onClick={() => onOpen(t)}>
                          Open in editor
                        </button>
                      ) : (
                        <button type="button" aria-expanded={false} onClick={() => setMore(t.key)}>
                          More <Icon name="chevronDown" size={13} />
                        </button>
                      )}
                    </footer>
                  )}
                </article>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ======================= CREATE: output =======================
function OutLoading({ tool }: { tool: StudioTool }) {
  return (
    <>
      <div className="ah-out-h">
        <span className="ah-tile">
          <Icon name={TOOL_ICON[tool.id] ?? "ai"} size={16} />
        </span>
        <div>
          <h2>{tool.kind === "video" ? "Starting your video…" : tool.kind === "image" ? "Painting your image…" : `Writing ${tool.title.toLowerCase()}…`}</h2>
          <p>Using your settings and brand voice</p>
        </div>
      </div>
      <div className="ah-variants">
        {(tool.kind === "text" ? [1, 2, 3] : [1]).map((i) => (
          <div key={i} className="ah-shimmer" style={{ height: tool.kind === "text" ? 92 : 280 }} />
        ))}
      </div>
    </>
  );
}

function OutEmpty({ tool, onTemplate }: { tool: StudioTool; onTemplate: (t: (typeof TEMPLATES)[number]) => void }) {
  const tpls = TEMPLATES.filter((t) => t.tool === tool.id).slice(0, 3);
  return (
    <div className="ah-empty">
      <span className="ah-empty-ic">
        <Icon name={TOOL_ICON[tool.id] ?? "ai"} size={26} />
      </span>
      <h3>{tool.title}</h3>
      <p>{tool.available ? `${tool.description} Describe what you need on the left and press Generate.` : tool.unavailableReason}</p>
      {tpls.length > 0 && (
        <div className="ah-chips center">
          {tpls.map((t) => (
            <button key={t.id} type="button" onClick={() => onTemplate(t)}>
              <Icon name="star" size={12} /> {t.title}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function Output({
  out,
  tool,
  platform,
  pick,
  setPick,
  editing,
  setEditing,
  refining,
  onRefine,
  onEdit,
  picked,
  setPicked,
  brandName,
  logoUrl,
  onRegenerate,
  onToVideo,
  say,
}: {
  out: Out;
  tool: StudioTool;
  platform: string;
  pick: number;
  setPick: (i: number) => void;
  editing: number | null;
  setEditing: (i: number | null) => void;
  refining: number | null;
  onRefine: (i: number, how: AiRefineHow) => void;
  onEdit: (i: number, text: string) => void;
  picked: Set<string>;
  setPicked: (s: Set<string>) => void;
  brandName: string;
  logoUrl: string | null;
  onRegenerate: () => void;
  onToVideo: (text: string) => void;
  say: (t: string) => void;
}) {
  const head = (
    <>
      <div className="ah-out-h">
        <span className="ah-tile">
          <Icon name={TOOL_ICON[tool.id] ?? "ai"} size={16} />
        </span>
        <div>
          <h2>{tool.title}</h2>
          <p>
            {out.prompt}
            {out.charged ? ` · ${out.charged} credit${out.charged === 1 ? "" : "s"} used` : " · no credits used"}
          </p>
        </div>
        <button type="button" className="btn btn-secondary btn-sm" onClick={onRegenerate}>
          <Icon name="refresh" size={13} /> Regenerate
        </button>
      </div>
      <div className="ah-disc">
        <Icon name="shield" size={14} /> AI suggestions. Please check facts, prices and wording before you publish. Saved to your Library.
      </div>
    </>
  );

  if (out.image)
    return (
      <>
        {head}
        <div className="ah-media">
          <img src={out.image} alt={`AI ${tool.title.toLowerCase()}: ${out.prompt}`} />
          <div className="ah-actions">
            <a className="btn btn-secondary btn-sm" href={out.image} download target="_blank" rel="noreferrer">
              <Icon name="download" size={13} /> Download
            </a>
            <button type="button" className="btn btn-primary btn-sm" onClick={onRegenerate}>
              <Icon name="refresh" size={13} /> Make another
            </button>
          </div>
        </div>
      </>
    );
  if (out.video || out.videoJob)
    return (
      <>
        {head}
        <div className="ah-media">{out.video ? <VideoPlayer src={out.video} /> : <VideoJob jobId={out.videoJob!} />}</div>
      </>
    );

  const variants = out.variants ?? [];
  if (tool.id === "hashtags") {
    const groups = hashtagGroups(variants[0] ?? "");
    const all = groups.flatMap((g) => g.tags);
    return (
      <>
        {head}
        <div className="ah-hgrp">
          {groups.length === 0 ? (
            <pre className="ah-text">{variants[0]}</pre>
          ) : (
            groups.map((g) => (
              <div key={g.label}>
                <h4>{g.label}</h4>
                <div className="ah-chips">
                  {g.tags.map((h) => (
                    <button
                      key={h}
                      type="button"
                      className={picked.has(h) ? "on" : ""}
                      aria-pressed={picked.has(h)}
                      onClick={() => {
                        const n = new Set(picked);
                        if (n.has(h)) n.delete(h);
                        else n.add(h);
                        setPicked(n);
                      }}
                    >
                      {h}
                    </button>
                  ))}
                </div>
              </div>
            ))
          )}
          {all.length > 0 && (
            <div className="ah-actions">
              <span className="ah-muted">{picked.size} picked · Instagram allows up to 30</span>
              <span className="ah-sp" />
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setPicked(new Set(all))}>
                Pick all
              </button>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={async () => say((await copyText([...picked].join(" "))) ? "Copied" : "Select and copy the tags")}
                disabled={!picked.size}
              >
                <Icon name="copy" size={13} /> Copy picked
              </button>
            </div>
          )}
        </div>
      </>
    );
  }

  const single = variants.length === 1;
  const showPrev = ["caption", "post"].includes(tool.id) && ["Instagram", "Facebook", "TikTok"].includes(platform);
  const list = (
    <div className="ah-variants">
      {variants.map((v, i) => (
        <div key={i} className={`ah-var${!single && pick === i ? " pick" : ""}`}>
          <div className="ah-var-h">
            {single ? "Result" : `Option ${i + 1}`}
            <span className="ah-sp" />
            {!single && (
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setPick(i)} aria-pressed={pick === i}>
                {pick === i ? (
                  <>
                    <Icon name="check" size={12} /> Picked
                  </>
                ) : (
                  "Use this"
                )}
              </button>
            )}
          </div>
          {editing === i ? (
            <textarea className="input ah-var-edit" defaultValue={v} rows={Math.min(14, v.split("\n").length + 2)} onBlur={(e) => onEdit(i, e.target.value)} autoFocus aria-label={`Edit option ${i + 1}`} />
          ) : (
            <div className={`ah-var-b${refining === i ? " busy" : ""}`}>
              <Typed key={v} text={v} fresh={!!out.fresh} delay={i * 450} />
            </div>
          )}
          <div className="ah-var-f">
            {REFINES.map((r) => (
              <button key={r.k} type="button" onClick={() => onRefine(i, r.k)} disabled={refining !== null}>

                {r.l}
              </button>
            ))}
            <span className="ah-sp" />
            <button type="button" onClick={() => setEditing(editing === i ? null : i)}>
              <Icon name={editing === i ? "check" : "edit"} size={12} /> {editing === i ? "Done" : "Edit"}
            </button>
            <button type="button" onClick={async () => say((await copyText(v)) ? "Copied" : "Select the text to copy it")}>
              <Icon name="copy" size={12} /> Copy
            </button>
          </div>
        </div>
      ))}
      {tool.id === "script" && variants[0] && (
        <div className="ah-actions">
          <button type="button" className="btn btn-primary btn-sm" onClick={() => onToVideo(variants[0])}>
            <Icon name="play" size={13} /> Turn this script into an AI video
          </button>
        </div>
      )}
    </div>
  );
  if (!showPrev) return (
    <>
      {head}
      {list}
    </>
  );
  const caption = variants[Math.min(pick, variants.length - 1)] ?? "";
  return (
    <>
      {head}
      <div className="ah-prev">
        {list}
        <div className="ah-ig" aria-label={`${platform} preview`}>
          <div className="ah-ig-h">
            <span className="ah-ig-av">{logoUrl ? <img src={logoUrl} alt="" /> : initials(brandName)}</span>
            <span>
              <b>{brandName}</b>
              <small>Preview · {platform}</small>
            </span>
          </div>
          <div className="ah-ig-img">
            <span>{initials(brandName)}</span>
          </div>
          <div className="ah-ig-a">
            <Icon name="heart" size={18} />
            <Icon name="chat" size={18} />
            <Icon name="send" size={18} />
          </div>
          <div className="ah-ig-cap">
            <b>{brandName}</b> {caption}
          </div>
        </div>
      </div>
    </>
  );
}

function VideoPlayer({ src }: { src: string }) {
  return (
    <>
      <video className="ah-video" src={src} controls playsInline />
      <div className="ah-actions">
        <a className="btn btn-secondary btn-sm" href={src} download target="_blank" rel="noreferrer">
          <Icon name="download" size={13} /> Download MP4
        </a>
      </div>
    </>
  );
}

/** "Saved to your Library" under a picture or video that was made. */
function SavedNote({ onLibrary }: { onLibrary: () => void }) {
  return (
    <p className="alib-saved">
      <Icon name="check" size={14} /> Saved to your Library.{" "}
      <button type="button" onClick={onLibrary}>
        Open Library
      </button>
    </p>
  );
}

/** `saved`: shown while the video renders and once it's ready, not when it failed. */
function VideoJob({ jobId, saved }: { jobId: string; saved?: ReactNode }) {
  const router = useRouter();
  const status = useVideoJob(jobId);
  useEffect(() => {
    if (status.state !== "running") router.refresh();
  }, [status.state, router]);
  if (status.state === "running")
    return (
      <>
      <div className="ah-render">
        <span className="spinner" />
        <div>
          <b>Rendering your video…</b>
          <span>Usually 1–3 minutes. You can leave this page; it will be in your Library when it&apos;s ready.</span>
        </div>
      </div>
      {saved}
      </>
    );
  if (status.state === "failed")
    return (
      <div className="ah-err">
        <Icon name="warning" size={14} /> {status.error}
      </div>
    );
  return (
    <>
      <VideoPlayer src={status.video} />
      {saved}
    </>
  );
}

// ======================= CAMPAIGN ASSISTANT =======================
function PlanTab({
  form,
  setForm,
  plan,
  busy,
  err,
  onMake,
  ideasTool,
  isFree,
  picks,
  onCreatePosts,
  say,
}: {
  form: { goal: string; product: string; audience: string; days: number };
  setForm: (f: { goal: string; product: string; audience: string; days: number }) => void;
  plan: AiCampaignPlan | null;
  busy: boolean;
  err: string | null;
  onMake: () => void;
  ideasTool?: StudioTool;
  isFree: boolean;
  picks: AiPick[];
  onCreatePosts: (idea: { title: string; detail: string }) => void;
  say: (t: string) => void;
}) {
  const start = new Date(nowMs() + 86_400_000);
  start.setHours(0, 0, 0, 0);
  const days = Math.min(form.days, 14);
  const lead = (start.getDay() + 6) % 7;
  const planText = plan
    ? [
        "Campaign ideas",
        ...plan.ideas.map((i, n) => `${n + 1}. ${i.title}: ${i.detail}`),
        "",
        `Audience: ${plan.persona.name} (${plan.persona.age}). ${plan.persona.summary}`,
        "",
        "Posting plan",
        ...plan.schedule.map((s) => `Day ${s.day} · ${s.platform} ${s.format} · ${s.time} · ${s.topic}`),
        "",
        "Tips",
        ...plan.tips.map((t) => `- ${t}`),
      ].join("\n")
    : "";
  return (
    <div className="ah-plan">
      <div className="card ah-panel">
        <div className="ah-ch">
          <span className="ah-tile">
            <Icon name="target" size={16} />
          </span>
          <div>
            <h2>Plan a campaign with AI</h2>
            <p>Tell it the goal. It suggests ideas, the audience, a posting plan and tips.</p>
          </div>
        </div>
        <div className="ah-psec ah-fields">
          <div className="ah-f">
            <label htmlFor="ah-goal">Goal</label>
            <input type="text" id="ah-goal" className="input" maxLength={160} value={form.goal} placeholder="e.g. More customers on weekday mornings" onChange={(e) => setForm({ ...form, goal: e.target.value })} />
          </div>
          <div className="ah-f">
            <label htmlFor="ah-prod">What you sell</label>
            <input type="text" id="ah-prod" className="input" maxLength={160} value={form.product} placeholder="e.g. Coffee, breakfast and brunch" onChange={(e) => setForm({ ...form, product: e.target.value })} />
          </div>
          <div className="ah-f">
            <label htmlFor="ah-aud">Who it&apos;s for</label>
            <input type="text" id="ah-aud" className="input" maxLength={200} value={form.audience} placeholder="e.g. Remote workers and office staff nearby" onChange={(e) => setForm({ ...form, audience: e.target.value })} />
          </div>
          <div className="ah-f">
            <span className="ah-lbl">How long</span>
            <div className="ah-seg" role="group" aria-label="How long">
              {[
                [7, "1 week"],
                [14, "2 weeks"],
                [30, "1 month"],
              ].map(([v, l]) => (
                <button key={v} type="button" className={form.days === v ? "on" : ""} aria-pressed={form.days === v} onClick={() => setForm({ ...form, days: Number(v) })}>
                  {l}
                </button>
              ))}
            </div>
          </div>
          {err && (
            <div className="ah-err" role="alert">
              <Icon name="warning" size={14} /> {err}
            </div>
          )}
        </div>
        <div className="ah-gen">
          <span className="ah-cost">{ideasTool ? (isFree ? <b>Included in your plan</b> : <>Costs <b>{ideasTool.credits} credits</b></>) : "Not available"}</span>
          <button type="button" className="btn btn-primary" onClick={onMake} disabled={busy || !ideasTool?.available}>
            {busy ? <span className="spinner" /> : <Icon name="ai" size={15} />} {busy ? "Planning…" : plan ? "Plan again" : "Make the plan"}
          </button>
        </div>
      </div>

      <div className="ah-stack">
        {busy ? (
          <div className="card ah-variants">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="ah-shimmer" style={{ height: 110 }} />
            ))}
          </div>
        ) : !plan ? (
          <div className="card">
            <div className="ah-empty">
              <span className="ah-empty-ic">
                <Icon name="target" size={26} />
              </span>
              <h3>Your campaign plan appears here</h3>
              <p>Ideas, a target audience, content pillars, a posting calendar, engagement tips and the creators who fit.</p>
            </div>
          </div>
        ) : (
          <>
            <div className="card">
              <div className="ah-ch">
                <span className="ah-tile">
                  <Icon name="ai" size={16} />
                </span>
                <div>
                  <h2>Campaign ideas</h2>
                  <p>{form.goal || "Your plan"}</p>
                </div>
                <button type="button" className="btn btn-secondary btn-sm" onClick={async () => say((await copyText(planText)) ? "Plan copied" : "Couldn't copy")}>
                  <Icon name="copy" size={13} /> Copy plan
                </button>
              </div>
              <div className="ah-ideas">
                {plan.ideas.map((i, n) => (
                  <div key={n} className="ah-idea">
                    <span className="ah-no">{n + 1}</span>
                    <b>{i.title}</b>
                    <p>{i.detail}</p>
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => onCreatePosts(i)}>
                      <Icon name="pen" size={13} /> Create posts
                    </button>
                  </div>
                ))}
              </div>
            </div>
            <div className="card">
              <div className="ah-ch">
                <span className="ah-tile">
                  <Icon name="users" size={16} />
                </span>
                <div>
                  <h2>Target audience</h2>
                  <p>Who to talk to and what they care about</p>
                </div>
              </div>
              <div className="ah-persona">
                <span className="ah-persona-av">{initials(plan.persona.name || "Audience")}</span>
                <div>
                  <b>
                    {plan.persona.name || "Your audience"}
                    {plan.persona.age ? `, ${plan.persona.age}` : ""}
                  </b>
                  <p>{plan.persona.summary}</p>
                  {plan.persona.activeTimes && <small>Most active: {plan.persona.activeTimes}</small>}
                </div>
              </div>
              {plan.pillars.length > 0 && (
                <div className="ah-pillars">
                  {plan.pillars.map((p) => (
                    <div key={p.name} className="ah-pillar">
                      <b>{p.name}</b>
                      <small>{p.share}% of posts</small>
                      <span className="ah-bar">
                        <i style={{ width: `${p.share}%` }} />
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div className="card">
              <div className="ah-ch">
                <span className="ah-tile">
                  <Icon name="calendar" size={16} />
                </span>
                <div>
                  <h2>Posting plan · {form.days > 14 ? "first 2 weeks" : form.days === 7 ? "1 week" : "2 weeks"}</h2>
                  <p>Starting tomorrow, with the best times for your audience</p>
                </div>
              </div>
              <div className="ah-cal">
                {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
                  <span key={d} className="ah-dh">
                    {d}
                  </span>
                ))}
                {Array.from({ length: lead }, (_, i) => (
                  <span key={`l${i}`} />
                ))}
                {Array.from({ length: days }, (_, i) => {
                  const d = new Date(start.getTime() + i * 86_400_000);
                  const evs = plan.schedule.filter((s) => s.day === i + 1);
                  return (
                    <div key={i} className="ah-dc">
                      <span className="ah-dn">{d.toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</span>
                      {evs.map((s, k) => (
                        <span key={k} className={`ah-ev p-${s.platform.toLowerCase().replace(/[^a-z]/g, "")}`} title={s.topic}>
                          {s.platform === "Instagram" ? "IG" : s.platform === "YouTube" ? "YT" : s.platform} {s.format} · {s.time}
                        </span>
                      ))}
                    </div>
                  );
                })}
              </div>
            </div>
            {plan.tips.length > 0 && (
              <div className="card">
                <div className="ah-ch">
                  <span className="ah-tile">
                    <Icon name="chat" size={16} />
                  </span>
                  <div>
                    <h2>Engagement tips</h2>
                  </div>
                </div>
                <div className="ah-tips">
                  {plan.tips.map((t) => (
                    <div key={t}>
                      <Icon name="check" size={14} /> <span>{t}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
        {picks.length > 0 && (
          <div className="card">
            <div className="ah-ch">
              <span className="ah-tile">
                <Icon name="star" size={16} />
              </span>
              <div>
                <h2>Creators AI recommends</h2>
                <p>Ranked on audience match, engagement, profile quality, ratings and past campaigns</p>
              </div>
            </div>
            <div className="ah-crs">
              {picks.map((p) => (
                <div key={p.id} className="ah-cr">
                  <div className="ah-cr-h">
                    <span className="ah-cr-av">{p.avatar ? <img src={p.avatar} alt="" /> : initials(p.name)}</span>
                    <span className="ah-row-tx">
                      <b>{p.name}</b>
                      <small>
                        {[p.platform, `${compact(p.followers)} followers`, `${p.engagement.toFixed(1)}%`].filter(Boolean).join(" · ")}
                      </small>
                    </span>
                    <ScoreRing score={p.score} />
                  </div>
                  <div className="ah-why">
                    {pickWhy(p).map((w) => (
                      <div key={w.label}>
                        <span>{w.label}</span>
                        <span className="ah-bar">
                          <i style={{ width: `${w.v}%` }} />
                        </span>
                        <b>{w.v}</b>
                      </div>
                    ))}
                  </div>
                  <Link href={`/brand/discovery/${p.id}`} className="btn btn-secondary btn-sm">
                    View profile
                  </Link>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// ======================= USAGE =======================
function UsageTab({
  usage,
  allowance,
  freeLeft,
  credits,
  planName,
  history,
  toolById,
  walletHref,
}: {
  usage: AiUsageRow[];
  allowance: AiAllowance;
  freeLeft: number | null;
  credits: number;
  planName: string | null;
  history: AiHistoryItem[];
  toolById: (id: string) => StudioTool | undefined;
  walletHref: string;
}) {
  const days = 14;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const series = Array.from({ length: days }, (_, i) => {
    const d0 = today.getTime() - (days - 1 - i) * 86_400_000;
    const rows = usage.filter((u) => {
      const t = new Date(u.created_at).getTime();
      return t >= d0 && t < d0 + 86_400_000;
    });
    return { d: new Date(d0), uses: rows.length, credits: rows.reduce((a, r) => a + r.credits_used, 0) };
  });
  const max = Math.max(1, ...series.map((s) => s.uses));
  const credits14 = series.reduce((a, s) => a + s.credits, 0);
  const uses14 = series.reduce((a, s) => a + s.uses, 0);
  const byTool = Object.entries(
    usage.reduce<Record<string, number>>((acc, u) => {
      const id = u.tool.split(".").pop() ?? u.tool;
      acc[id] = (acc[id] ?? 0) + 1;
      return acc;
    }, {}),
  ).sort((a, b) => b[1] - a[1]);
  const topCount = byTool[0]?.[1] ?? 1;
  const kpis: [string, string, IconName, string][] = [
    ["Credits left", credits.toLocaleString("en-IN"), "coin", "in your wallet"],
    ["AI uses this month", allowance.limit === null ? `${allowance.used}` : `${allowance.used} / ${allowance.limit}`, "ai", allowance.limit === null ? "unlimited in your plan" : `${freeLeft} included uses left`],
    ["Uses (14 days)", String(uses14), "trendUp", "across all tools"],
    ["Credits spent (14 days)", String(credits14), "wallet", "after included uses"],
  ];
  return (
    <>
      <div className="ah-kpis">
        {kpis.map(([l, v, ic, s]) => (
          <div key={l} className="card ah-kpi">
            <span className="ah-kpi-l">
              <Icon name={ic} size={14} /> {l}
            </span>
            <b>{v}</b>
            <small>{s}</small>
          </div>
        ))}
      </div>
      <div className="ah-two">
        <div className="card">
          <div className="ah-ch">
            <span className="ah-tile">
              <Icon name="reports" size={16} />
            </span>
            <div>
              <h2>AI uses per day</h2>
              <p>Last 14 days{allowance.source === "membership" && planName ? ` · ${planName} plan` : ""}</p>
            </div>
            <Link href={walletHref} className="btn btn-primary btn-sm">
              <Icon name="plus" size={13} /> Buy credits
            </Link>
          </div>
          <div className="ah-cols" role="img" aria-label={`AI uses per day for the last 14 days, ${uses14} in total`}>
            {series.map((s) => (
              <i
                key={s.d.toISOString()}
                style={{ height: `${(s.uses / max) * 100}%` }}
                data-t={`${s.d.toLocaleDateString("en-GB", { day: "numeric", month: "short" })}: ${s.uses} use${s.uses === 1 ? "" : "s"}${s.credits ? `, ${s.credits} credits` : ""}`}
              />
            ))}
          </div>
          <div className="ah-cols-l">
            <span>{series[0].d.toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</span>
            <span>Today</span>
          </div>
        </div>
        <div className="card">
          <div className="ah-ch">
            <span className="ah-tile">
              <Icon name="grid" size={16} />
            </span>
            <div>
              <h2>By tool</h2>
              <p>Last 30 days</p>
            </div>
          </div>
          {byTool.length === 0 ? (
            <p className="ah-muted ah-pad">No AI uses yet.</p>
          ) : (
            <div className="ah-hbars">
              {byTool.slice(0, 7).map(([id, n]) => (
                <div key={id} className="ah-hbar">
                  <span>{toolById(id)?.title ?? id}</span>
                  <span className="ah-bar">
                    <i style={{ width: `${(n / topCount) * 100}%` }} />
                  </span>
                  <b>{n}</b>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
      <div className="card ah-mt">
        <div className="ah-ch">
          <span className="ah-tile">
            <Icon name="list" size={16} />
          </span>
          <div>
            <h2>History</h2>
            <p>Your latest AI uses and the credits each took</p>
          </div>
        </div>
        <div className="ah-tblw">
          <table className="ah-tbl">
            <thead>
              <tr>
                <th>When</th>
                <th>Tool</th>
                <th>What</th>
                <th>Credits</th>
              </tr>
            </thead>
            <tbody>
              {history.slice(0, 12).map((h) => (
                <tr key={h.id}>
                  <td>{ago(h.created_at)}</td>
                  <td>{toolById(toolIdOf(h))?.title ?? toolIdOf(h)}</td>
                  <td className="ah-tbl-what">{h.prompt ?? "—"}</td>
                  <td>{h.credits_used || "Included"}</td>
                </tr>
              ))}
              {history.length === 0 && (
                <tr>
                  <td colSpan={4} className="ah-muted">
                    No AI uses yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}

// ======================= BRAND VOICE =======================
function VoiceModal({ voice, brandName, onClose, onSaved }: { voice: BrandVoice; brandName: string; onClose: () => void; onSaved: (v: BrandVoice) => void }) {
  const [v, setV] = useState<BrandVoice>(voice);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  async function save() {
    if (!v.voice.trim()) return setErr("Describe how your brand sounds.");
    setBusy(true);
    setErr(null);
    const res = await saveBrandVoice(v).catch(() => ({ error: "Couldn't reach BrandGills — try again." }));
    setBusy(false);
    if ("error" in res) return setErr(res.error);
    onSaved(res.voice);
  }
  return (
    <>
      <button type="button" className="ah-scrim" aria-label="Close" onClick={onClose} />
      <div className="ah-modal card" role="dialog" aria-modal="true" aria-labelledby="ah-voice-t">
        <div className="ah-modal-h">
          <span className="ah-tile">
            <Icon name="smile" size={16} />
          </span>
          <h3 id="ah-voice-t">Brand voice</h3>
          <button type="button" className="ah-ib" onClick={onClose} aria-label="Close">
            <Icon name="close" size={16} />
          </button>
        </div>
        <div className="ah-modal-b ah-fields">
          <p className="ah-muted">The AI uses this in every caption, post, ad and email it writes for {brandName}, so everything sounds like you.</p>
          <div className="ah-f">
            <label htmlFor="ah-v1">How you sound</label>
            <input type="text" id="ah-v1" className="input" maxLength={120} value={v.voice} placeholder="e.g. Warm, friendly and a little witty" onChange={(e) => setV({ ...v, voice: e.target.value })} />
          </div>
          <div className="ah-f">
            <label htmlFor="ah-v2">Who you talk to</label>
            <input type="text" id="ah-v2" className="input" maxLength={160} value={v.audience} placeholder="e.g. Young professionals in Dubai" onChange={(e) => setV({ ...v, audience: e.target.value })} />
          </div>
          <div className="ah-f">
            <label htmlFor="ah-v3">Words to avoid</label>
            <input type="text" id="ah-v3" className="input" maxLength={160} value={v.avoid} placeholder="e.g. cheap, bargain" onChange={(e) => setV({ ...v, avoid: e.target.value })} />
          </div>
          {err && (
            <div className="ah-err" role="alert">
              <Icon name="warning" size={14} /> {err}
            </div>
          )}
        </div>
        <div className="ah-modal-f">
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn btn-primary" onClick={save} disabled={busy}>
            {busy ? <span className="spinner" /> : <Icon name="check" size={14} />} Save
          </button>
        </div>
      </div>
    </>
  );
}
