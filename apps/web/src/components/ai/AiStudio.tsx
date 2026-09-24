"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { Icon, type IconName } from "@/components/icons/Icon";
import { generateAi, type AiGenerateState } from "@/lib/actions/ai";
import { AI_LENGTHS, AI_PLATFORMS, AI_TONES, type AiToolGroup } from "@brandgills/shared";
import type { AiAllowance, AiHistoryItem, StudioTool } from "@/lib/ai-studio";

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
const GROUP_LABEL: Record<AiToolGroup, string> = { write: "Write", plan: "Plan", visual: "Visual" };

function relTime(iso: string): string {
  return new Date(iso).toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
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
  const visible = tools.filter((t) => !t.off);
  const [toolId, setToolId] = useState(visible.find((t) => t.available)?.id ?? visible[0]?.id ?? "");
  const tool = visible.find((t) => t.id === toolId);
  const freeLeft = allowance.limit === null ? null : Math.max(0, allowance.limit - allowance.used);
  const anyConnected = visible.some((t) => t.available);

  if (visible.length === 0) {
    return (
      <div className="ais-empty">
        <Icon name="ai" size={26} />
        <h3>No AI tools are available right now</h3>
        <p>BrandGills has turned the AI tools off for your account type.</p>
      </div>
    );
  }

  return (
    <div className="ais">
      <div className="ais-hero">
        <div className="ais-hero-main">
          <span className="ais-hero-icon">
            <Icon name="ai" size={20} />
          </span>
          <div>
            <h2>AI Content Studio</h2>
            <p>Captions, hashtags, posts, scripts and creatives — generated in seconds, ready to edit.</p>
          </div>
        </div>
        <div className="ais-hero-chips">
          <span className="ais-chip">
            <Icon name="target" size={13} /> <b>{credits.toLocaleString("en-IN")}</b> credits
          </span>
          <span className="ais-chip">
            <Icon name="star" size={13} />
            {freeLeft === null ? (
              <>
                <b>Unlimited</b> with your membership
              </>
            ) : (
              <>
                <b>{freeLeft}</b> free generation{freeLeft === 1 ? "" : "s"} left this month
              </>
            )}
          </span>
          <Link href={walletHref} className="btn btn-secondary btn-sm">
            Buy credits
          </Link>
        </div>
      </div>

      {!anyConnected && (
        <div className="alert-banner warning mb-16">
          <Icon name="info" size={15} />
          <span>{visible[0]?.unavailableReason ?? "AI isn't available yet."} You won&apos;t be charged for anything until it&apos;s live.</span>
        </div>
      )}

      <div className="ais-layout">
        <aside className="ais-tools">
          {(["write", "plan", "visual"] as AiToolGroup[]).map((g) => {
            const list = visible.filter((t) => t.group === g);
            if (list.length === 0) return null;
            return (
              <div key={g} className="ais-tool-group">
                <div className="ais-tool-group-label">{GROUP_LABEL[g]}</div>
                {list.map((t) => (
                  <button
                    type="button"
                    key={t.id}
                    className={`ais-tool${t.id === toolId ? " active" : ""}${t.available ? "" : " unavailable"}`}
                    onClick={() => setToolId(t.id)}
                  >
                    <span className="ais-tool-icon">
                      <Icon name={TOOL_ICON[t.id] ?? "ai"} size={15} />
                    </span>
                    <span className="ais-tool-text">
                      <b>{t.title}</b>
                      <span>{t.available ? t.description : "Not connected yet"}</span>
                    </span>
                    <span className={`ais-price${t.credits === 0 ? " free" : ""}`}>{t.credits === 0 ? "Free" : `${t.credits} cr`}</span>
                  </button>
                ))}
              </div>
            );
          })}
        </aside>

        {tool && <ToolWorkspace key={tool.id} tool={tool} freeLeft={freeLeft} credits={credits} walletHref={walletHref} />}
      </div>

      <section className="ais-history">
        <div className="ais-section-head">
          <h3>Recent generations</h3>
          <span>Copy and reuse anything you made before.</span>
        </div>
        {history.length === 0 ? (
          <div className="ais-history-empty">Nothing generated yet — your text results will be saved here.</div>
        ) : (
          <div className="ais-history-grid">
            {history.map((h) => {
              const t = tools.find((x) => h.tool.endsWith(`.${x.id}`));
              return <HistoryCard key={h.id} item={h} title={t?.title ?? h.tool} icon={TOOL_ICON[t?.id ?? ""] ?? "ai"} />;
            })}
          </div>
        )}
      </section>
    </div>
  );
}

