"use client";

// AI Media Studio: create videos and images with the real AI Content Studio tools
// ("video", "image", "poster" — lib/actions/ai.ts generateAi). Same charging as
// AI Tools: the free monthly allowance first, then each tool's price in credits,
// refunded if the provider fails. Style, camera, aspect and length are sent as
// part of the prompt (the providers take a text brief only). Results land in the
// same Library (ai_usage_logs) as everything else made in the studio.

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Icon, type IconName } from "@/components/icons/Icon";
import { checkAiVideo, generateAi, hideAiHistory, type AiGenerateState } from "@/lib/actions/ai";
import type { AiAllowance, AiHistoryItem, StudioTool } from "@/lib/ai-studio";
import { MediaViewer, type ViewerItem } from "@/components/ai/MediaViewer";
import { MicButton } from "@/components/ai/MicButton";

export type MediaMode = "video" | "image";
type Mode = MediaMode;
type Filter = "all" | Mode;

interface Asset {
  /** ai_usage_logs id (or a temporary id while the request is in flight). */
  id: string;
  kind: Mode;
  toolId: string;
  prompt: string;
  /** Image / video address once ready. */
  src?: string;
  /** Video still rendering: poll checkAiVideo with this id. */
  job?: string;
  /** Request sent, waiting for the answer. */
  busy?: boolean;
  error?: string;
  at: string;
}

const CAMERA = ["Static", "Push in", "Pan", "Orbit", "Handheld", "Drone"];
const VSTYLES: { id: string; label: string; art: [string, string, string] }[] = [
  { id: "cine", label: "Cinematic", art: ["#0d1b2a", "#415a77", "#e0b46a"] },
  { id: "product", label: "Product ad", art: ["#1b1b1f", "#5a4632", "#f1d7a8"] },
  { id: "ugc", label: "UGC / Reel", art: ["#2a1530", "#8a3a6b", "#f4a6c1"] },
  { id: "anime", label: "Anime", art: ["#0f2b3d", "#2f7fa6", "#ffd27f"] },
  { id: "food", label: "Food close-up", art: ["#2b120a", "#a3471f", "#ffcf8a"] },
  { id: "minimal", label: "Clean minimal", art: ["#161618", "#3c3c40", "#d8d8d2"] },
];
const ISTYLES: { id: string; label: string; art: [string, string, string] }[] = [
  { id: "photo", label: "Photoreal", art: ["#1d2a1f", "#55704f", "#e6d3a3"] },
  { id: "product", label: "Product shot", art: ["#1b1b1f", "#5a4632", "#f1d7a8"] },
  { id: "illus", label: "Illustration", art: ["#2b1640", "#7b4bb5", "#ffc6a8"] },
  { id: "3d", label: "3D render", art: ["#0f2b3d", "#2f7fa6", "#bfe6ff"] },
  { id: "poster", label: "Poster", art: ["#3b0f0f", "#b13a2c", "#f2a08f"] },
  { id: "flat", label: "Flat lay", art: ["#2e2a24", "#8b7a5e", "#f3ead8"] },
];
const VIDEO_RATIOS = ["9:16", "16:9"];
const IMAGE_RATIOS = ["1:1", "4:5", "9:16", "16:9"];
const DURATIONS = [5, 8, 10];
const MAX_COUNT: Record<Mode, number> = { video: 2, image: 4 };
const IDEAS: Record<Mode, string[]> = {
  video: [
    "Slow push-in on a latte as steam rises, morning window light, cafe bokeh",
    "Barista pours latte art, quick cuts, upbeat, space for text at the top",
    "Golden hour street scene, camera moves towards our store sign",
  ],
  image: [
    "Iced latte on a marble table, morning sun, soft shadows, top-down",
    "Weekend offer poster: 50% off the second coffee, warm brown and gold",
    "Flat lay of croissant, coffee beans and a branded cup on linen",
  ],
};
const VIDEO_POLL_MS = 6000;

const gradient = (a: [string, string, string]) => `linear-gradient(135deg, ${a[0]}, ${a[1]} 60%, ${a[2]})`;
const toolIdOf = (tool: string) => tool.split(".").pop() ?? tool;
const isVideoUrl = (v?: string) => !!v && /\.mp4(\?|$)|^data:video\//i.test(v);
const ago = (iso: string) => {
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (m < 1) return "Just now";
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  return h < 24 ? `${h} h ago` : new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
};
const dayGroup = (iso: string) => {
  const d = new Date(iso);
  if (d.toDateString() === new Date().toDateString()) return "Today";
  return Date.now() - d.getTime() < 7 * 864e5 ? "This week" : "Earlier";
};

