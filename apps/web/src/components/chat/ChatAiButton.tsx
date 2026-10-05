"use client";

import { useEffect, useRef, useState, useTransition, type KeyboardEvent } from "react";
import { Icon } from "@/components/icons/Icon";
import { aiAssist, type AiAssistMode } from "@/lib/actions/ai-assist";

// AI help in the chat composer: suggests a reply from the recent conversation
// when the box is empty, or reworks what's typed. The suggestion is only
// previewed — "Use" puts it in the message box, nothing is sent on its own.

const REWORK: { mode: AiAssistMode; label: string }[] = [
  { mode: "improve", label: "Improve" },
  { mode: "professional", label: "Professional" },
  { mode: "friendly", label: "Friendly" },
  { mode: "shorten", label: "Shorter" },
  { mode: "grammar", label: "Fix grammar" },
];

export function ChatAiButton({
  message,
  onUse,
  partnerName,
  conversation,
}: {
  /** What's currently typed in the composer. */
  message: string;
  onUse: (text: string) => void;
  partnerName: string;
  /** Recent messages, oldest first, as "Name: text" lines. */
  conversation: string;
}) {
  const [open, setOpen] = useState(false);
  const [ask, setAsk] = useState("");
  const [result, setResult] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [last, setLast] = useState<{ mode: AiAssistMode; ask: string } | null>(null);
  const [pending, start] = useTransition();
  const rootRef = useRef<HTMLDivElement>(null);
  const hasText = !!message.trim();

  useEffect(() => {
    if (!open) return;
    function onClickOutside(e: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    }
    function onKey(e: globalThis.KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onClickOutside);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onClickOutside);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const toggle = () => {
    setOpen((o) => !o);
    setResult(null);
    setError(null);
  };

  const run = (mode: AiAssistMode, instruction: string) => {
    setError(null);
    setLast({ mode, ask: instruction });
    start(async () => {
      const res = await aiAssist({
        mode,
        instruction,
        field: `Chat message to ${partnerName} about a brand–creator collaboration (short, conversational; no greeting line or signature unless asked)`,
        current: message,
        context: conversation ? `Recent conversation (oldest first):\n${conversation}` : undefined,
        maxLength: 2000,
      });
      if ("error" in res) setError(res.error);
      else setResult(res.text);
    });
  };

  const onAskKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      if (!pending) run(hasText ? "improve" : "write", ask);
    }
  };

  return (
    <div className="chat-ai" ref={rootRef}>
      <button
        type="button"
        className={`icon-btn chat-quick-action chat-ai-trigger${open ? " is-open" : ""}`}
        style={{ width: 32, height: 32 }}
        title="Write with AI"
        aria-label="Write with AI"
        aria-expanded={open}
        onClick={toggle}
      >
        <Icon name="ai" size={15} />
      </button>

      {open && (
        <div className="chat-ai-popover" role="dialog" aria-label="AI writing help">
          <div className="chat-ai-head">
            <Icon name="ai" size={13} /> {hasText ? "Rework your message" : `Suggest a reply to ${partnerName}`}
          </div>

          {result === null ? (
            <>
              <div className="chat-ai-ask">
                <input
                  type="text"
                  value={ask}
                  onChange={(e) => setAsk(e.target.value)}
                  onKeyDown={onAskKey}
                  maxLength={500}
                  disabled={pending}
                  placeholder={hasText ? "How should it change? e.g. more confident" : "What do you want to say? (optional)"}
                  autoFocus
                />
              </div>
              <div className="chat-ai-chips">
                {hasText ? (
                  REWORK.map((r) => (
                    <button type="button" key={r.mode} disabled={pending} onClick={() => run(r.mode, ask)}>
                      {r.label}
                    </button>
                  ))
                ) : (
                  <button type="button" className="is-primary" disabled={pending} onClick={() => run("write", ask)}>
                    <Icon name="ai" size={12} /> Suggest a reply
                  </button>
                )}
              </div>
              {pending && <div className="chat-ai-status">AI is writing…</div>}
            </>
          ) : (
            <>
              <div className="chat-ai-result">{result}</div>
              <div className="chat-ai-chips">
                <button
                  type="button"
                  className="is-primary"
                  disabled={pending}
                  onClick={() => {
                    onUse(result);
                    setOpen(false);
                    setResult(null);
                    setAsk("");
                  }}
                >
                  Use
                </button>
                <button type="button" disabled={pending} onClick={() => last && run(last.mode, last.ask)}>
                  {pending ? "Retrying…" : "↻ Try again"}
                </button>
                <button type="button" disabled={pending} onClick={() => setResult(null)}>
                  Back
                </button>
              </div>
            </>
          )}
          {error && <div className="chat-ai-error">{error}</div>}
          <div className="chat-ai-note">AI can make mistakes — review before sending.</div>
        </div>
      )}
    </div>
  );
}
