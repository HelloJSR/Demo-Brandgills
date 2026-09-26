"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Icon, type IconName } from "@/components/icons/Icon";
import { checkAiVideo, generateAi, type AiGenerateState, type AiVideoStatus } from "@/lib/actions/ai";
import { AI_LENGTHS, AI_PLATFORMS, AI_TONES, type AiToolGroup, type AiToolKind } from "@brandgills/shared";
import type { AiAllowance, AiHistoryItem, StudioTool } from "@/lib/ai-studio";

// AI Content Studio — full-screen, ChatGPT-style: history + "New chat" on the
// left, a conversation in the middle, and the tools inside the composer.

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
const GROUP_LABEL: Record<AiToolGroup, string> = { write: "Write", plan: "Plan", visual: "Create visuals" };
const GROUPS: AiToolGroup[] = ["write", "plan", "visual"];

const SUGGESTIONS: Record<string, string[]> = {
  caption: ["Monsoon cafe launch with 20% off on cold brews", "Gym transformation reel — 90 days, no excuses", "Skincare morning routine for oily skin"],
  hashtags: ["Street food vlog in Old Delhi", "Minimal home office makeover", "Vegan protein smoothie recipe"],
  post: ["Announce our new summer collection drop this Friday", "Thank followers for hitting 50K", "Behind the scenes of a brand shoot"],
  script: ["30-sec reel: 3 hacks to style one white shirt", "Unboxing a budget smartwatch — honest review", "Day in the life of a food blogger"],
  blog: ["5 ways small cafes can win on Instagram", "Why micro-influencers convert better", "Festive season marketing checklist"],
  ad_copy: ["Diwali sale — flat 40% off on ethnic wear", "Free delivery on first order, app launch", "Premium coffee subscription, first month free"],
  email: ["Welcome email for new newsletter subscribers", "Abandoned cart reminder with 10% code", "Invite creators to our summer campaign"],
  ideas: ["Content calendar for a new bakery in Dubai", "Collab ideas for a fitness creator and a sports brand", "Viral reel ideas for a travel page"],
  image: ["Flat-lay of iced coffee on a marble table, golden hour", "Neon-lit street food stall at night, cinematic", "Minimal skincare bottle on pastel background"],
  poster: ["Grand opening poster for 'Brew & Co' cafe, 30% off", "Summer sale banner, bold and colourful", "Fitness challenge poster, dark and energetic"],
  video: ["Slow-motion coffee pour into a glass cup, warm light", "Drone shot over Dubai marina at sunset", "Sneakers rotating on a neon turntable"],
};

type HistFilter = "all" | AiToolKind;
const HIST_FILTERS: { key: HistFilter; label: string }[] = [
  { key: "all", label: "All" },
  { key: "text", label: "Text" },
  { key: "image", label: "Images" },
  { key: "video", label: "Videos" },
];

interface TurnResult {
  text?: string;
  image?: string;
  video?: string;
  videoJob?: string;
  error?: string;
  charged?: number;
  legacyImage?: boolean;
}
interface Turn {
  key: string;
  toolId: string;
  prompt: string;
  pending: boolean;
  result?: TurnResult;
}

const isMediaUrl = (v: string | null | undefined) => !!v && /^https?:\/\//.test(v);
const isVideoUrl = (v: string | null | undefined) => isMediaUrl(v) && /\.mp4(\?|$)/i.test(v!);

function when(iso: string): string {
  return new Date(iso).toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
}

function dayBucket(iso: string): string {
  const d = new Date(iso);
  const today = new Date();
  const start = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const days = Math.round((start(today) - start(d)) / 86_400_000);
  if (days <= 0) return "Today";
  if (days === 1) return "Yesterday";
  if (days < 7) return "Previous 7 days";
  return "Earlier";
}

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Clipboard blocked — the text is still selectable.
    return false;
  }
}

function resultFromHistory(item: AiHistoryItem): TurnResult {
  if (item.status === "pending") return { videoJob: item.id, charged: item.credits_used };
  if (item.output === "[image]") return { legacyImage: true, charged: item.credits_used };
  if (isVideoUrl(item.output)) return { video: item.output!, charged: item.credits_used };
  if (isMediaUrl(item.output)) return { image: item.output!, charged: item.credits_used };
  return { text: item.output ?? "", charged: item.credits_used };
}

