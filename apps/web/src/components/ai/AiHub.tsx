"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { nowMs } from "@/lib/format";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Icon, type IconName } from "@/components/icons/Icon";
import { chatAi } from "@/lib/actions/ai-chat";
import { checkAiVideo, generateAi, hideAiHistory, planCampaign, refineAiText, saveBrandVoice, type AiRefineHow, type AiVideoStatus } from "@/lib/actions/ai";
import { aiAssist } from "@/lib/actions/ai-assist";
import { parseCampaignPlan, type AiCampaignPlan } from "@/lib/ai-plan";
import { AI_LENGTHS, AI_TONES } from "@brandgills/shared";
import type { AiAllowance, AiHistoryItem, AiUsageRow, BrandVoice, StudioTool } from "@/lib/ai-studio";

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
const DURATIONS = ["8s", "15s", "30s"];
const REFINES: { k: AiRefineHow; l: string }[] = [
  { k: "shorter", l: "Shorter" },
  { k: "longer", l: "Longer" },
  { k: "fun", l: "More fun" },
  { k: "professional", l: "More professional" },
  { k: "emoji", l: "Add emoji" },
  { k: "arabic", l: "Arabic" },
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
  /** Fresh from the AI: type the text out. */
  fresh?: boolean;
}

// A saved link, or (when saving to storage failed) the image itself kept in the log.
const isMediaUrl = (v: string | null | undefined) => !!v && /^(https?:\/\/|data:image\/)/.test(v);
const isVideoUrl = (v: string | null | undefined) => isMediaUrl(v) && /\.mp4(\?|$)/i.test(v!);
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
const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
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