function fromHistory(h: AiHistoryItem, kindOf: (toolId: string) => Mode | null): Asset | null {
  const toolId = toolIdOf(h.tool);
  const kind = kindOf(toolId);
  if (!kind) return null;
  // A pending video row carries the provider's job, not a playable link yet.
  if (h.status === "pending") return { id: h.id, kind, toolId, prompt: h.prompt ?? "", job: h.id, at: h.created_at };
  return { id: h.id, kind, toolId, prompt: h.prompt ?? "", src: h.output ?? undefined, at: h.created_at };
}

const kindOf = (id: string): Mode | null => (id === "video" ? "video" : id === "image" || id === "poster" ? "image" : null);

export function MediaStudio({
  brandName,
  credits: initialCredits,
  initialMode = "video",
  tools,
  history,
  allowance,
  walletHref,
}: {
  brandName: string;
  credits: number;
  initialMode?: MediaMode;
  /** The studio's tools for this member (only the visual ones are used here). */
  tools: StudioTool[];
  history: AiHistoryItem[];
  allowance: AiAllowance;
  walletHref: string;
}) {
  const router = useRouter();
  const byId = (id: string) => tools.find((t) => t.id === id && !t.off);
  const videoTool = byId("video");
  const imageTools = ["image", "poster"].map(byId).filter((t): t is StudioTool => !!t);

  const [mode, setModeState] = useState<Mode>(initialMode);
  const [imgToolId, setImgToolId] = useState(imageTools[0]?.id ?? "image");
  const [menuOpen, setMenuOpen] = useState(false);
  const [prompt, setPrompt] = useState("");
  const [enhance, setEnhance] = useState(true);
  const [camera, setCamera] = useState("Push in");
  const [vstyle, setVstyle] = useState("cine");
  const [istyle, setIstyle] = useState("photo");
  const [vRatio, setVRatio] = useState("9:16");
  const [iRatio, setIRatio] = useState("1:1");
  const [dur, setDur] = useState(8);
  const [counts, setCounts] = useState<Record<Mode, number>>({ video: 1, image: 1 });
  const [assets, setAssets] = useState<Asset[]>(() => history.map((h) => fromHistory(h, kindOf)).filter((a): a is Asset => !!a));
  const [filter, setFilter] = useState<Filter>("all");
  const [q, setQ] = useState("");
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [credits, setCredits] = useState(initialCredits);
  const [freeLeft, setFreeLeft] = useState<number | null>(allowance.limit === null ? null : Math.max(0, allowance.limit - allowance.used));
  const [toast, setToast] = useState<string | null>(null);
  const polling = useRef(new Set<string>());

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 3200);
    return () => window.clearTimeout(t);
  }, [toast]);

  // Keeps ?mode= in the address so a refresh (or a link from AI home) opens the same mode.
  function setMode(m: Mode) {
    setModeState(m);
    setMenuOpen(false);
    const url = new URL(window.location.href);
    url.searchParams.set("mode", m);
    window.history.replaceState(null, "", url);
  }

  const tool = mode === "video" ? videoTool : byId(imgToolId);
  const n = counts[mode];
  const freeNow = freeLeft === null ? n : Math.min(n, freeLeft);
  const cost = tool ? (n - freeNow) * tool.credits : 0;
  const styleArt = (mode === "image" ? ISTYLES.find((s) => s.id === istyle)! : VSTYLES.find((s) => s.id === vstyle)!).art;
  const busyCount = assets.filter((a) => a.busy || a.job).length;
  const blocked = !tool
    ? "This tool is switched off for your account."
    : !tool.available
      ? (tool.unavailableReason ?? "This tool isn't available right now.")
      : cost > credits
        ? `You need ${cost} credits for this.`
        : null;
  const canGo = !blocked && prompt.trim().length >= 3;

  // The brief the provider gets: the user's words plus the picked style and framing.
  function brief() {
    const p = prompt.trim().replace(/\.$/, "");
    if (mode === "video") {
      const style = VSTYLES.find((s) => s.id === vstyle)!.label;
      const extra = enhance ? ", soft natural light, shallow depth of field" : "";
      return `${p}. Style: ${style.toLowerCase()}${extra}. Camera: ${camera.toLowerCase()}. Aspect ratio ${vRatio}, about ${dur} seconds.`;
    }
    const style = ISTYLES.find((s) => s.id === istyle)!.label;
    const extra = enhance ? ", balanced composition, soft studio light, crisp detail" : "";
    return `${p}. Style: ${style.toLowerCase()}${extra}. Aspect ratio ${iRatio}.`;
  }

  // Video jobs: ask the server every few seconds until the clip is ready or failed.
  useEffect(() => {
    assets
      .filter((a) => a.job && !polling.current.has(a.job))
      .forEach((a) => {
        const id = a.job!;
        polling.current.add(id);
        const tick = async () => {
          const st = await checkAiVideo(id).catch(() => ({ state: "running" as const }));
          if (st.state === "running") return void window.setTimeout(tick, VIDEO_POLL_MS);
          polling.current.delete(id);
          setAssets((l) => l.map((x) => (x.job === id ? { ...x, job: undefined, src: st.state === "done" ? st.video : undefined, error: st.state === "failed" ? st.error : undefined } : x)));
          if (st.state === "failed") setToast(`Video failed: ${st.error}`);
          else router.refresh();
        };
        window.setTimeout(tick, VIDEO_POLL_MS);
      });
  }, [assets, router]);

  async function generate(again?: { text: string; toolId: string; kind: Mode }) {
    const useTool = again ? byId(again.toolId) : tool;
    if (again) {
      if (!useTool) return setToast("This tool is switched off for your account.");
      if (!useTool.available) return setToast(useTool.unavailableReason ?? "This tool isn't available right now.");
      const due = freeLeft === null || freeLeft > 0 ? 0 : useTool.credits;
      if (due > credits) return setToast(`You need ${due} credits for this.`);
    } else if (!canGo) return;
    if (!useTool) return;
    const text = again?.text ?? brief();
    const kindNow = again?.kind ?? mode;
    const temp: Asset[] = Array.from({ length: again ? 1 : n }, (_, i) => ({ id: `tmp-${Date.now()}-${i}`, kind: kindNow, toolId: useTool.id, prompt: text, busy: true, at: new Date().toISOString() }));
    setAssets((l) => [...temp, ...l]);
    setFilter("all");
    // One request per result, one after another, so the allowance and credits are counted right.
    for (const t of temp) {
      const fd = new FormData();
      fd.set("prompt", text);
      const res: AiGenerateState = await generateAi(useTool.id, undefined, fd).catch(() => ({ error: "Couldn't reach the server. Please try again." }));
      if (!res || res.error) {
        setAssets((l) => l.filter((x) => !temp.some((tt) => tt.id === x.id && x.busy)));
        setToast(res?.error ?? "Something went wrong. Please try again.");
        break;
      }
      if (res.charged) setCredits((c) => c - (res.charged ?? 0));
      if (res.freeLeft !== undefined) setFreeLeft(res.freeLeft);
      setAssets((l) => l.map((x) => (x.id !== t.id ? x : res.videoJob ? { ...x, id: res.videoJob, busy: false, job: res.videoJob } : { ...x, id: res.logId ?? x.id, busy: false, src: res.image })));
    }
    router.refresh();
  }

  async function remove(a: Asset) {
    if (a.id.startsWith("tmp-")) return;
    const prev = assets;
    setAssets((l) => l.filter((x) => x.id !== a.id));
    const res = await hideAiHistory(a.id);
    if ("error" in res) {
      setAssets(prev);
      setToast(res.error);
    }
  }

  const shown = useMemo(
    () => assets.filter((a) => (filter === "all" || a.kind === filter) && (!q.trim() || a.prompt.toLowerCase().includes(q.trim().toLowerCase()))),
    [assets, filter, q],
  );
  const groups = useMemo(() => {
    const g: Record<string, Asset[]> = {};
    shown.forEach((a) => (g[dayGroup(a.at)] ??= []).push(a));
    return Object.entries(g);
  }, [shown]);

  // What the viewer can browse: everything ready in the current Library view, in order.
  const viewItems: ViewerItem[] = useMemo(
    () =>
      groups
        .flatMap(([, list]) => list)
        .filter((a) => a.src && !a.busy && !a.job)
        .map((a) => {
          const t = tools.find((x) => x.id === a.toolId);
          return { id: a.id, kind: a.kind, src: a.src!, prompt: a.prompt, at: a.at, toolTitle: t?.title ?? (a.kind === "video" ? "AI video" : "AI image"), cost: freeLeft === null || freeLeft > 0 ? 0 : (t?.credits ?? 0) };
        }),
    [groups, tools, freeLeft],
  );
  const viewIndex = previewId ? viewItems.findIndex((v) => v.id === previewId) : -1;

  const modelList = mode === "video" ? (videoTool ? [videoTool] : []) : imageTools;
  const isVideo = mode === "video";

  return (
    <div className="ms">
      {/* ============ LEFT: composer ============ */}
      <aside className="ms-panel">
        <div className="ms-seg" role="tablist">
          {(
            [
              ["video", "Video", "video"],
              ["image", "Image", "image"],
            ] as [Mode, string, IconName][]
          ).map(([m, l, i]) => (
            <button key={m} type="button" role="tab" aria-selected={mode === m} className={mode === m ? "on" : ""} onClick={() => setMode(m)}>
              <Icon name={i} size={15} /> {l}
            </button>
          ))}
        </div>

        <div className="ms-model-wrap">
          <button type="button" className="ms-model" onClick={() => modelList.length > 1 && setMenuOpen((o) => !o)} aria-expanded={menuOpen}>
            <span className="ms-model-art" style={{ background: gradient(styleArt) }}>
              <Icon name={isVideo ? "play" : "image"} size={16} />
            </span>
            <span className="ms-model-tx">
              <b>
                {isVideo ? "Create video" : "Create image"} {tool && <em>{tool.credits === 0 ? "Free" : `${tool.credits} cr each`}</em>}
              </b>
              <small>{tool ? `${tool.title} · ${tool.description}` : "Not available on your plan"}</small>
            </span>
            {modelList.length > 1 && <Icon name={menuOpen ? "chevronUp" : "chevronDown"} size={16} />}
          </button>
          {menuOpen && (
            <div className="ms-menu">
              {modelList.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  className={m.id === tool?.id ? "on" : ""}
                  onClick={() => {
                    setImgToolId(m.id);
                    setMenuOpen(false);
                  }}
                >
                  <span>
                    <b>{m.title}</b>
                    <small>{m.description}</small>
                  </span>
                  <span className="ms-cr">{m.credits === 0 ? "Free" : `${m.credits} cr`}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="ms-scroll">
          <div className="ms-prompt">
            <textarea
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) void generate();
              }}
              maxLength={1700}
              placeholder={tool?.placeholder ?? (isVideo ? "Describe the video" : "Describe the image")}
            />
            <div className="ms-prompt-bar">
              <MicButton value={prompt} onChange={setPrompt} onNotice={setToast} maxLength={1700} />
              <button type="button" className="ms-icon-btn" title="Surprise me" onClick={() => setPrompt(IDEAS[mode][Math.floor(Math.random() * IDEAS[mode].length)])}>
                <Icon name="refresh" size={15} />
              </button>
              <button type="button" className="ms-icon-btn" title="Clear" onClick={() => setPrompt("")} disabled={!prompt}>
                <Icon name="trash" size={15} />
              </button>
              <span className="ms-count">{prompt.length}</span>
              <label className="ms-switch" title={isVideo ? "Adds light and depth-of-field details to your prompt" : "Adds composition, light and detail to your prompt"}>
                <span>
                  <Icon name="ai" size={13} /> Smart enhance
                </span>
                <input type="checkbox" checked={enhance} onChange={(e) => setEnhance(e.target.checked)} />
                <i />
              </label>
            </div>
          </div>

          <div className="ms-ideas">
            <span className="ms-label">
              <Icon name="ai" size={12} /> Ideas for {brandName}
            </span>
            {IDEAS[mode].map((i) => (
              <button key={i} type="button" onClick={() => setPrompt(i)}>
                {i}
              </button>
            ))}
          </div>

          <div className="ms-field">
            <span className="ms-label">Style</span>
            <div className="ms-styles">
              {(isVideo ? VSTYLES : ISTYLES).map((s) => {
                const on = (isVideo ? vstyle : istyle) === s.id;
                return (
                  <button key={s.id} type="button" className={on ? "on" : ""} onClick={() => (isVideo ? setVstyle(s.id) : setIstyle(s.id))}>
                    <span style={{ background: gradient(s.art) }} />
                    <b>{s.label}</b>
                  </button>
                );
              })}
            </div>
          </div>

          {isVideo && (
            <div className="ms-field">
              <span className="ms-label">Camera motion</span>
              <div className="ms-chips">
                {CAMERA.map((c) => (
                  <button key={c} type="button" className={camera === c ? "on" : ""} onClick={() => setCamera(c)}>
                    {c}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className={isVideo ? "ms-row2" : undefined}>
            <div className="ms-field">
              <span className="ms-label">Aspect</span>
              <div className="ms-ratios">
                {(isVideo ? VIDEO_RATIOS : IMAGE_RATIOS).map((r) => {
                  const [w, h] = r.split(":").map(Number);
                  const on = (isVideo ? vRatio : iRatio) === r;
                  return (
                    <button key={r} type="button" className={on ? "on" : ""} onClick={() => (isVideo ? setVRatio(r) : setIRatio(r))} title={r}>
                      <i style={{ width: `${(w / Math.max(w, h)) * 16}px`, height: `${(h / Math.max(w, h)) * 16}px` }} />
                      {r}
                    </button>
                  );
                })}
              </div>
            </div>
            {isVideo && (
              <div className="ms-field">
                <span className="ms-label">Length</span>
                <div className="ms-chips">
                  {DURATIONS.map((d) => (
                    <button key={d} type="button" className={dur === d ? "on" : ""} onClick={() => setDur(d)}>
                      {d}s
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="ms-go">
          <div className="ms-stepper" aria-label={isVideo ? "Number of videos" : "Number of images"}>
            <button type="button" onClick={() => setCounts((c) => ({ ...c, [mode]: Math.max(1, c[mode] - 1) }))} disabled={n <= 1} aria-label="Fewer">
              <Icon name="minus" size={14} />
            </button>
            <span>
              <b>{n}</b>/{MAX_COUNT[mode]}
            </span>
            <button type="button" onClick={() => setCounts((c) => ({ ...c, [mode]: Math.min(MAX_COUNT[mode], c[mode] + 1) }))} disabled={n >= MAX_COUNT[mode]} aria-label="More">
              <Icon name="plus" size={14} />
            </button>
          </div>
          <button type="button" className="ms-generate" disabled={!canGo} onClick={() => void generate()}>
            <span>Generate</span>
            <span className="ms-cost">
              {cost === 0 ? (
                "Free"
              ) : (
                <>
                  <Icon name="coin" size={13} /> {cost}
                </>
              )}
            </span>
          </button>
        </div>
        <p className="ms-foot">
          {blocked ? (
            <>
              {blocked}
              {cost > credits && (
                <>
                  {" "}
                  <a href={walletHref}>Top up</a>
                </>
              )}
            </>
          ) : (
            `${credits.toLocaleString("en-IN")} credits · ${freeLeft === null ? "unlimited AI uses on your plan" : `${freeLeft} free ${freeLeft === 1 ? "use" : "uses"} left this month`} · Ctrl + Enter`
          )}
        </p>
      </aside>

      {/* ============ RIGHT: library ============ */}
      <section className="ms-lib">
        <div className="ms-lib-head">
          <div className="ms-tabs">
            {(
              [
                ["all", "All"],
                ["video", "Videos"],
                ["image", "Images"],
              ] as [Filter, string][]
            ).map(([k, l]) => (
              <button key={k} type="button" className={filter === k ? "on" : ""} onClick={() => setFilter(k)}>
                {l}
                <small>{k === "all" ? assets.length : assets.filter((a) => a.kind === k).length}</small>
              </button>
            ))}
          </div>
          <label className="ms-search">
            <Icon name="search" size={15} />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search your creations" />
          </label>
        </div>

        {busyCount > 0 && (
          <div className="ms-queue">
            <span className="ms-pulse" /> Creating {busyCount} {busyCount === 1 ? "item" : "items"}… videos can take a few minutes; you can keep working.
          </div>
        )}

        <div className="ms-lib-body">
          {groups.length === 0 && (
            <div className="ms-empty">
              <Icon name={filter === "image" ? "image" : "video"} size={22} />
              <b>{q ? "No matches" : "Nothing here yet"}</b>
              <small>{q ? "Try other words." : "What you create on the left shows up here."}</small>
            </div>
          )}
          {groups.map(([when, list]) => (
            <div key={when} className="ms-group">
              <h3>{when}</h3>
              <div className="ms-grid">
                {list.map((a) => (
                  <Card
                    key={a.id}
                    a={a}
                    art={a.kind === "video" ? VSTYLES[0].art : ISTYLES[0].art}
                    onOpen={() => setPreviewId(a.id)}
                    onRemix={() => {
                      setMode(a.kind);
                      if (a.kind === "image") setImgToolId(a.toolId);
                      setPrompt(a.prompt);
                      setToast("Prompt loaded. Tweak it and generate again.");
                    }}
                    onDelete={() => void remove(a)}
                  />
                ))}
              </div>
            </div>
          ))}
        </div>
      </section>

      {viewIndex >= 0 && (
        <MediaViewer
          items={viewItems}
          index={viewIndex}
          onIndex={(i) => setPreviewId(viewItems[i]?.id ?? null)}
          onClose={() => setPreviewId(null)}
          onToast={setToast}
          onRemix={(v) => {
            setPreviewId(null);
            const a = assets.find((x) => x.id === v.id);
            setMode(v.kind);
            if (a && v.kind === "image") setImgToolId(a.toolId);
            setPrompt(v.prompt.split(/\.\s*Style:/i)[0].trim() || v.prompt);
            setToast("Prompt loaded on the left. Edit it and generate.");
          }}
          onVariation={(v) => {
            const a = assets.find((x) => x.id === v.id);
            if (!a) return;
            setPreviewId(null);
            setToast("Making a variation…");
            void generate({ text: a.prompt, toolId: a.toolId, kind: a.kind });
          }}
          onDelete={(v) => {
            const a = assets.find((x) => x.id === v.id);
            const next = viewItems[viewIndex + 1] ?? viewItems[viewIndex - 1];
            setPreviewId(next && next.id !== v.id ? next.id : null);
            if (a) void remove(a);
            setToast("Removed from your Library.");
          }}
        />
      )}

      {toast && <div className="ms-toast">{toast}</div>}
    </div>
  );
}

function Card({ a, art, onOpen, onRemix, onDelete }: { a: Asset; art: [string, string, string]; onOpen: () => void; onRemix: () => void; onDelete: () => void }) {
  const working = a.busy || !!a.job;
  return (
    <article className={`ms-card ${a.kind}${working ? " busy" : ""}`}>
      <button type="button" className="ms-thumb" style={{ background: gradient(art) }} onClick={a.src ? onOpen : undefined} disabled={!a.src} aria-label={a.kind === "image" ? "Open image" : "Play video"}>
        {a.src &&
          (a.kind === "video" || isVideoUrl(a.src) ? (
            <video className="ms-media" src={a.src} muted playsInline preload="metadata" />
          ) : (
            // eslint-disable-next-line @next/next/no-img-element
            <img className="ms-media" src={a.src} alt="" loading="lazy" />
          ))}
        {working ? (
          <span className="ms-render">
            <span className="ms-shimmer" />
            <b>{a.kind === "video" ? "Rendering" : "Creating"}</b>
            <small>{a.kind === "video" ? "Usually 1–3 minutes" : "A few seconds"}</small>
            <span className="ms-bar indeterminate">
              <i />
            </span>
          </span>
        ) : a.src ? (
          <span className="ms-hover-play">
            <Icon name={a.kind === "image" ? "zoomIn" : "play"} size={20} />
          </span>
        ) : (
          <span className="ms-render">
            <b>Failed</b>
            <small>{a.error ?? "Credits were refunded."}</small>
          </span>
        )}
        <span className="ms-dur">
          <Icon name={a.kind === "video" ? "video" : "image"} size={11} /> {a.kind === "video" ? "Video" : "Image"}
        </span>
      </button>
      <div className="ms-card-bd">
        <span className="ms-card-tx">
          <b title={a.prompt}>{a.prompt || "Untitled"}</b>
          <small>{ago(a.at)}</small>
        </span>
        {!working && (
          <span className="ms-card-act">
            <button type="button" className="ms-icon-btn" onClick={onRemix} aria-label="Remix" title="Remix: reuse this prompt">
              <Icon name="refresh" size={14} />
            </button>
            <button type="button" className="ms-icon-btn" onClick={onDelete} aria-label="Delete" title="Remove from Library">
              <Icon name="trash" size={14} />
            </button>
          </span>
        )}
      </div>
    </article>
  );
}
