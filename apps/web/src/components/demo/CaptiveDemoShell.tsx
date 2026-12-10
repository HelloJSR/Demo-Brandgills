"use client";

import { useEffect, useState, useTransition, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Icon, type IconName } from "@/components/icons/Icon";
import { reconnectDemoGoogle, resetCaptiveDemo } from "@/lib/actions/captive-demo";

// The frame around the local Captive Portal demo (/zz-captive): the site's sidebar and top
// bar, a "Demo" badge, and links kept inside the demo — the real pages link to /brand/…,
// which the demo maps onto its own copies of those pages.

const BASE = "/zz-captive";
const MAP: [string, string][] = [
  ["/brand/wifi", `${BASE}/wifi`],
  ["/brand/google-business", `${BASE}/google-business`],
];
const toDemo = (href: string) => {
  for (const [from, to] of MAP) if (href === from || href.startsWith(`${from}/`) || href.startsWith(`${from}?`) || href.startsWith(`${from}#`)) return to + href.slice(from.length);
  return null;
};

const NAV: { label: string; icon: IconName; href: string; subs: { label: string; icon: IconName; href: string }[] }[] = [
  {
    label: "WiFi Marketing",
    icon: "wifi",
    href: `${BASE}/wifi`,
    subs: [
      { label: "Dashboard", icon: "dashboard", href: `${BASE}/wifi` },
      { label: "Customers", icon: "users", href: `${BASE}/wifi/customers` },
      { label: "Calendar", icon: "calendar", href: `${BASE}/wifi/calendar` },
      { label: "Statistics", icon: "reports", href: `${BASE}/wifi/stats` },
      { label: "WiFi login page", icon: "edit", href: `${BASE}/wifi/login-page` },
      { label: "Customer flow", icon: "wifi", href: `${BASE}/wifi/flow` },
      { label: "Outlets", icon: "building", href: `${BASE}/wifi/outlets` },
    ],
  },
  {
    label: "Google Reviews",
    icon: "star",
    href: `${BASE}/google-business`,
    subs: [
      { label: "Dashboard", icon: "dashboard", href: `${BASE}/google-business` },
      { label: "Reviews", icon: "chat", href: `${BASE}/google-business/reviews` },
      { label: "AI auto-reply", icon: "ai", href: `${BASE}/google-business/auto-reply` },
      { label: "Alerts", icon: "bell", href: `${BASE}/google-business/alerts` },
      { label: "Ask for reviews", icon: "send", href: `${BASE}/google-business/ask` },
      { label: "Locations & QR", icon: "qr", href: `${BASE}/google-business/locations` },
      { label: "Customer page", icon: "phone", href: `${BASE}/google-business/customer-page` },
    ],
  },
];

export function CaptiveDemoShell({ children }: { children: ReactNode }) {
  const pathname = usePathname() ?? "";
  const router = useRouter();
  const [pending, start] = useTransition();
  const [note, setNote] = useState<string | null>(null);
  const say = (m: string) => {
    setNote(m);
    setTimeout(() => setNote(null), 2600);
  };

  // Links inside the real components point at /brand/…: open the demo copy instead.
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.("a");
      const href = a?.getAttribute("href");
      if (!a || !href) return;
      // A store's public review page lives on the live site: show the demo's copy instead.
      if (/\/review\/l-[\w-]+$/.test(href)) {
        e.preventDefault();
        e.stopPropagation();
        router.push(`${BASE}/google-business/customer-page`);
        return;
      }
      if (a.target === "_blank") return;
      // "Connect Google" in the demo: no Google sign-in, the sample connection comes back.
      if (href.startsWith("/api/google-reviews/connect")) {
        e.preventDefault();
        e.stopPropagation();
        void reconnectDemoGoogle().then(() => router.push(`${BASE}/google-business/locations?google=connected`));
        return;
      }
      const to = toDemo(href);
      if (!to) return;
      e.preventDefault();
      e.stopPropagation();
      router.push(to);
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, [router]);

  const subs = NAV.flatMap((n) => n.subs);
  const active = subs.filter((s) => pathname === s.href || pathname.startsWith(`${s.href}/`)).sort((a, b) => b.href.length - a.href.length)[0];
  const section = NAV.find((n) => pathname.startsWith(n.href));

  return (
    <div id="app" className="shell-console portal-brand" style={{ display: "flex" }}>
      <aside className="sidebar">
        <div className="sidebar-brand">
          <span className="mark" aria-hidden>
            B&amp;C
          </span>
          <span>
            <b style={{ display: "block", fontSize: 14 }}>Brew &amp; Co</b>
            <small style={{ color: "var(--sidebar-text-dim)" }}>Brand · demo</small>
          </span>
        </div>
        <nav className="sidebar-nav">
          <div className="sidebar-section-label">Captive Portal</div>
          {NAV.map((n) => (
            <div key={n.href} className="nav-has-subs">
              <Link href={n.href} className={`nav-item${section?.href === n.href && !active ? " active" : ""}`}>
                <Icon name={n.icon} size={18} className="nav-ic" />
                <span className="label">{n.label}</span>
              </Link>
              <div className="nav-subitems">
                {n.subs.map((s) => (
                  <Link key={s.href} href={s.href} className={`nav-subitem${active?.href === s.href ? " active" : ""}`}>
                    <Icon name={s.icon} size={14} className="nav-ic" />
                    <span className="label">{s.label}</span>
                  </Link>
                ))}
              </div>
            </div>
          ))}
        </nav>
      </aside>
      <div className="main-col" style={{ flex: 1, minWidth: 0 }}>
        <header className="topbar">
          <h1 className="topbar-title">{active ? `${section?.label} · ${active.label}` : (section?.label ?? "Captive Portal")}</h1>
          <span style={{ display: "flex", alignItems: "center", gap: 8, marginLeft: "auto" }}>
            {note && <span className="badge badge-success">{note}</span>}
            <span className="badge badge-warning" title="Sample data. Changes are saved in the demo only (server memory), never to the real database.">
              Demo · sample data
            </span>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              disabled={pending}
              title="Put the sample data back the way it started"
              onClick={() =>
                start(async () => {
                  const r = await resetCaptiveDemo();
                  say(r.message);
                  router.refresh();
                })
              }
            >
              {pending ? "Resetting…" : "Reset demo"}
            </button>
          </span>
        </header>
        <main className="content hm">{children}</main>
      </div>
    </div>
  );
}