function ToolWorkspace({ tool, freeLeft, credits, walletHref }: { tool: StudioTool; freeLeft: number | null; credits: number; walletHref: string }) {
  const [state, formAction, pending] = useActionState<AiGenerateState, FormData>(generateAi.bind(null, tool.id), undefined);
  const [copied, setCopied] = useState(false);
  const isFree = freeLeft === null || freeLeft > 0 || tool.credits === 0;
  const short = !isFree && credits < tool.credits;
  const costLabel = isFree ? (freeLeft === null ? "Free with membership" : tool.credits === 0 ? "Free" : "Free (monthly allowance)") : `${tool.credits} credit${tool.credits === 1 ? "" : "s"}`;

  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard blocked — the text is still selectable.
    }
  }

  return (
    <div className="ais-work">
      <div className="ais-work-head">
        <span className="ais-tool-icon lg">
          <Icon name={TOOL_ICON[tool.id] ?? "ai"} size={18} />
        </span>
        <div>
          <h3>{tool.title}</h3>
          <p>{tool.description}</p>
        </div>
      </div>

      {!tool.available ? (
        <div className="alert-banner warning">
          <Icon name="info" size={15} />
          <span>{tool.unavailableReason} Nothing is charged until it&apos;s live.</span>
        </div>
      ) : (
        <form action={formAction} className="ais-form">
          <div className="field">
            <label htmlFor={`prompt-${tool.id}`}>What do you need?</label>
            <textarea id={`prompt-${tool.id}`} name="prompt" rows={4} placeholder={tool.placeholder} required maxLength={2000} />
          </div>
          {tool.options.length > 0 && (
            <div className="ais-options">
              {tool.options.includes("platform") && (
                <div className="field">
                  <label htmlFor={`platform-${tool.id}`}>Platform</label>
                  <select id={`platform-${tool.id}`} name="platform" defaultValue="Instagram">
                    {AI_PLATFORMS.map((p) => (
                      <option key={p}>{p}</option>
                    ))}
                  </select>
                </div>
              )}
              {tool.options.includes("tone") && (
                <div className="field">
                  <label htmlFor={`tone-${tool.id}`}>Tone</label>
                  <select id={`tone-${tool.id}`} name="tone" defaultValue="Friendly">
                    {AI_TONES.map((t) => (
                      <option key={t}>{t}</option>
                    ))}
                  </select>
                </div>
              )}
              {tool.options.includes("length") && (
                <div className="field">
                  <label htmlFor={`length-${tool.id}`}>Length</label>
                  <select id={`length-${tool.id}`} name="length" defaultValue="Medium">
                    {AI_LENGTHS.map((l) => (
                      <option key={l}>{l}</option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          )}
          <div className="ais-generate-row">
            <span className="ais-cost">
              <Icon name="target" size={13} /> {costLabel}
            </span>
            {short ? (
              <Link href={walletHref} className="btn btn-gold">
                Buy credits to generate
              </Link>
            ) : (
              <button type="submit" className="btn btn-gold" disabled={pending}>
                {pending ? (
                  <>
                    <span className="spinner" /> Generating…
                  </>
                ) : (
                  <>
                    <Icon name="ai" size={15} /> Generate
                  </>
                )}
              </button>
            )}
          </div>
        </form>
      )}

      {state?.error && <div className="auth-error mt-12">{state.error}</div>}

      {(state?.text || state?.image) && (
        <div className="ais-result">
          <div className="ais-result-head">
            <b>Result</b>
            <span>{state.charged ? `${state.charged} credit${state.charged === 1 ? "" : "s"} used` : "No credits used"}</span>
            {state.text && (
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => copy(state.text!)}>
                <Icon name={copied ? "check" : "paperclip"} size={13} /> {copied ? "Copied" : "Copy"}
              </button>
            )}
            {state.image && (
              <a className="btn btn-secondary btn-sm" href={state.image} download={`brandgills-${tool.id}.png`}>
                <Icon name="download" size={13} /> Download
              </a>
            )}
          </div>
          {state.text && <div className="ais-result-text">{state.text}</div>}
          {state.image && (
            // eslint-disable-next-line @next/next/no-img-element
            <img className="ais-result-img" src={state.image} alt="AI-generated image" />
          )}
        </div>
      )}
    </div>
  );
}

function HistoryCard({ item, title, icon }: { item: AiHistoryItem; title: string; icon: IconName }) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const isText = !!item.output && item.output !== "[image]";
  return (
    <div className={`ais-hcard${open ? " open" : ""}`}>
      <button type="button" className="ais-hcard-head" onClick={() => isText && setOpen((v) => !v)}>
        <span className="ais-tool-icon">
          <Icon name={icon} size={14} />
        </span>
        <span className="ais-hcard-text">
          <b>{title}</b>
          <span>{item.prompt ?? "—"}</span>
        </span>
        <span className="ais-hcard-meta">
          {relTime(item.created_at)}
          <small>{item.credits_used ? `${item.credits_used} cr` : "free"}</small>
        </span>
      </button>
      {open && isText && (
        <div className="ais-hcard-body">
          <div className="ais-result-text">{item.output}</div>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(item.output ?? "");
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              } catch {
                // ignore
              }
            }}
          >
            <Icon name={copied ? "check" : "paperclip"} size={13} /> {copied ? "Copied" : "Copy"}
          </button>
        </div>
      )}
      {!isText && item.output === "[image]" && <div className="ais-hcard-note">Image — download it right after generating; images aren&apos;t stored.</div>}
    </div>
  );
}
