"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon, type IconName } from "@/components/icons/Icon";
import { toAgencyPath, toBrandPath } from "@/lib/portal-path";

// The WhatsApp Campaign section's own menu: Dashboard, Inbox (the shared
// inbox), Campaigns, Contacts and Templates, with Settings tucked underneath.

interface Item {
  href: string;
  label: string;
  icon: IconName;
  tone: "green" | "blue" | "purple" | "orange" | "gray";
}

const BASE = "/brand/marketing/whatsapp";
const ITEMS: Item[] = [
  { href: BASE, label: "Dashboard", icon: "dashboard", tone: "blue" },
  { href: `${BASE}/inbox`, label: "Inbox", icon: "chat", tone: "green" },
  { href: `${BASE}/campaigns`, label: "Campaigns", icon: "campaigns", tone: "blue" },
  { href: `${BASE}/contacts`, label: "Contacts", icon: "users", tone: "purple" },
  { href: `${BASE}/templates`, label: "Templates", icon: "agreement", tone: "orange" },
];
const SETTINGS: Item = { href: `${BASE}/settings`, label: "Settings", icon: "settings", tone: "gray" };

/** `agency`: the page is served at /agency/… (known on the server, so server and browser links match). */
export function WaSideNav({ agency = false }: { agency?: boolean }) {
  const pathname = toBrandPath(usePathname());
  const isActive = (href: string) => (href === BASE ? pathname === href : pathname.startsWith(href));
  const link = (t: Item) => {
    const active = isActive(t.href);
    return (
      <Link key={t.href} href={agency ? toAgencyPath(t.href) : t.href} className={active ? "active" : ""} aria-current={active ? "page" : undefined}>
        <span className={`wa-side-ic tone-${t.tone}`}>
          <Icon name={t.icon} size={16} />
        </span>
        {t.label}
      </Link>
    );
  };
  return (
    <nav className="wa-side" aria-label="WhatsApp Campaign">
      <h2>WhatsApp Campaign</h2>
      {ITEMS.map(link)}
      <hr />
      {link(SETTINGS)}
    </nav>
  );
}
