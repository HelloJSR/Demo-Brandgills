"use client";

import { useState } from "react";
import { RichText } from "@/components/ui/RichText";
import { Icon } from "@/components/icons/Icon";
import { countWordsOf } from "@/lib/markdown-lite";

// Long rich text (e.g. the creator story) shows its first `words` words with a
// "Read more" toggle; the formatting is kept on both sides of the cut.

const BLOCK_MARK = /^(?:[-*•]|\d+[.)]|#{1,3}|>)$/;

/** First `limit` words of a markdown-lite text, with line breaks and formatting kept. */
function firstWords(text: string, limit: number): string {
  const parts = text.split(/(\s+)/);
  let count = 0;
  let out = "";
  for (const part of parts) {
    if (!part) continue;
    if (/^\s+$/.test(part)) {
      out += part;
      continue;
    }
    if (!BLOCK_MARK.test(part)) {
      if (count >= limit) break;
      count++;
    }
    out += part;
  }
  out = out.trimEnd();
  // Close any bold / italic the cut left open, so it renders cleanly.
  if ((out.match(/\*\*/g) ?? []).length % 2 === 1) out += "**";
  if ((out.replace(/\*\*/g, "").match(/\*/g) ?? []).length % 2 === 1) out += "*";
  return `${out}…`;
}

export function ExpandableRichText({ text, words = 200, className = "" }: { text: string; words?: number; className?: string }) {
  const [open, setOpen] = useState(false);
  const long = countWordsOf(text) > words;
  return (
    <div className={`xrt${open ? " is-open" : ""}`}>
      <RichText text={long && !open ? firstWords(text, words) : text} className={className} />
      {long && (
        <button type="button" className="xrt-toggle" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
          {open ? "Show less" : "Read more"}
          <Icon name={open ? "chevronUp" : "chevronDown"} size={12} />
        </button>
      )}
    </div>
  );
}