/** BrandGills studio mark: a faceted gem inside an orbit. */
function StudioMark({ className }: { className?: string }) {
  return (
    <svg className={className ?? "gx-mark"} viewBox="0 0 48 48" aria-hidden="true">
      <ellipse className="orbit" cx="24" cy="24" rx="21" ry="8.5" transform="rotate(-24 24 24)" />
      <path className="gem" d="M17 15h14l6 7-13 14-13-14 6-7Z" />
      <path className="facet" d="M11 22h26M17 15l4 7 3 14M31 15l-4 7-3 14M21 22l3-7 3 7" />
      <circle className="moon" cx="41.5" cy="15.5" r="2.4" />
    </svg>
  );
}

// Polls a Veo render until it's ready (or failed).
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

export function AiStudio({
  tools,
  allowance,
  credits,
  history,
  walletHref,
}: {
  tools: StudioTool[];
  allowance: AiAllowance;
  credits: number;
  history: AiHistoryItem[];
  walletHref: string;
}) {
  const router = useRouter();
  const visible = tools.filter((t) => !t.off);
  const [toolId, setToolId] = useState(visible.find((t) => t.available)?.id ?? visible[0]?.id ?? "");
  const [turns, setTurns] = useState<Turn[]>([]);
  const [openHistory, setOpenHistory] = useState<string | null>(null);
  const [prompt, setPrompt] = useState("");
  const [menuOpen, setMenuOpen] = useState(false);
  const [filter, setFilter] = useState<HistFilter>("all");
  const [search, setSearch] = useState("");
  const [railOpen, setRailOpen] = useState(false);
  const [heroGroup, setHeroGroup] = useState<AiToolGroup | null>(null);
  const threadEnd = useRef<HTMLDivElement>(null);
  const formRef = useRef<HTMLFormElement>(null);

  const tool = visible.find((t) => t.id === toolId);
  const shownGroup: AiToolGroup = heroGroup ?? tool?.group ?? "write";
  const freeLeft = allowance.limit === null ? null : Math.max(0, allowance.limit - allowance.used);
  const isFree = !!tool && (freeLeft === null || freeLeft > 0 || tool.credits === 0);
  const short = !!tool && !isFree && credits < tool.credits;
  const busy = turns.some((t) => t.pending);

  const toolOf = (id: string) => tools.find((t) => t.id === id);
  const toolOfItem = (item: AiHistoryItem) => tools.find((t) => item.tool.endsWith(`.${t.id}`));
  const q = search.trim().toLowerCase();
  const shownHistory = history.filter((h) => {
    const t = toolOfItem(h);
    if (filter !== "all" && (t?.kind ?? "text") !== filter) return false;
    return !q || `${h.prompt ?? ""} ${t?.title ?? ""}`.toLowerCase().includes(q);
  });
  const buckets: { label: string; items: AiHistoryItem[] }[] = [];
  for (const h of shownHistory) {
    const label = dayBucket(h.created_at);
    const b = buckets.find((x) => x.label === label);
    if (b) b.items.push(h);
    else buckets.push({ label, items: [h] });
  }

  useEffect(() => {
    threadEnd.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [turns]);

  function newChat() {
    setTurns([]);
    setOpenHistory(null);
    setPrompt("");
    setRailOpen(false);
  }
  function openItem(item: AiHistoryItem) {
    const t = toolOfItem(item);
    if (t && !t.off) setToolId(t.id);
    setTurns([{ key: item.id, toolId: t?.id ?? toolId, prompt: item.prompt ?? "—", pending: false, result: resultFromHistory(item) }]);
    setOpenHistory(item.id);
    setRailOpen(false);
  }
  function chooseTool(id: string) {
    setToolId(id);
    setMenuOpen(false);
  }

  async function submit(formData: FormData) {
    if (!tool || busy) return;
    const text = String(formData.get("prompt") ?? "").trim();
    if (!text) return;
    const key = `t-${turns.length}-${text.length}-${tool.id}`;
    setTurns((all) => [...all, { key, toolId: tool.id, prompt: text, pending: true }]);
    setPrompt("");
    let res: AiGenerateState;
    try {
      res = await generateAi(tool.id, undefined, formData);
    } catch {
      res = { error: "Couldn't reach BrandGills — check your connection and try again." };
    }
    const result: TurnResult = res?.error
      ? { error: res.error }
      : { text: res?.text, image: res?.image, videoJob: res?.videoJob, charged: res?.charged };
    setTurns((all) => all.map((t) => (t.key === key ? { ...t, pending: false, result } : t)));
    if (!res?.error) router.refresh();
  }

  if (visible.length === 0) {
    return (
      <div className="gx-blank">
        <span className="gx-orb sm">
          <StudioMark />
        </span>
        <h3>No AI tools are available right now</h3>
        <p>BrandGills has turned the AI tools off for your account type.</p>
      </div>
    );
  }

  return (
    <div className={`gx${railOpen ? " rail-open" : ""}`}>
      {/* ---- History rail ---- */}
      <aside className="gx-panel gx-rail">
        <button type="button" className="gx-new" onClick={newChat}>
          <span className="gx-new-ic">
            <Icon name="plus" size={15} />
          </span>
          New chat
          <kbd>Studio</kbd>
        </button>
        <label className="gx-search">
          <Icon name="search" size={14} />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search your chats…" aria-label="Search history" />
        </label>
        <div className="gx-filters">
          {HIST_FILTERS.map((f) => (
            <button key={f.key} type="button" className={filter === f.key ? "active" : ""} onClick={() => setFilter(f.key)}>
              {f.label}
            </button>
          ))}
        </div>
        <div className="gx-hist">
          {buckets.length === 0 ? (
            <div className="gx-hist-empty">
              <Icon name="clock" size={18} />
              <span>{history.length === 0 ? "Your chats will appear here." : "No chats match."}</span>
            </div>
          ) : (
            buckets.map((b) => (
              <div key={b.label} className="gx-hist-group">
                <div className="gx-label">{b.label}</div>
                {b.items.map((h) => (
                  <HistoryRow key={h.id} item={h} tool={toolOfItem(h)} active={openHistory === h.id} onOpen={() => openItem(h)} />
                ))}
              </div>
            ))
          )}
        </div>
        <div className="gx-wallet">
          <div className="gx-wallet-top">
            <span className="gx-coin">
              <Icon name="star" size={13} />
            </span>
            <div>
              <b>{credits.toLocaleString("en-IN")} credits</b>
              <span>{freeLeft === null ? "Unlimited free generations" : `${freeLeft} free left this month`}</span>
            </div>
          </div>
          {freeLeft !== null && allowance.limit ? (
            <div className="gx-meter">
              <i style={{ width: `${Math.min(100, (freeLeft / allowance.limit) * 100)}%` }} />
            </div>
          ) : null}
          <Link href={walletHref} className="gx-btn sm">
            <Icon name="plus" size={13} /> Buy credits
          </Link>
        </div>
      </aside>

      {/* ---- Conversation ---- */}
      <main className="gx-panel gx-stage">
        <header className="gx-stage-head">
          <button type="button" className="gx-rail-toggle" onClick={() => setRailOpen((v) => !v)} aria-label="Show chat history">
            <Icon name="menu" size={16} />
          </button>
          {tool && (
            <span className="gx-current">
              <span className={`gx-tool-ic sm kind-${tool.kind}`}>
                <Icon name={TOOL_ICON[tool.id] ?? "ai"} size={13} />
              </span>
              <b>{tool.title}</b>
              <span className="gx-current-sub">{tool.description}</span>
            </span>
          )}
          {turns.length > 0 && (
            <button type="button" className="gx-btn ghost sm" onClick={newChat}>
              <Icon name="plus" size={13} /> New chat
            </button>
          )}
        </header>

        <div className="gx-canvas">
          {turns.length === 0 ? (
            <div className="gx-hero">
              <span className="gx-orb">
                <StudioMark />
              </span>
              <h3>What will you create today?</h3>
              <p>Pick a tool, describe your idea — BrandGills AI does the rest.</p>
              <div className="gx-group-tabs" role="tablist">
                {GROUPS.filter((g) => visible.some((t) => t.group === g)).map((g) => (
                  <button type="button" role="tab" key={g} aria-selected={shownGroup === g} className={shownGroup === g ? "active" : ""} onClick={() => setHeroGroup(g)}>
                    {GROUP_LABEL[g]}
                  </button>
                ))}
              </div>
              <div className="gx-tool-grid">
                {visible
                  .filter((t) => t.group === shownGroup)
                  .map((t) => (
                    <button
                      type="button"
                      key={t.id}
                      className={`gx-tcard${t.id === toolId ? " active" : ""}${t.available ? "" : " off"}`}
                      onClick={() => chooseTool(t.id)}
                    >
                      <span className={`gx-tool-ic kind-${t.kind}`}>
                        <Icon name={TOOL_ICON[t.id] ?? "ai"} size={15} />
                      </span>
                      <span className="gx-tcard-text">
                        <b>{t.title}</b>
                        <small>{t.description}</small>
                      </span>
                      <span className={`gx-price${t.credits === 0 ? " free" : ""}`}>{t.available ? (t.credits === 0 ? "Free" : `${t.credits} cr`) : "Off"}</span>
                    </button>
                  ))}
              </div>
              {tool?.available && (SUGGESTIONS[tool.id] ?? []).length > 0 && (
                <>
                  <div className="gx-label gx-try">Try an idea</div>
                  <div className="gx-suggest">
                    {(SUGGESTIONS[tool.id] ?? []).map((s) => (
                      <button key={s} type="button" onClick={() => setPrompt(s)}>
                        <span>{s}</span>
                        <Icon name="arrowRight" size={13} />
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>
          ) : (
            <div className="gx-thread">
              {turns.map((t) => (
                <TurnView key={t.key} turn={t} tool={toolOf(t.toolId)} />
              ))}
              <div ref={threadEnd} />
            </div>
          )}
        </div>

        {/* ---- Composer ---- */}
        <form
          ref={formRef}
          className="gx-composer"
          onSubmit={(e) => {
            // Not a form action: the pending turn has to render right away,
            // and updates inside an action transition would wait for it.
            e.preventDefault();
            void submit(new FormData(e.currentTarget));
          }}
        >
          <div className="gx-prompt">
            <textarea
              name="prompt"
              rows={1}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  if (!busy && tool?.available && !short && prompt.trim()) formRef.current?.requestSubmit();
                }
              }}
              placeholder={tool?.available ? tool.placeholder : (tool?.unavailableReason ?? "Pick a tool")}
              maxLength={2000}
              disabled={!tool?.available}
              aria-label="Message BrandGills AI"
            />
            <div className="gx-prompt-bar">
              <div className="gx-tools-pick">
                <button type="button" className="gx-pill tool" onClick={() => setMenuOpen((v) => !v)} aria-expanded={menuOpen}>
                  {tool && <Icon name={TOOL_ICON[tool.id] ?? "ai"} size={13} />}
                  {tool?.title ?? "Tools"}
                  <Icon name="chevronDown" size={12} />
                </button>
                {menuOpen && (
                  <>
                    <button type="button" className="gx-menu-scrim" aria-label="Close tools" onClick={() => setMenuOpen(false)} />
                    <div className="gx-menu" role="menu">
                      {GROUPS.map((g) => {
                        const list = visible.filter((t) => t.group === g);
                        if (list.length === 0) return null;
                        return (
                          <div key={g}>
                            <div className="gx-label">{GROUP_LABEL[g]}</div>
                            {list.map((t) => (
                              <button
                                type="button"
                                role="menuitem"
                                key={t.id}
                                className={`gx-menu-item${t.id === toolId ? " active" : ""}${t.available ? "" : " off"}`}
                                onClick={() => chooseTool(t.id)}
                              >
                                <span className={`gx-tool-ic sm kind-${t.kind}`}>
                                  <Icon name={TOOL_ICON[t.id] ?? "ai"} size={12} />
                                </span>
                                <span className="gx-menu-text">
                                  <b>{t.title}</b>
                                  <small>{t.description}</small>
                                </span>
                                <span className={`gx-price${t.credits === 0 ? " free" : ""}`}>{t.credits === 0 ? "Free" : `${t.credits} cr`}</span>
                              </button>
                            ))}
                          </div>
                        );
                      })}
                    </div>
                  </>
                )}
              </div>
              {tool?.options.includes("platform") && (
                <label className="gx-pill">
                  <Icon name="globe" size={12} />
                  <select key={`p-${tool.id}`} name="platform" defaultValue="Instagram" aria-label="Platform">
                    {AI_PLATFORMS.map((p) => (
                      <option key={p}>{p}</option>
                    ))}
                  </select>
                </label>
              )}
              {tool?.options.includes("tone") && (
                <label className="gx-pill">
                  <Icon name="smile" size={12} />
                  <select key={`t-${tool.id}`} name="tone" defaultValue="Friendly" aria-label="Tone">
                    {AI_TONES.map((t) => (
                      <option key={t}>{t}</option>
                    ))}
                  </select>
                </label>
              )}
              {tool?.options.includes("length") && (
                <label className="gx-pill">
                  <Icon name="list" size={12} />
                  <select key={`l-${tool.id}`} name="length" defaultValue="Medium" aria-label="Length">
                    {AI_LENGTHS.map((l) => (
                      <option key={l}>{l}</option>
                    ))}
                  </select>
                </label>
              )}
              <span className="gx-spacer" />
              {tool && <span className="gx-cost">{isFree ? (freeLeft === null || tool.credits === 0 ? "Free" : "Free · monthly") : `${tool.credits} cr`}</span>}
              {short ? (
                <Link href={walletHref} className="gx-send wide">
                  Buy credits
                </Link>
              ) : (
                <button type="submit" className="gx-send" disabled={busy || !tool?.available || !prompt.trim()} aria-label="Generate">
                  {busy ? <span className="spinner" /> : <Icon name="arrowRight" size={17} />}
                </button>
              )}
            </div>
          </div>
          <div className="gx-composer-foot">BrandGills AI can make mistakes — review before you post. Enter to send · Shift + Enter for a new line.</div>
        </form>
      </main>
    </div>
  );
}

function TurnView({ turn, tool }: { turn: Turn; tool?: StudioTool }) {
  const [copied, setCopied] = useState(false);
  const r = turn.result;
  return (
    <>
      <div className="gx-msg me">
        <div className="gx-bubble">
          {tool && (
            <span className="gx-bubble-tag">
              <Icon name={TOOL_ICON[tool.id] ?? "ai"} size={11} /> {tool.title}
            </span>
          )}
          {turn.prompt}
        </div>
      </div>
      <div className="gx-msg ai">
        <span className="gx-avatar">
          <StudioMark className="gx-mark sm" />
        </span>
        <div className="gx-bubble">
          {turn.pending ? (
            <div className="gx-thinking">
              <span className="gx-dots">
                <i />
                <i />
                <i />
              </span>
              {tool?.kind === "video" ? "Starting your video…" : tool?.kind === "image" ? "Painting your image…" : "Thinking…"}
            </div>
          ) : r?.error ? (
            <div className="gx-error">
              <Icon name="warning" size={14} /> {r.error}
            </div>
          ) : (
            <>
              {r?.text && <div className="gx-text">{r.text}</div>}
              {r?.image && (
                // eslint-disable-next-line @next/next/no-img-element
                <img className="gx-media" src={r.image} alt="AI-generated image" />
              )}
              {r?.video && <video className="gx-media video" src={r.video} controls playsInline />}
              {r?.videoJob && <VideoJobResult jobId={r.videoJob} />}
              {r?.legacyImage && <div className="gx-note">This image was made before the Library existed, so it wasn&apos;t saved.</div>}
              <div className="gx-result-foot">
                <span>{r?.charged ? `${r.charged} credit${r.charged === 1 ? "" : "s"} used` : "No credits used"}</span>
                {r?.text && (
                  <button
                    type="button"
                    className="gx-btn ghost sm"
                    onClick={async () => {
                      if (await copyText(r.text!)) {
                        setCopied(true);
                        setTimeout(() => setCopied(false), 1500);
                      }
                    }}
                  >
                    <Icon name={copied ? "check" : "paperclip"} size={13} /> {copied ? "Copied" : "Copy"}
                  </button>
                )}
                {(r?.image || r?.video) && (
                  <a className="gx-btn ghost sm" href={r.image ?? r.video} download target="_blank" rel="noreferrer">
                    <Icon name="download" size={13} /> Download
                  </a>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </>
  );
}

function VideoJobResult({ jobId }: { jobId: string }) {
  const router = useRouter();
  const status = useVideoJob(jobId);
  useEffect(() => {
    if (status.state !== "running") router.refresh();
  }, [status.state, router]);
  if (status.state === "running") {
    return (
      <div className="gx-rendering">
        <span className="gx-dots">
          <i />
          <i />
          <i />
        </span>
        <div>
          <b>Rendering your video…</b>
          <span>Usually 1–3 minutes. You can leave — it will be in your chats when it&apos;s ready.</span>
        </div>
      </div>
    );
  }
  if (status.state === "failed") {
    return (
      <div className="gx-error">
        <Icon name="warning" size={14} /> {status.error}
      </div>
    );
  }
  return <video className="gx-media video" src={status.video} controls playsInline />;
}

function HistoryRow({ item, tool, active, onOpen }: { item: AiHistoryItem; tool?: StudioTool; active: boolean; onOpen: () => void }) {
  const media = item.status === "success" && isMediaUrl(item.output) ? item.output : null;
  return (
    <button type="button" className={`gx-hrow${active ? " active" : ""}`} onClick={onOpen} title={when(item.created_at)}>
      {media ? (
        <span className="gx-hthumb">
          {isVideoUrl(media) ? (
            <video src={media} muted playsInline preload="metadata" />
          ) : (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={media} alt="" loading="lazy" />
          )}
        </span>
      ) : (
        <span className={`gx-tool-ic sm kind-${tool?.kind ?? "text"}`}>
          <Icon name={TOOL_ICON[tool?.id ?? ""] ?? "ai"} size={12} />
        </span>
      )}
      <span className="gx-hrow-text">
        <b>{item.prompt ?? tool?.title ?? "Generation"}</b>
        <small>
          {tool?.title ?? "AI"}
          {item.status === "pending" ? " · rendering…" : ""}
        </small>
      </span>
      {item.status === "pending" && <span className="gx-live-dot" />}
    </button>
  );
}
