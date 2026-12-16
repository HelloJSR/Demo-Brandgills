"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/icons/Icon";

/** The thin gold line under the top bar: how far down the page you've read. */
export function LegalProgress() {
  const bar = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const onScroll = () => {
      const max = document.documentElement.scrollHeight - window.innerHeight;
      if (bar.current) bar.current.style.width = `${max > 0 ? Math.min(100, (window.scrollY / max) * 100) : 0}%`;
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, []);
  return <span ref={bar} className="lgp-progress" aria-hidden="true" />;
}

/** Copies a link straight to one section. */
export function LegalCopyLink({ id }: { id: string }) {
  const [done, setDone] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}${window.location.pathname}#${id}`);
    } catch {
      /* clipboard blocked — the address bar still has the link after clicking the contents list */
    }
    setDone(true);
    setTimeout(() => setDone(false), 1500);
  }
  return (
    <button type="button" className={`lgp-copy${done ? " done" : ""}`} onClick={copy} title={done ? "Link copied" : "Copy link to this section"} aria-label="Copy link to this section">
      <Icon name={done ? "check" : "link"} size={15} />
    </button>
  );
}
