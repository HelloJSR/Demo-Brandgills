"use client";

import Link from "next/link";
import { Icon, type IconName } from "@/components/icons/Icon";

type Tab = { id: string; label: string; icon: IconName; href: string };

// The five things people reach for on a phone. Everything else lives behind "More"
// (the full sidebar menu).
const TABS: Record<"creator" | "brand", Tab[]> = {
  creator: [
    { id: "home", label: "Home", icon: "dashboard", href: "/creator/dashboard" },
    { id: "find", label: "Find", icon: "campaigns", href: "/creator/campaigns" },
    { id: "chat", label: "Chat", icon: "chatDouble", href: "/creator/chat" },
    { id: "wallet", label: "Wallet", icon: "wallet", href: "/creator/wallet" },
  ],
  brand: [
    { id: "home", label: "Home", icon: "dashboard", href: "/brand/dashboard" },
    { id: "campaigns", label: "Campaigns", icon: "campaigns", href: "/brand/campaigns" },
    { id: "chat", label: "Chat", icon: "chatDouble", href: "/brand/chat" },
    { id: "wallet", label: "Wallet", icon: "wallet", href: "/brand/wallet" },
  ],
};

/** App-style bottom navigation, shown on phones only (see .m-tabbar in globals.css). */
export function MobileTabBar({
  role,
  pathname,
  resolve,
  badges,
  onMore,
  moreOpen,
}: {
  role: "creator" | "brand";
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
      {TABS[role].map((t) => {
        const active = pathname === t.href || pathname.startsWith(`${t.href}/`);
        const count = t.id === "chat" ? badges.chat ?? 0 : 0;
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
