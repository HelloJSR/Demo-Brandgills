"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon, type IconName } from "@/components/icons/Icon";
import { toAgencyPath, toBrandPath } from "@/lib/portal-path";

// The Email Marketing section's own menu, same look as the WhatsApp one.

interface Item {
  href: string;
  label: string;
  icon: IconName;
  tone: "green" | "blue" | "purple" | "orange" | "gray";
}

const BASE = "/brand/marketing/email";
const ITEMS: Item[] = [
  { href: BASE, label: "Marketing Dashboard", icon: "mail", tone: "purple" },
  { href: `${BASE}/inbox`, label: "Email Inbox", icon: "archive", tone: "blue" },
  { href: `${BASE}/campaigns`, label: "Campaigns", icon: "campaigns", tone: "blue" },
  { href: `${BASE}/audience`, label: "Audience", icon: "users", tone: "purple" },
  { href: `${BASE}/templates`, label: "Templates", icon: "agreement", tone: "orange" },
  { href: `${BASE}/automation`, label: "Automation", icon: "rocket", tone: "green" },
];
const SETTINGS: Item = { href: `${BASE}/settings`, label: "Email Settings", icon: "settings", tone: "gray" };

/** `agency`: the page is served at /agency/… (known on the server, so server and browser links match). */
export function EmailSideNav({ agency = false }: { agency?: boolean }) {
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
    <nav className="wa-side" aria-label="Email Marketing">
      <h2>Email Marketing</h2>
      {ITEMS.map(link)}
      <hr />
      {link(SETTINGS)}
    </nav>
  );
}
