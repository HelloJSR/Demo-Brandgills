"use client";

import { useAiTools } from "./useAiTools";
import { useEffect, useRef, useState, useTransition, type KeyboardEvent, type Ref, type TextareaHTMLAttributes } from "react";
import { aiAssist, type AiAssistMode } from "@/lib/actions/ai-assist";
import { FieldSuggest, type FieldSuggestKind } from "@/components/ui/FieldSuggest";

// Drop-in <textarea> with a Gmail-style "Help me write" bar. Works with
// controlled and uncontrolled textareas alike: the result is written through
// the native value setter + an input event, so React's onChange still fires.
// The field's label, placeholder and the rest of its form are sent along as
// context, so most call sites need nothing beyond the tag rename.

type Props = TextareaHTMLAttributes<HTMLTextAreaElement> & {
  ref?: Ref<HTMLTextAreaElement>;
  /** Extra context for the AI (e.g. the campaign being applied to). */
  aiContext?: string;
  /** Label to use when the textarea has no <label> or nearby heading. */
  aiLabel?: string;
  /** Ready lines to suggest while typing (lib/suggest/phrases.ts). */
  suggest?: FieldSuggestKind;
};

const QUICK: { mode: AiAssistMode; label: string }[] = [
  { mode: "improve", label: "Improve" },
  { mode: "shorten", label: "Shorten" },
  { mode: "expand", label: "Elaborate" },
  { mode: "professional", label: "Professional" },
  { mode: "friendly", label: "Friendly" },
  { mode: "grammar", label: "Fix grammar" },
];

const text = (el: Element | null | undefined) => el?.textContent?.replace(/\s+/g, " ").replace(/\*$/, "").trim() || "";

function fieldLabel(el: HTMLTextAreaElement, fallback?: string): string {
  return (
    text(el.labels?.[0]) ||
    text(el.closest(".field")?.querySelector("label")) ||
    text(el.closest("section, .agr-section-body, .card, fieldset")?.querySelector("h1, h2, h3, h4, legend, label")) ||
    fallback ||
    el.name.replace(/_/g, " ")
  );
}

// Page heading + the other filled-in fields of the same form, so "write a
// campaign brief" knows the campaign title, category, budget, etc.
function pageContext(el: HTMLTextAreaElement, extra?: string): string {
  const lines: string[] = [];
  const h1 = text(document.querySelector("main h1, h1"));
  if (h1) lines.push(`Page: ${h1}`);
  if (extra) lines.push(extra);
  const form = el.form ?? el.closest("form");
  if (form) {
    for (const f of Array.from(form.elements) as (HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement)[]) {
      if (f === el || !("value" in f) || !f.value?.trim() || !f.name) continue;
      if (f instanceof HTMLInputElement && !["text", "number", "url", "date", "search", ""].includes(f.type)) continue;
      if (f instanceof HTMLInputElement && f.type === "hidden") continue;
      const value = f instanceof HTMLSelectElement ? text(f.selectedOptions[0]) || f.value : f.value;
      const label = (f.labels && text(f.labels[0])) || f.name.replace(/_/g, " ");
      lines.push(`${label}: ${value.trim().slice(0, 300)}`);
    }
  }
  return lines.join("\n").slice(0, 2000);
}

function setNativeValue(el: HTMLTextAreaElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set;
  setter?.call(el, el.maxLength > 0 ? value.slice(0, el.maxLength) : value);
  el.dispatchEvent(new Event("input", { bubbles: true }));
}

