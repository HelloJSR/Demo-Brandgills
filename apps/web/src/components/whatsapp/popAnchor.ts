import { useEffect, type CSSProperties } from "react";
import { uiZoom } from "@/lib/ui-zoom";

// Menus opened from inside a scrolling table would be clipped by it, so they
// are placed against the viewport instead (class "wa-menu fixed" + this style).

/** Where to put a menu opened from `el`: below it (or above when there is no room), aligned to its left or right edge. */
export function anchorFrom(el: HTMLElement, align: "left" | "right", room = 260): CSSProperties {
  // Screen px → CSS px (the page may be zoomed out, see lib/ui-zoom.ts).
  const z = uiZoom();
  const b = el.getBoundingClientRect();
  const r = { top: b.top / z, bottom: b.bottom / z, left: b.left / z, right: b.right / z };
  const vh = window.innerHeight / z;
  const vw = window.innerWidth / z;
  const vertical = r.bottom + room > vh && r.top > room ? { bottom: vh - r.top + 6 } : { top: r.bottom + 6 };
  const horizontal = align === "left" ? { left: Math.max(8, Math.min(r.left, vw - 290)) } : { right: Math.max(8, vw - r.right) };
  return { ...vertical, ...horizontal };
}

/** Closes an open menu on a click outside ".wa-menu-wrap", on Esc, and when the page scrolls or resizes. */
export function useCloseOnOutside(open: boolean, close: () => void) {
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => !(e.target as HTMLElement).closest?.(".wa-menu-wrap") && close();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    const onScroll = (e: Event) => !(e.target as HTMLElement | null)?.closest?.(".wa-menu") && close();
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", close);
    };
    // `close` only resets state, so it doesn't need to re-run the effect.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
}
