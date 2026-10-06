"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { RichText } from "@/components/ui/RichText";
import { plainText } from "@/lib/markdown-lite";

// One line of the description with "Read more" right after it. The line slot
// keeps the same height whether the text is short, long or missing, so cards
// in a row never shift against each other. Expanding is the reader's choice.
export function PackageDescription({ text }: { text: string }) {
  const lineRef = useRef<HTMLSpanElement>(null);
  const [overflowing, setOverflowing] = useState(false);
  const [open, setOpen] = useState(false);
  const flat = plainText(text).replace(/\s+/g, " ").trim();

  useLayoutEffect(() => {
    const el = lineRef.current;
    if (!el) return;
    const measure = () => setOverflowing(el.scrollWidth > el.clientWidth + 1 || /\n\s*\S/.test(text.trim()));
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [text, open]);

  if (open) {
    return (
      <div className="rate-card-desc-open">
        <RichText text={text} className="rate-card-desc" />
        <button type="button" className="rate-card-more" onClick={() => setOpen(false)}>
          Show less
        </button>
      </div>
    );
  }

  return (
    <div className="rate-card-desc-line">
      <span ref={lineRef} className="rate-card-desc-text" title={flat}>
        {flat}
      </span>
      {overflowing && (
        <button type="button" className="rate-card-more" onClick={() => setOpen(true)}>
          Read more
        </button>
      )}
    </div>
  );
}
