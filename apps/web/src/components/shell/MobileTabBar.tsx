"use client";

import Link from "next/link";
import { Icon, type IconName } from "@/components/icons/Icon";
import type { AccountType } from "@brandgills/shared";

export type MobileTab = { id: string; label: string; icon: IconName; href: string; /** Nav item id whose badge count shows on this tab. */ badge?: string };

// The four things people reach for on a phone, per portal. Everything else lives
// behind "More" (the full sidebar menu).
const TABS: Record<"creator" | "brand" | "admin" | "sales", MobileTab[]> = {
  creator: [
    { id: "home", label: "Home", icon: "dashboard", href: "/creator/dashboard" },
    { id: "find", label: "Find", icon: "campaigns", href: "/creator/campaigns" },
    { id: "chat", label: "Chat", icon: "chatDouble", href: "/creator/chat", badge: "chat" },
    { id: "wallet", label: "Wallet", icon: "wallet", href: "/creator/wallet" },
  ],
  brand: [
    { id: "home", label: "Home", icon: "dashboard", href: "/brand/dashboard" },
    { id: "campaigns", label: "Campaigns", icon: "campaigns", href: "/brand/campaigns" },
    { id: "chat", label: "Chat", icon: "chatDouble", href: "/brand/chat", badge: "chat" },
    { id: "wallet", label: "Wallet", icon: "wallet", href: "/brand/wallet" },
  ],
  admin: [
    { id: "home", label: "Home", icon: "dashboard", href: "/admin/dashboard" },
    { id: "users", label: "Users", icon: "users", href: "/admin/users" },
    { id: "payouts", label: "Payouts", icon: "wallet", href: "/admin/withdrawals", badge: "withdrawals" },
    { id: "support", label: "Support", icon: "chat", href: "/admin/support", badge: "support" },
  ],
  sales: [
    { id: "home", label: "Home", icon: "dashboard", href: "/sales/dashboard" },
    { id: "leads", label: "Leads", icon: "flag", href: "/sales/leads" },
    { id: "clients", label: "Clients", icon: "users", href: "/sales/customers" },
    { id: "earnings", label: "Earnings", icon: "dirham", href: "/sales/commissions" },
  ],
};

/** The portals that get the bottom bar. */
export function hasMobileTabs(role: AccountType): role is "creator" | "brand" | "admin" | "sales" {
  return role in TABS;
}

/** The tabs for a portal, narrowed to the pages this viewer may open. */
export function tabsFor(role: "creator" | "brand" | "admin" | "sales", canOpen: (href: string) => boolean): MobileTab[] {
  return TABS[role].filter((t) => canOpen(t.href));
}

/** App-style bottom navigation, shown on phones only (see .m-tabbar in globals.css). */
export function MobileTabBar({
  tabs,
  pathname,
  resolve,
  badges,
  onMore,
  moreOpen,
}: {
  tabs: MobileTab[];
  /** Current path in Brand Portal terms (agencies browse /agency/… but compare brand routes). */
  pathname: string;
  /** Maps a portal href to this viewer's URL. */
  resolve: (href: string) => string;
  badges: Record<string, number>;
  onMore: () => void;
  moreOpen: boolean;
}) {
  return (
    <nav className="m-tabbar" aria-label="Main">
      {tabs.map((t) => {
        const active = pathname === t.href || pathname.startsWith(`${t.href}/`);
        const count = t.badge ? badges[t.badge] ?? 0 : 0;
        return (
          <Link key={t.id} href={resolve(t.href)} className={`m-tab${active && !moreOpen ? " active" : ""}`} aria-current={active ? "page" : undefined}>
            <span className="m-tab-ic">
              <Icon name={t.icon} size={21} />
              {count > 0 && <span className="m-tab-badge">{count > 9 ? "9+" : count}</span>}
            </span>
            <span className="m-tab-label">{t.label}</span>
          </Link>
        );
      })}
      <button type="button" className={`m-tab${moreOpen ? " active" : ""}`} onClick={onMore} aria-expanded={moreOpen}>
        <span className="m-tab-ic">
          <Icon name="menu" size={21} />
        </span>
        <span className="m-tab-label">More</span>
      </button>
    </nav>
  );
}
