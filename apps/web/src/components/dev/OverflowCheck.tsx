"use client";

import { useEffect } from "react";

// Development only (rendered from the root layout when NODE_ENV is "development").
// After every page load and window resize it looks for anything that sticks out
// past the right edge of the screen and lists it in the browser console. Add
// ?uicheck to the address to also outline those elements in red.
export function OverflowCheck() {
  useEffect(() => {
    let t: ReturnType<typeof setTimeout> | null = null;
    const outline = new URLSearchParams(location.search).has("uicheck");
    const clipped = (el: Element) => {
      for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
        const cs = getComputedStyle(p);
        if (cs.overflowX !== "visible" || cs.position === "fixed") return true;
      }
      return false;
    };
    const path = (el: Element) => {
      const parts: string[] = [];
      for (let e: Element | null = el; e && e !== document.body && parts.length < 4; e = e.parentElement) {
        const cls = typeof e.className === "string" ? e.className.trim().split(/\s+/).slice(0, 2).join(".") : "";
        parts.unshift(`${e.tagName.toLowerCase()}${cls ? `.${cls}` : ""}`);
      }
      return parts.join(" > ");
    };
    const scan = () => {
      const vw = document.documentElement.clientWidth;
      const bad: Element[] = [];
      document.querySelectorAll("body *").forEach((el) => {
        const r = el.getBoundingClientRect();
        if (r.width === 0 || r.right <= vw + 1) return;
        if (clipped(el)) return;
        // Report the deepest element only.
        if ([...el.children].some((c) => c.getBoundingClientRect().right > vw + 1)) return;
        bad.push(el);
      });
      document.querySelectorAll("[data-uicheck]").forEach((el) => {
        (el as HTMLElement).style.outline = "";
        el.removeAttribute("data-uicheck");
      });
      if (!bad.length) return;
      console.warn(`[UI check] ${bad.length} element(s) stick out past the screen (${vw}px wide):`, bad.slice(0, 20).map((el) => `${path(el)} → right edge ${Math.round(el.getBoundingClientRect().right)}px`));
      if (outline)
        bad.forEach((el) => {
          (el as HTMLElement).style.outline = "2px solid red";
          el.setAttribute("data-uicheck", "");
        });
    };
    const later = () => {
      if (t) clearTimeout(t);
      t = setTimeout(scan, 800);
    };
    later();
    window.addEventListener("resize", later);
    const mo = new MutationObserver(later);
    mo.observe(document.body, { childList: true, subtree: true });
    return () => {
      if (t) clearTimeout(t);
      window.removeEventListener("resize", later);
      mo.disconnect();
    };
  }, []);
  return null;
}
