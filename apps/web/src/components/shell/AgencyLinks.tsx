"use client";

import { useEffect } from "react";
import { toAgencyPath } from "@/lib/portal-path";

// Agency Portal: Brand Portal pages link to /brand/… all over. Navigating there
// already lands on /agency/… (middleware), but the link itself — hover, copy
// link, open in new tab — should read /agency/… too. Rewrites the href of every
// such link on the page, including ones rendered later.
export function AgencyLinks() {
  useEffect(() => {
    const fix = (root: ParentNode) => {
      root.querySelectorAll<HTMLAnchorElement>('a[href^="/brand"]').forEach((a) => {
        const href = a.getAttribute("href");
        if (href) {
          const next = toAgencyPath(href);
          if (next !== href) a.setAttribute("href", next);
        }
      });
    };
    fix(document);
    const observer = new MutationObserver((records) => {
      for (const r of records) {
        if (r.type === "attributes") {
          const a = r.target as HTMLAnchorElement;
          const href = a.getAttribute("href");
          if (href && toAgencyPath(href) !== href) a.setAttribute("href", toAgencyPath(href));
        } else {
          r.addedNodes.forEach((n) => {
            if (n instanceof HTMLAnchorElement) fix(n.parentNode ?? document);
            else if (n instanceof Element) fix(n);
          });
        }
      }
    });
    observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["href"] });
    return () => observer.disconnect();
  }, []);
  return null;
}