export function AiTextarea({ ref, aiContext, aiLabel, suggest, className, ...props }: Props) {
  const inner = useRef<HTMLTextAreaElement>(null);
  const prompt = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [hasText, setHasText] = useState(false);
  const [instruction, setInstruction] = useState("");
  const [result, setResult] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [last, setLast] = useState<{ mode: AiAssistMode; instruction: string } | null>(null);
  const [pending, start] = useTransition();
  // Not launched for users yet (lib/ai-launch.ts): a plain text box.
  const aiOn = useAiTools();

  const setRef = (el: HTMLTextAreaElement | null) => {
    inner.current = el;
    if (typeof ref === "function") ref(el);
    else if (ref) ref.current = el;
  };

  useEffect(() => {
    if (open) prompt.current?.focus();
  }, [open]);

  const toggle = () => {
    setHasText(!!inner.current?.value.trim());
    setError(null);
    setOpen((o) => !o);
  };

  const run = (mode: AiAssistMode, ask = instruction) => {
    const el = inner.current;
    if (!el) return;
    setError(null);
    setLast({ mode, instruction: ask });
    start(async () => {
      const res = await aiAssist({
        mode,
        instruction: ask,
        field: fieldLabel(el, aiLabel),
        hint: el.placeholder,
        current: el.value,
        context: pageContext(el, aiContext),
        maxLength: el.maxLength > 0 ? el.maxLength : undefined,
      });
      if ("error" in res) setError(res.error);
      else setResult(res.text);
    });
  };

  // Free-typed request: rework the existing text if there is any, else write.
  const submit = () => run(inner.current?.value.trim() ? "improve" : "write");

  const accept = () => {
    if (inner.current && result !== null) {
      setNativeValue(inner.current, result);
      inner.current.focus();
    }
    close();
  };

  const close = () => {
    setOpen(false);
    setResult(null);
    setError(null);
    setInstruction("");
  };

  const onPromptKey = (e: KeyboardEvent<HTMLInputElement>) => {
    // Enter must not submit the surrounding form.
    if (e.key === "Enter") {
      e.preventDefault();
      if (!pending) submit();
    } else if (e.key === "Escape") {
      e.preventDefault();
      close();
    }
  };

  const disabled = props.disabled || props.readOnly || !aiOn;

  return (
    <div className={`ai-ta${open ? " is-open" : ""}`}>
      <textarea ref={setRef} className={className} {...props} />
      {suggest && <FieldSuggest kind={suggest} />}
      {!disabled && (
        <button type="button" className="ai-ta-trigger" onClick={toggle} title="Write with AI" aria-label="Write with AI" aria-expanded={open}>
          <SparkPen />
        </button>
      )}

      {open && (
        <div className="ai-ta-panel" role="group" aria-label="AI writing help">
          {result === null ? (
            <>
              <div className="ai-ta-bar">
                <SparkPen />
                <input
                  ref={prompt}
                  type="text"
                  value={instruction}
                  onChange={(e) => setInstruction(e.target.value)}
                  onKeyDown={onPromptKey}
                  maxLength={500}
                  disabled={pending}
                  placeholder={hasText ? "How should AI change it? e.g. make it more confident" : "Describe what to write, e.g. friendly pitch for a skincare brand"}
                />
                <button type="button" className="ai-ta-go" onClick={submit} disabled={pending}>
                  {pending ? <span className="ai-ta-spin" aria-hidden /> : hasText ? "Rewrite" : "Create"}
                </button>
              </div>
              <div className="ai-ta-chips">
                {hasText ? (
                  QUICK.map((q) => (
                    <button key={q.mode} type="button" className="ai-ta-chip" disabled={pending} onClick={() => run(q.mode, "")}>
                      {q.label}
                    </button>
                  ))
                ) : (
                  <button type="button" className="ai-ta-chip" disabled={pending} onClick={() => run("write", instruction)}>
                    ✨ Suggest for me
                  </button>
                )}
                <button type="button" className="ai-ta-chip ai-ta-chip-ghost" onClick={close}>
                  Cancel
                </button>
              </div>
              {pending && <div className="ai-ta-status">AI is writing…</div>}
            </>
          ) : (
            <>
              <div className="ai-ta-result" aria-live="polite">
                {result}
              </div>
              <div className="ai-ta-chips">
                <button type="button" className="ai-ta-use" onClick={accept} disabled={pending}>
                  {hasText ? "Replace" : "Insert"}
                </button>
                <button type="button" className="ai-ta-chip" disabled={pending} onClick={() => last && run(last.mode, last.instruction)}>
                  {pending ? "Retrying…" : "↻ Try again"}
                </button>
                <button type="button" className="ai-ta-chip ai-ta-chip-ghost" onClick={() => setResult(null)} disabled={pending}>
                  Back
                </button>
                <button type="button" className="ai-ta-chip ai-ta-chip-ghost" onClick={close}>
                  Discard
                </button>
              </div>
            </>
          )}
          {error && <div className="ai-ta-error">{error}</div>}
          <div className="ai-ta-note">AI can make mistakes — review before using.</div>
        </div>
      )}
    </div>
  );
}

function SparkPen() {
  return (
    <svg className="ai-ta-icon" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M14.5 6.5l3 3L9 18H6v-3z" />
      <path d="M16 5l1.2-1.2a1.4 1.4 0 012 0l1 1a1.4 1.4 0 010 2L19 8" />
      <path d="M5 3v4M3 5h4M19 15v4M17 17h4" />
    </svg>
  );
}
