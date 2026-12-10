"use client";

import { useEffect, useState, useTransition, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { resetStudioDemo } from "@/lib/actions/captive-demo";
import { AppShell } from "@/components/shell/AppShell";
import { STUDIO_PROFILE } from "@/lib/demo/studio-profile";

// The frame around the local AI Studio demo (/zz-ai-studio): the website's own sidebar and
// top bar, a "Demo" badge and a reset button. The email and message editors are full
// screen, as in the real app. Links to /brand/ai-studio… open the demo copy (the proxy
// also redirects them).

const BASE = "/zz-ai-studio";
/** Days left on the demo brand's plan, worked out once when the page loads. */
const PLAN_DAYS_LEFT = Math.max(0, Math.ceil((Date.parse(STUDIO_PROFILE.membership_expires_at) - Date.now()) / 86_400_000));

export function StudioDemoShell({ children }: { children: ReactNode }) {
  const pathname = usePathname() ?? "";
  const router = useRouter();
  const [pending, start] = useTransition();
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.("a");
      const href = a?.getAttribute("href");
      if (!a || !href || a.target === "_blank" || !href.startsWith("/brand/")) return;
      e.preventDefault();
      e.stopPropagation();
      if (href.startsWith("/brand/ai-studio")) router.push(BASE + href.slice("/brand/ai-studio".length));
      else {
        // Other Brand Portal pages (wallet, creator profiles, inbox…) aren't part of this demo.
        setNote("That page isn't part of the demo");
        setTimeout(() => setNote(null), 2600);
      }
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, [router]);

  if (pathname.startsWith(`${BASE}/email-editor`) || pathname.startsWith(`${BASE}/message-editor`)) return <>{children}</>;

  // The website's own frame (sidebar, top bar, theme). Its menu links point at /brand/ai-studio…;
  // the click handler above opens the demo copy, and the matching menu item is marked here.
  return (
    <>
      <DemoMenuMark pathname={pathname} />
      <AppShell
        role="brand"
        name={STUDIO_PROFILE.business_name}
        walletBalance={18500}
        credits={STUDIO_PROFILE.credits}
        plan={{ name: STUDIO_PROFILE.membership_plan, daysLeft: PLAN_DAYS_LEFT }}
        country={STUDIO_PROFILE.country}
        notifications={[
          { id: "d1", category: "campaign", title: "New application", sub: "Layla Haddad applied to Weekend brunch", unread: true, time: "04 Dec" },
          { id: "d2", category: "payment", title: "Plan renewed", sub: `${STUDIO_PROFILE.membership_plan} is active until 30 Jun 2027`, unread: false, time: "03 Dec" },
        ]}
        navBadges={{ chat: 3, campaignApplications: 5 }}
        roleLabel="Cafe"
      >
        {children}
      </AppShell>
      <div className="demo-float" role="status">
        {note ? <span className="badge badge-success">{note}</span> : <span className="badge badge-warning" title="Sample data. Changes are saved in the demo only (server memory), never to the real database.">Demo · sample data</span>}
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          disabled={pending}
          title="Put the sample data back the way it started"
          onClick={() =>
            start(async () => {
              const r = await resetStudioDemo();
              setNote(r.message);
              setTimeout(() => setNote(null), 2600);
              router.refresh();
            })
          }
        >
          {pending ? "Resetting…" : "Reset demo"}
        </button>
      </div>
    </>
  );
}

/** Marks the website menu item for the demo page being shown (the menu only knows /brand/… paths). */
function DemoMenuMark({ pathname }: { pathname: string }) {
  useEffect(() => {
    const real = "/brand/ai-studio" + pathname.slice(BASE.length);
    const id = setTimeout(() => {
      const links = Array.from(document.querySelectorAll<HTMLAnchorElement>(".sidebar a.nav-item, .sidebar a.nav-subitem"));
      links.forEach((l) => l.classList.remove("active"));
      const hit = links
        .filter((l) => {
          const h = l.getAttribute("href") ?? "";
          return h === real || (h !== "/brand/ai-studio" && real.startsWith(h + "/"));
        })
        .sort((x, y) => (y.getAttribute("href")?.length ?? 0) - (x.getAttribute("href")?.length ?? 0))[0] ?? links.find((l) => l.getAttribute("href") === "/brand/ai-studio");
      hit?.classList.add("active");
      // The top bar names the page from the menu, which only knows /brand/… paths.
      const title = document.querySelector(".topbar-title");
      const label = hit?.querySelector(".label")?.textContent || hit?.textContent?.trim();
      if (title && label) title.textContent = label;
    }, 60);
    return () => clearTimeout(id);
  }, [pathname]);
  return null;
}
