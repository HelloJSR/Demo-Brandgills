"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon, type IconName } from "@/components/icons/Icon";
import { toBrandPath } from "@/lib/portal-path";

const TABS: { href: string; label: string; icon: IconName }[] = [
  { href: "/brand/marketing/whatsapp", label: "Dashboard", icon: "dashboard" },
  { href: "/brand/marketing/whatsapp/inbox", label: "Inbox", icon: "chat" },
  { href: "/brand/marketing/whatsapp/campaigns", label: "Campaigns", icon: "campaigns" },
  { href: "/brand/marketing/whatsapp/contacts", label: "Contacts", icon: "users" },
  { href: "/brand/marketing/whatsapp/templates", label: "Templates", icon: "agreement" },
  { href: "/brand/marketing/whatsapp/settings", label: "Settings", icon: "settings" },
];

export function WaTabs() {
  const pathname = toBrandPath(usePathname());
  return (
    <nav className="wa-tabs" aria-label="WhatsApp sections">
      {TABS.map((t) => {
        const active = t.href === "/brand/marketing/whatsapp" ? pathname === t.href : pathname.startsWith(t.href);
        return (
          <Link key={t.href} href={t.href} className={active ? "active" : ""} aria-current={active ? "page" : undefined}>
            <Icon name={t.icon} size={14} /> {t.label}
          </Link>
        );
      })}
    </nav>
  );
}