export function AiHub({
  tools,
  allowance,
  credits,
  history,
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
  const [duration, setDuration] = useState("15s");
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
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const toastTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const tool = toolById(toolId);
  const freeLeft = allowance.limit === null ? null : Math.max(0, allowance.limit - allowance.used);
  const isFreeFor = (t?: StudioTool) => !!t && (freeLeft === null || freeLeft > 0 || t.credits === 0);
  const shortFor = (t?: StudioTool) => !!t && !isFreeFor(t) && credits < t.credits;
  const library = history.filter((h) => !hidden.has(h.id));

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

  async function generate(override?: { toolId: string; prompt: string }): Promise<{ out?: Out; err?: string }> {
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
        : t.kind === "video"
          ? `\nLength: about ${duration}. Format: ${ratio}.`
          : "";
    const fd = new FormData();
    fd.set("prompt", (text + extras).slice(0, 2000));
    if (t.options.includes("platform")) fd.set("platform", platform);
    if (t.options.includes("tone")) fd.set("tone", tone);
    if (t.options.includes("length")) fd.set("length", length);
    setBusy(true);
    setErr(null);
    setOut(null);
    setPick(0);
    setEditing(null);
    try {
      const res = await generateAi(t.id, undefined, fd);
      if (!res || res.error) return fail(res?.error ?? "Couldn't generate this time. Please try again.");
      const variants = res.text ? (t.id === "caption" ? splitVariants(res.text) : [res.text.trim()]) : undefined;
      const o: Out = { toolId: t.id, prompt: text, variants, image: res.image, videoJob: res.videoJob, charged: res.charged, fresh: true };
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

  async function improvePrompt() {
    if (!tool || improving) return;
    if (prompt.trim().length < 3) return say("Write a few words first, then improve them.");
    setImproving(true);
    const res = await aiAssist({
      mode: "improve",
      field: `Prompt for the "${tool.title}" AI tool`,
      hint: tool.placeholder,
      current: prompt,
      context: [`Brand: ${brandName}`, voice.voice && `Voice: ${voice.voice}`, voice.audience && `Audience: ${voice.audience}`].filter(Boolean).join("\n"),
      maxLength: 600,
    }).catch(() => ({ error: "Couldn't reach BrandGills — try again." }));
    setImproving(false);
    if ("error" in res) return say(res.error);
    setPrompt(res.text.slice(0, 2000));
    say("Prompt improved");
  }

  function openHistory(item: AiHistoryItem) {
    const id = toolIdOf(item);
    if (id === "ideas" && item.output) {
      const plan = parseCampaignPlan(item.output);
      if (plan) {
        setPlanResult(plan);
        setTab("plan");
        return;
      }
    }
    if (!toolById(id)) return say("This tool isn't available any more.");
    setToolId(id);
    setPrompt(item.prompt ?? "");
    const o: Out = { toolId: id, prompt: item.prompt ?? "", charged: item.credits_used };
    if (item.status === "pending") o.videoJob = item.id;
    else if (isVideoUrl(item.output)) o.video = item.output!;
    else if (isMediaUrl(item.output)) o.image = item.output!;
    else if (item.output && item.output !== "[image]") o.variants = id === "caption" ? splitVariants(item.output) : [item.output];
    setOut(o);
    setPick(0);
    setErr(null);
    if (id === "hashtags" && item.output) setPicked(new Set(hashtagGroups(item.output).flatMap((g) => g.tags)));
    setTab("create");
  }

  async function removeItem(id: string) {
    const res = await hideAiHistory(id).catch(() => ({ error: "Couldn't reach BrandGills — try again." }));
    if ("error" in res) return say(res.error);
    setHidden((h) => new Set(h).add(id));
    say("Removed from your Library");
    router.refresh();
  }

  // ---- AI home: a chat thread, one turn per prompt ----
  const [turns, setTurns] = useState<Turn[]>([]);
  // ---- chat history (this browser): every finished turn is saved into the open chat ----
  const account = accountId ?? brandName;
  const [chats, setChats] = useState<SavedChat[]>([]);
  const [chatId, setChatId] = useState<string | null>(null);
  const [histOpen, setHistOpen] = useState(false);
  useEffect(() => setChats(loadChats(account)), [account]);
  useEffect(() => {
    const done = storableTurns(turns);
    if (!done.length) return;
    const id = chatId ?? `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    if (!chatId) setChatId(id);
    setChats((cs) => {
      const prev = cs.find((c) => c.id === id);
      const chat: SavedChat = { id, title: (prev?.title ?? done[0].prompt).replace(/\s+/g, " ").slice(0, 70), at: Date.now(), turns: done };
      const next = [chat, ...cs.filter((c) => c.id !== id)];
      saveChats(account, next);
      return next;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [turns]);
  function newChat() {
    setTurns([]);
    setChatId(null);
    setHistOpen(false);
    setTimeout(() => document.getElementById("ah-cmd")?.focus(), 60);
  }
  function openChat(c: SavedChat) {
    setTurns(c.turns.map((t) => ({ ...t, done: true })));
    setChatId(c.id);
    setHistOpen(false);
    if (tab !== "home") setTab("home");
  }
  function deleteChat(id: string) {
    setChats((cs) => {
      const next = cs.filter((c) => c.id !== id);
      saveChats(account, next);
      return next;
    });
    if (id === chatId) {
      setTurns([]);
      setChatId(null);
    }
    say("Chat deleted");
  }
  function clearChats() {
    saveChats(account, []);
    setChats([]);
    setTurns([]);
    setChatId(null);
    say("All chats deleted");
  }
  const [chatBusy, setChatBusy] = useState(false);
  /** A prompt from AI home: a plain chat reply ("hii", "make it shorter") or a tool run ("write a caption…"). */
  async function ask(picked: string, text: string, key = Date.now(), useTool = false) {
    const chat = !useTool && isChatty(text);
    // "…image banao" goes to Image, "…video" to Video: the prompt's own words beat the tool chip.
    const named = useTool ? null : toolFor(text);
    const id = named && toolById(named) ? named : picked;
    if (!chat) setToolId(id);
    const turn: Turn = { key, toolId: id, prompt: text, chat };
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
    const r = await generate({ toolId: id, prompt: text });
    setErr(null);
    if (!r.out && !r.err) return setTurns((ts) => ts.filter((x) => x.key !== key));
    setTurns((ts) => ts.map((x) => (x.key === key ? { ...x, out: r.out, err: r.err, done: true } : x)));
  }

  const [turnBusy, setTurnBusy] = useState<string | null>(null);
  async function refineTurn(key: number, i: number, how: AiRefineHow) {
    const t = turns.find((x) => x.key === key);
    const text = t?.out?.variants?.[i];
    if (!t || !text || turnBusy) return;
    setTurnBusy(`${key}:${how}`);
    const res = await refineAiText(t.toolId, text, how).catch(() => ({ error: "Couldn't reach BrandGills — try again." }));
    setTurnBusy(null);
    if ("error" in res) return say(res.error);
    setTurns((ts) => ts.map((x) => (x.key === key && x.out ? { ...x, out: { ...x.out, variants: x.out.variants?.map((v, j) => (j === i ? res.text : v)) } } : x)));
    say(res.charged ? `Updated · ${res.charged} credit${res.charged === 1 ? "" : "s"} used` : "Updated");
    router.refresh();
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

      {tab !== "home" && (
        <div>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setTab("home")}>
            <Icon name="chevronLeft" size={14} /> Back to AI home
          </button>
        </div>
      )}

      <ChatHistory open={histOpen} chats={chats} currentId={chatId} onClose={() => setHistOpen(false)} onOpen={openChat} onNew={newChat} onDelete={deleteChat} onClear={clearChats} />

      {tab === "home" && turns.length === 0 && chats.length > 0 && (
        <div className="ahx-topbar">
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setHistOpen(true)}>
            <Icon name="clock" size={14} /> History <span className="ahx-count">{chats.length}</span>
          </button>
        </div>
      )}

      {tab === "home" && turns.length > 0 && (
        <ChatThread
          turns={turns}
          toolById={toolById}
          onNew={newChat}
          onHistory={() => setHistOpen(true)}
          onRetry={(t) => void ask(t.toolId, t.prompt, t.key, !t.chat)}
          onAsk={(id, text) => void ask(id, text, undefined, true)}
          onRefine={(key, i, how) => void refineTurn(key, i, how)}
          refining={turnBusy}
          busy={busy || chatBusy}
          brandName={brandName}
          onOpen={(t) => {
            if (t.out) setOut(t.out);
            openTool(t.toolId, t.prompt);
          }}
          say={say}
        />
      )}

      {tab === "home" && (
        <Home
          visible={visible}
          toolId={toolId}
          onPickTool={setToolId}
          onGo={(id, text) => void ask(id, text)}
          onTab={setTab}
          toolById={toolById}
          chat={turns.length > 0}
          busy={busy || chatBusy}
          recent={chats.slice(0, 3)}
          onOpenChat={openChat}
        />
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
                  <button type="button" className="ah-enh" onClick={improvePrompt} disabled={improving || !tool.available}>
                    {improving ? <span className="spinner" /> : <Icon name="ai" size={13} />} Improve prompt
                  </button>
                  <span className="ah-count">{prompt.length}/2000</span>
                </div>
              </div>
              {tool.options.includes("tone") && <Chips label="Tone" items={[...AI_TONES]} value={tone} onChange={setTone} />}
              {tool.options.includes("length") && <Seg label="Length" items={[...AI_LENGTHS]} value={length} onChange={setLength} />}
              {tool.kind !== "text" && (
                <Chips label="Size" items={RATIOS.map((r) => r.v)} labels={RATIOS.map((r) => `${r.l} · ${r.v}`)} value={ratio} onChange={setRatio} />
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
                  setDuration("30s");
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

      {tab === "library" && <LibraryTab items={library} toolById={toolById} onOpen={openHistory} onRemove={removeItem} say={say} />}

      {tab === "usage" && <UsageTab usage={usage} allowance={allowance} freeLeft={freeLeft} credits={credits} planName={planName} history={library} toolById={toolById} walletHref={walletHref} />}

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
// A single, centred prompt (like a chat home): pick a tool with "+" or "/", type, press Enter.
const QUICK: { label: string; icon: IconName; tool?: string; tab?: Tab }[] = [
  { label: "Write or edit a caption", icon: "pen", tool: "caption" },
  { label: "Plan a campaign", icon: "calendar", tab: "plan" },
];

function Home({
  visible,
  toolId,
  onPickTool,
  onGo,
  onTab,
  toolById,
  chat,
  busy,
  recent = [],
  onOpenChat,
}: {
  visible: StudioTool[];
  toolId: string;
  onPickTool: (id: string) => void;
  onGo: (toolId: string, prompt: string) => void;
  onTab: (t: Tab) => void;
  toolById: (id: string) => StudioTool | undefined;
  /** A conversation is showing above: the prompt docks at the bottom like a chat box. */
  chat?: boolean;
  busy?: boolean;
  recent?: SavedChat[];
  onOpenChat?: (c: SavedChat) => void;
}) {
  const [cmd, setCmd] = useState("");
  const [menuIdx, setMenuIdx] = useState(0);
  const [pickerOpen, setPickerOpen] = useState(false);
  // Media Studio sits next to AI Tools: …/ai-studio/ai → …/ai-studio/media (brand, agency and demo alike).
  const mediaHref = usePathname().replace(/\/ai\/?$/, "/media");
  const current = toolById(toolId) ?? visible[0];
  const available = visible.filter((t) => t.available);
  const menu = pickerOpen
    ? available
    : cmd.startsWith("/")
      ? available.filter((t) => t.title.toLowerCase().includes(cmd.slice(1).trim().toLowerCase()))
      : [];

  function choose(id: string) {
    onPickTool(id);
    if (cmd.startsWith("/")) setCmd("");
    setMenuIdx(0);
    setPickerOpen(false);
    document.getElementById("ah-cmd")?.focus();
  }

  return (
    <div className={`ahx-home${chat ? " chat" : ""}`}>
      {!chat && <h2>What shall we create today?</h2>}
      {chat && <p className="ahx-note">BrandGills AI can make mistakes. Check important info.</p>}
      <form
        className="ahx-box"
        autoComplete="off"
        onKeyDown={(e) => {
          if (e.key === "Escape") setPickerOpen(false);
        }}
        onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setPickerOpen(false);
        }}
        onSubmit={(e) => {
          e.preventDefault();
          if (menu.length) return choose(menu[Math.min(menuIdx, menu.length - 1)].id);
          if (cmd.trim().length >= 2 && current && !busy) {
            onGo(current.id, cmd.trim());
            setCmd("");
          }
        }}
      >
        <button
          type="button"
          className="ahx-plus"
          aria-label="Choose a tool"
          aria-expanded={pickerOpen}
          onClick={() => {
            setPickerOpen((o) => !o);
            setMenuIdx(0);
          }}
        >
          <Icon name="plus" size={20} />
        </button>
        <textarea
          id="ah-cmd"
          rows={1}
          value={cmd}
          onChange={(e) => {
            setCmd(e.target.value);
            setMenuIdx(0);
            setPickerOpen(false);
            // Grow with the text, up to about six lines.
            e.target.style.height = "auto";
            e.target.style.height = `${Math.min(e.target.scrollHeight, 168)}px`;
          }}
          onKeyDown={(e) => {
            if (e.key === "Escape" && cmd.startsWith("/")) setCmd("");
            // Enter sends, Shift + Enter starts a new line.
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              e.currentTarget.form?.requestSubmit();
              e.currentTarget.style.height = "auto";
              return;
            }
            if (!menu.length) return;
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault();
              setMenuIdx((i) => (i + (e.key === "ArrowDown" ? 1 : -1) + menu.length) % menu.length);
            }
          }}
          placeholder={chat ? "Ask anything, or type / for a tool" : "Ask BrandGills AI anything"}
          aria-label="Describe what to create"
          maxLength={2000}
        />
        {current && (
          <button type="button" className="ahx-mode" onClick={() => setPickerOpen((o) => !o)} title="Change tool" aria-haspopup="listbox">
            <Icon name={TOOL_ICON[current.id] ?? "ai"} size={15} />
            <span>{current.title}</span>
            <Icon name="chevronDown" size={13} />
          </button>
        )}
        <button type="submit" className={`ahx-send${!busy && cmd.trim().length >= 2 ? " ready" : ""}`} aria-label={busy ? "Working" : "Send"} disabled={!menu.length && (busy || cmd.trim().length < 2)}>
          {busy ? <span className="ahx-send-spin" aria-hidden /> : <Icon name="arrowRight" size={18} />}
        </button>
        {menu.length > 0 && (
          <div className="ah-cmd-menu" role="listbox">
            {menu.map((t, i) => (
              <button key={t.id} type="button" role="option" aria-selected={i === menuIdx} className={i === menuIdx ? "on" : ""} onClick={() => choose(t.id)}>
                <span className="ah-ti sm">
                  <Icon name={TOOL_ICON[t.id] ?? "ai"} size={14} />
                </span>
                <span className="ah-cmd-tx">
                  <b>{t.title}</b>
                  <small>{t.description}</small>
                </span>
                <span className="ah-cr">{t.credits === 0 ? "Free" : `${t.credits} cr`}</span>
              </button>
            ))}
          </div>
        )}
      </form>
      {!chat && (
      <div className="ahx-media">
        <Link href={`${mediaHref}?mode=video`} className="ahx-media-btn video">
          <span className="ahx-media-ic">
            <Icon name="video" size={22} />
          </span>
          <span className="ahx-media-tx">
            <b>Video</b>
            <small>Reels, ads and product clips</small>
          </span>
          <Icon name="arrowRight" size={18} />
        </Link>
        <Link href={`${mediaHref}?mode=image`} className="ahx-media-btn image">
          <span className="ahx-media-ic">
            <Icon name="image" size={22} />
          </span>
          <span className="ahx-media-tx">
            <b>Image</b>
            <small>Posts, posters and product shots</small>
          </span>
          <Icon name="arrowRight" size={18} />
        </Link>
      </div>
      )}
      {!chat && recent.length > 0 && onOpenChat && (
        <div className="ahx-recent">
          <small>Recent chats</small>
          {recent.map((c) => (
            <button key={c.id} type="button" onClick={() => onOpenChat(c)}>
              <Icon name="chat" size={15} />
              <span>{c.title}</span>
              <em>{ago(new Date(c.at).toISOString())}</em>
            </button>
          ))}
        </div>
      )}
      {!chat && (
      <div className="ahx-quick">
        {QUICK.filter((q) => q.tab || toolById(q.tool!)?.available).map((q) => (
          <button key={q.label} type="button" onClick={() => (q.tab ? onTab(q.tab) : choose(q.tool!))}>
            <Icon name={q.icon} size={20} />
            <span>{q.label}</span>
          </button>
        ))}
      </div>
      )}
    </div>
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
    .map((t) => {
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
  prompt: string;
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
function toolFor(text: string): string | null {
  return TOOL_WORDS.find(([, re]) => re.test(text))?.[0] ?? null;
}

function isChatty(text: string): boolean {
  const t = text.trim();
  if (CHAT_RE.test(t) || ASK_RE.test(t) || EDIT_RE.test(t)) return true;
  return !MAKE_RE.test(t);
}

const answerText = (o?: Out) => (o?.variants?.length ? (o.variants.length > 1 ? o.variants.map((v, i) => `Option ${i + 1}\n${v}`).join("\n\n") : o.variants[0]) : "");

function Thumb({ down }: { down?: boolean }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden style={down ? { transform: "scaleY(-1)" } : undefined}>
      <path d="M7 10v11M7 10l4-8a2.5 2.5 0 0 1 2.5 2.5V9h5.2a2 2 0 0 1 2 2.3l-1.3 8A2 2 0 0 1 17.4 21H7m0-11H4a1 1 0 0 0-1 1v9a1 1 0 0 0 1 1h3" />
    </svg>
  );
}

const CHAT_REFINES: { k: AiRefineHow; l: string }[] = [
  { k: "shorter", l: "Shorter" },
  { k: "longer", l: "Longer" },
  { k: "fun", l: "More fun" },
  { k: "professional", l: "Professional" },
  { k: "emoji", l: "Add emoji" },
  { k: "hinglish", l: "Hinglish" },
];

/** What to make next from a finished answer: tool, label, icon, and the prompt it gets. */
function nextSteps(toolId: string, text: string, prompt: string): { tool: string; label: string; icon: IconName; prompt: string }[] {
  const base = (text || prompt).slice(0, 1200);
  const all: { tool: string; label: string; icon: IconName; prompt: string }[] = [
    { tool: "script", label: "Turn into a reel script", icon: "video", prompt: `Reel script based on this:\n${base}` },
    { tool: "hashtags", label: "Get hashtags", icon: "target", prompt: `Hashtags for this post:\n${base}` },
    { tool: "image", label: "Create a matching image", icon: "image", prompt: `Image for this post: ${prompt}` },
    { tool: "ad_copy", label: "Write ad copy", icon: "ads", prompt: `Ad copy based on this:\n${base}` },
    { tool: "caption", label: "Write captions", icon: "pen", prompt: `Captions for: ${prompt}` },
  ];
  return all.filter((s) => s.tool !== toolId && !(s.tool === "image" && toolId === "poster")).slice(0, 3);
}

/** Text with #hashtags shown as chips. */
function RichText({ text }: { text: string }) {
  const parts = text.split(/(#[\p{L}\p{N}_]+)/gu);
  return (
    <div className="ahx-ai-text">
      {parts.map((p, i) => (p.startsWith("#") && p.length > 1 ? <span key={i} className="ahx-tag">{p}</span> : p))}
    </div>
  );
}

function ChatThread({
  turns,
  toolById,
  onNew,
  onHistory,
  onRetry,
  onOpen,
  onAsk,
  onRefine,
  refining,
  busy,
  brandName,
  say,
}: {
  turns: Turn[];
  toolById: (id: string) => StudioTool | undefined;
  onNew: () => void;
  onHistory: () => void;
  onRetry: (t: Turn) => void;
  onOpen: (t: Turn) => void;
  onAsk: (toolId: string, prompt: string) => void;
  onRefine: (key: number, i: number, how: AiRefineHow) => void;
  /** "key:how" while a change is being made. */
  refining: string | null;
  busy: boolean;
  brandName: string;
  say: (t: string) => void;
}) {
  const [vote, setVote] = useState<Record<number, "up" | "down">>({});
  const [pick, setPick] = useState<Record<number, number>>({});
  const [more, setMore] = useState<number | null>(null);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    end.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [turns.length, turns[turns.length - 1]?.done]);
  useEffect(() => {
    if (more === null) return;
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !(e.target as Element | null)?.closest?.(".ahx-more")) setMore(null);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [more]);

  const copy = (text: string, what = "Copied") =>
    navigator.clipboard.writeText(text).then(
      () => say(what),
      () => say("Couldn't copy — select the text instead"),
    );
  async function share(text: string, image?: string) {
    if (navigator.share) {
      try {
        await navigator.share(image && !image.startsWith("data:") ? { url: image } : { text });
      } catch {
        /* closed */
      }
      return;
    }
    copy(text || image || "");
  }

  return (
    <div className="ahx-thread">
      <div className="ahx-thread-bar">
        <span className="ahx-thread-tt">
          <Icon name="ai" size={15} /> Chat · {turns.length} {turns.length === 1 ? "prompt" : "prompts"}
        </span>
        <span className="ahx-thread-acts">
          <button type="button" className="btn btn-secondary btn-sm" onClick={onHistory}>
            <Icon name="clock" size={13} /> History
          </button>
          <button type="button" className="btn btn-secondary btn-sm" onClick={onNew}>
            <Icon name="plus" size={13} /> New chat
          </button>
        </span>
      </div>
      {turns.map((t, ti) => {
        const tool = toolById(t.toolId);
        const variants = t.out?.variants ?? [];
        const many = variants.length > 1;
        const chosen = Math.min(pick[t.key] ?? 0, Math.max(0, variants.length - 1));
        const text = t.chat ? (t.reply ?? "") : (variants[chosen] ?? "");
        const last = ti === turns.length - 1;
        const steps = t.done && !t.err && !t.chat && last ? nextSteps(t.toolId, text, t.prompt).filter((s) => toolById(s.tool)?.available) : [];
        return (
          <div key={t.key} className="ahx-turn">
            <div className="ahx-me">
              <div>{t.prompt}</div>
            </div>
            <div className="ahx-ai">
              {!t.chat && (
              <div className="ahx-ai-h">
                <span className="ahx-ai-av">
                  <Icon name="ai" size={15} />
                </span>
                <b>BrandGills AI</b>
                {tool && (
                  <span className="ahx-ai-tool">
                    <Icon name={TOOL_ICON[tool.id] ?? "ai"} size={12} /> {tool.title}
                  </span>
                )}
                {t.done && many && <span className="ahx-ai-sub">{variants.length} options for {brandName}</span>}
              </div>
              )}

              {!t.done && t.chat ? (
                <div className="ahx-typing" aria-label="Writing">
                  <i />
                  <i />
                  <i />
                </div>
              ) : !t.done ? (
                <div className="ahx-skel" aria-label="Writing">
                  <span className="ahx-skel-tx">{tool?.kind === "image" ? "Creating your image…" : tool?.kind === "video" ? "Starting your video…" : `Writing ${tool?.title.toLowerCase() ?? "your answer"}…`}</span>
                  {tool?.kind === "image" ? <i className="ahx-skel-img" /> : (
                    <>
                      <i style={{ width: "92%" }} />
                      <i style={{ width: "78%" }} />
                      <i style={{ width: "55%" }} />
                    </>
                  )}
                </div>
              ) : t.err ? (
                <div className="ahx-ai-err" role="alert">
                  <Icon name="warning" size={15} />
                  <span>{t.err}</span>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => onRetry(t)}>
                    <Icon name="refresh" size={13} /> Try again
                  </button>
                </div>
              ) : t.chat ? (
                <RichText text={text} />
              ) : (
                <>
                  {many ? (
                    <div className="ahx-opts">
                      {variants.map((v, i) => (
                        <div
                          key={i}
                          role="button"
                          tabIndex={0}
                          className={`ahx-opt${i === chosen ? " on" : ""}`}
                          onClick={() => setPick((p) => ({ ...p, [t.key]: i }))}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault();
                              setPick((p) => ({ ...p, [t.key]: i }));
                            }
                          }}
                        >
                          <div className="ahx-opt-h">
                            <span className="ahx-opt-n">{i === chosen ? <Icon name="check" size={12} /> : i + 1}</span>
                            <b>Option {i + 1}</b>
                            <span className="ahx-opt-c">{v.length} chars</span>
                            <button
                              type="button"
                              className="ahx-opt-copy"
                              aria-label={`Copy option ${i + 1}`}
                              title="Copy"
                              onClick={(e) => {
                                e.stopPropagation();
                                copy(v, `Option ${i + 1} copied`);
                              }}
                            >
                              <Icon name="copy" size={14} />
                            </button>
                          </div>
                          <RichText text={v} />
                        </div>
                      ))}
                    </div>
                  ) : (
                    text && <RichText text={text} />
                  )}
                  {t.out?.image && (
                    <figure className="ahx-ai-media">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={t.out.image} alt={t.prompt} />
                      <a className="btn btn-secondary btn-sm" href={t.out.image} download="brandgills-image">
                        <Icon name="download" size={13} /> Download
                      </a>
                    </figure>
                  )}
                  {t.out?.videoJob && (
                    <div className="ahx-ai-note">
                      <Icon name="clock" size={15} /> Your video is rendering. It will appear in your Library when it's ready.
                    </div>
                  )}
                  {text && (
                    <div className="ahx-refine" aria-label="Change this answer">
                      {many && <span className="ahx-refine-l">Option {chosen + 1}:</span>}
                      {CHAT_REFINES.map((r) => {
                        const on = refining === `${t.key}:${r.k}`;
                        return (
                          <button key={r.k} type="button" disabled={!!refining} className={on ? "on" : undefined} onClick={() => onRefine(t.key, chosen, r.k)}>
                            {on && <span className="ahx-spin" aria-hidden />}
                            {r.l}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </>
              )}

              {t.done && (
                <div className="ahx-acts">
                  {!t.err && (
                    <>
                      <button type="button" title="Copy" aria-label="Copy" onClick={() => copy(many ? variants.map((v, i) => `Option ${i + 1}\n${v}`).join("\n\n") : text || t.out?.image || "")}>
                        <Icon name="copy" size={17} />
                      </button>
                      <button type="button" title="Good answer" aria-label="Good answer" className={vote[t.key] === "up" ? "on" : undefined} onClick={() => { setVote((v) => ({ ...v, [t.key]: "up" })); say("Thanks for the feedback"); }}>
                        <Thumb />
                      </button>
                      <button type="button" title="Bad answer" aria-label="Bad answer" className={vote[t.key] === "down" ? "on" : undefined} onClick={() => { setVote((v) => ({ ...v, [t.key]: "down" })); say("Thanks — we'll use this to improve"); }}>
                        <Thumb down />
                      </button>
                      <button type="button" title="Share" aria-label="Share" onClick={() => void share(text, t.out?.image)}>
                        <Icon name="upload" size={17} />
                      </button>
                    </>
                  )}
                  <span className="ahx-more">
                    <button type="button" title="More" aria-label="More" aria-expanded={more === t.key} onClick={() => setMore((m) => (m === t.key ? null : t.key))}>
                      <Icon name="moreHoriz" size={17} />
                    </button>
                    {more === t.key && (
                      <span className="ahx-more-menu" role="menu">
                        <button type="button" role="menuitem" disabled={busy} onClick={() => { setMore(null); onRetry(t); }}>
                          <Icon name="refresh" size={14} /> Regenerate
                        </button>
                        {!t.err && !t.chat && (
                          <button type="button" role="menuitem" onClick={() => { setMore(null); onOpen(t); }}>
                            <Icon name="edit" size={14} /> Open in editor
                          </button>
                        )}
                        <button type="button" role="menuitem" onClick={() => { setMore(null); copy(t.prompt, "Prompt copied"); }}>
                          <Icon name="copy" size={14} /> Copy prompt
                        </button>
                      </span>
                    )}
                  </span>
                  {t.chat ? null : (t.out?.charged ?? 0) > 0 ? (
                    <span className="ahx-meta">
                      <Icon name="coin" size={12} /> {t.out!.charged} credit{t.out!.charged === 1 ? "" : "s"}
                    </span>
                  ) : !t.err ? (
                    <span className="ahx-meta free">Free</span>
                  ) : null}
                </div>
              )}

              {steps.length > 0 && (
                <div className="ahx-next">
                  <span>Next</span>
                  {steps.map((s) => (
                    <button key={s.tool} type="button" disabled={busy} onClick={() => onAsk(s.tool, s.prompt)}>
                      <Icon name={s.icon} size={14} /> {s.label}
                      <Icon name="arrowRight" size={13} />
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        );
      })}
      <div ref={end} className="ahx-end" />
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

function VideoJob({ jobId }: { jobId: string }) {
  const router = useRouter();
  const status = useVideoJob(jobId);
  useEffect(() => {
    if (status.state !== "running") router.refresh();
  }, [status.state, router]);
  if (status.state === "running")
    return (
      <div className="ah-render">
        <span className="spinner" />
        <div>
          <b>Rendering your video…</b>
          <span>Usually 1–3 minutes. You can leave this page; it will be in your Library when it&apos;s ready.</span>
        </div>
      </div>
    );
  if (status.state === "failed")
    return (
      <div className="ah-err">
        <Icon name="warning" size={14} /> {status.error}
      </div>
    );
  return <VideoPlayer src={status.video} />;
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

// ======================= LIBRARY =======================
type LibFilter = "all" | "write" | "visual" | "plan";
function LibraryTab({
  items,
  toolById,
  onOpen,
  onRemove,
  say,
}: {
  items: AiHistoryItem[];
  toolById: (id: string) => StudioTool | undefined;
  onOpen: (item: AiHistoryItem) => void;
  onRemove: (id: string) => void;
  say: (t: string) => void;
}) {
  const [f, setF] = useState<LibFilter>("all");
  const [q, setQ] = useState("");
  const [confirm, setConfirm] = useState<string | null>(null);
  const groupOf = (h: AiHistoryItem): LibFilter => {
    const id = toolIdOf(h);
    if (id === "ideas") return "plan";
    return toolById(id)?.kind === "text" || !toolById(id) ? (isMediaUrl(h.output) ? "visual" : "write") : "visual";
  };
  const term = q.trim().toLowerCase();
  const list = items.filter((h) => (f === "all" || groupOf(h) === f) && (!term || `${h.prompt ?? ""} ${h.output ?? ""}`.toLowerCase().includes(term)));
  return (
    <div className="card">
      <div className="ah-lib-h">
        <label className="ah-search">
          <Icon name="search" size={14} />
          <input type="text" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search your creations" aria-label="Search your creations" />
        </label>
        <div className="ah-chips">
          {(
            [
              ["all", "All"],
              ["write", "Writing"],
              ["visual", "Images & video"],
              ["plan", "Plans"],
            ] as [LibFilter, string][]
          ).map(([k, l]) => (
            <button key={k} type="button" className={f === k ? "on" : ""} aria-pressed={f === k} onClick={() => setF(k)}>
              {l}
            </button>
          ))}
        </div>
        <span className="ah-sp" />
        <span className="ah-muted">
          {list.length} of {items.length}
        </span>
      </div>
      {list.length === 0 ? (
        <div className="ah-empty">
          <span className="ah-empty-ic">
            <Icon name="archive" size={26} />
          </span>
          <h3>{items.length ? "Nothing matches" : "Your Library is empty"}</h3>
          <p>Everything you create is saved here automatically.</p>
        </div>
      ) : (
        <div className="ah-lib">
          {list.map((h) => {
            const id = toolIdOf(h);
            const t = toolById(id);
            const media = h.status === "success" && isMediaUrl(h.output) ? h.output : null;
            const plan = id === "ideas" && h.output ? parseCampaignPlan(h.output) : null;
            const text = plan ? plan.ideas.map((i) => `• ${i.title}`).join("\n") : media || h.output === "[image]" ? "" : (h.output ?? "");
            return (
              <div key={h.id} className="ah-li">
                <div className="ah-li-a">
                  <span className="ah-li-ty">
                    <Icon name={TOOL_ICON[id] ?? "ai"} size={11} /> {plan ? "Campaign plan" : (t?.title ?? "AI")}
                  </span>
                  {media ? (
                    isVideoUrl(media) ? <video src={media} muted playsInline preload="metadata" /> : <img src={media} alt="" loading="lazy" />
                  ) : h.status === "pending" ? (
                    <div className="ah-li-tx">Rendering…</div>
                  ) : (
                    <div className="ah-li-tx">{text || "Saved before the Library kept copies."}</div>
                  )}
                </div>
                <div className="ah-li-b">
                  <b>{h.prompt || t?.title || "Creation"}</b>
                  <small>
                    {day(h.created_at)} · {h.credits_used ? `${h.credits_used} credit${h.credits_used === 1 ? "" : "s"}` : "included"}
                  </small>
                </div>
                <div className="ah-li-f">
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => onOpen(h)}>
                    <Icon name="eye" size={13} /> Open
                  </button>
                  {media ? (
                    <a className="ah-ib" href={media} download target="_blank" rel="noreferrer" aria-label="Download">
                      <Icon name="download" size={15} />
                    </a>
                  ) : text ? (
                    <button type="button" className="ah-ib" aria-label="Copy" onClick={async () => say((await copyText(plan ? (h.output ?? "") : text)) ? "Copied" : "Couldn't copy")}>
                      <Icon name="copy" size={15} />
                    </button>
                  ) : null}
                  <span className="ah-sp" />
                  {confirm === h.id ? (
                    <>
                      <button type="button" className="btn btn-danger btn-sm" onClick={() => onRemove(h.id)}>
                        Remove
                      </button>
                      <button type="button" className="ah-ib" aria-label="Keep" onClick={() => setConfirm(null)}>
                        <Icon name="close" size={15} />
                      </button>
                    </>
                  ) : (
                    <button type="button" className="ah-ib" aria-label="Remove from Library" onClick={() => setConfirm(h.id)}>
                      <Icon name="trash" size={15} />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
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
