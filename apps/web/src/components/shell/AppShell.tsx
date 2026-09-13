"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon } from "@/components/icons/Icon";
import { ThemeToggle } from "./ThemeToggle";
import { SearchProvider, useGlobalSearch } from "./SearchContext";
import { NAV_CONFIG, ROLE_LABEL } from "@/lib/nav-config";
import { fmtNumber, initialsOf } from "@/lib/format";
import { logoutAction } from "@/app/(auth)/actions";
import type { AccountType } from "@brandgills/shared";

const SEARCH_PLACEHOLDER: Record<string, string> = {
  "/creator/campaigns": "Search campaigns, brands or categories",
  "/creator/chat": "Search people or campaigns",
  "/brand/discovery": "Search creators by niche, location, or keywords",
};

export interface ShellNotification {
  id: string;
  category: string;
  title: string;
  sub: string | null;
  unread: boolean;
  time: string;
}

export function AppShell(props: {
  role: AccountType;
  name: string;
  walletBalance: number;
  notifications: ShellNotification[];
  children: ReactNode;
}) {
  return (
    <SearchProvider>
      <AppShellInner {...props} />
    </SearchProvider>
  );
}

function AppShellInner({
  role,
  name,
  walletBalance,
  notifications,
  children,
}: {
  role: AccountType;
  name: string;
  walletBalance: number;
  notifications: ShellNotification[];
  children: ReactNode;
}) {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [openPanel, setOpenPanel] = useState<"notif" | "profile" | null>(null);
  const { query, setQuery } = useGlobalSearch();
  const searchPlaceholder = SEARCH_PLACEHOLDER[pathname] ?? "Search campaigns, creators, conversations…";

  const sections = NAV_CONFIG[role];
  const initials = initialsOf(name);
  const unreadCount = notifications.filter((n) => n.unread).length;

  return (
    <div id="app" style={{ display: "flex" }}>
      <aside className={`sidebar${collapsed ? " collapsed" : ""}${mobileOpen ? " mobile-open" : ""}`}>
        <div className="sidebar-brand">
          <div className="mark">BG</div>
          <div className="brand-text">
            <div className="name">
              BrandGills<span style={{ color: "var(--color-gold)" }}>.</span>
            </div>
            <div className="tag">AI Marketing Platform</div>
          </div>
        </div>
        <div className="sidebar-role-chip">Viewing as {ROLE_LABEL[role]}</div>
        <nav className="sidebar-nav">
          {sections.map((sec) => (
            <div key={sec.section || "_"}>
              {sec.section && <div className="sidebar-section-label">{sec.section}</div>}
              {sec.items.map((item) => {
                const active = pathname === item.href;
                return (
                  <div key={item.id}>
                    <Link prefetch={false}
                      href={item.href}
                      className={`nav-item${active ? " active" : ""}`}
                      onClick={() => setMobileOpen(false)}
                    >
                      <Icon name={item.icon} size={18} className="nav-ic" />
                      <span className="label">{item.label}</span>
                    </Link>
                    {item.subItems && active && !collapsed && (
                      <div className="nav-subitems">
                        {item.subItems.map((sub) => (
                          <Link prefetch={false}
                            key={sub.id}
                            href={`${item.href}#${sub.hash}`}
                            className="nav-subitem"
                            onClick={() => setMobileOpen(false)}
                          >
                            <Icon name={sub.icon} size={14} className="nav-ic" />
                            <span className="label">{sub.label}</span>
                          </Link>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          ))}
        </nav>
        <button
          className="sidebar-collapse-btn"
          onClick={() => setCollapsed((v) => !v)}
          title="Collapse sidebar"
          type="button"
        >
          <Icon name={collapsed ? "chevronRight" : "chevronLeft"} size={15} />
        </button>
      </aside>

      <div className="main-col">
        <header className="topbar">
          <button
            className="icon-btn mobile-menu-btn"
            style={{ display: "none" }}
            onClick={() => setMobileOpen((v) => !v)}
            type="button"
          >
            <Icon name="menu" size={18} />
          </button>
          <div className="topbar-search">
            <Icon name="search" size={15} />
            <input type="text" placeholder={searchPlaceholder} value={query} onChange={(e) => setQuery(e.target.value)} />
          </div>
          <div className="topbar-actions">
            <ThemeToggle />
            <Link prefetch={false} href={`/${role}/wallet`} className="wallet-chip" title="Wallet & Credits">
              <span className="coin">₹</span>
              <span>{fmtNumber(walletBalance)}</span>
            </Link>

            <div style={{ position: "relative" }}>
              <button
                className="icon-btn"
                title="Notifications"
                type="button"
                onClick={() => setOpenPanel((p) => (p === "notif" ? null : "notif"))}
              >
                <Icon name="bell" size={17} />
                {unreadCount > 0 && <span className="dot" />}
              </button>
              {openPanel === "notif" && (
                <div className="dropdown-panel">
                  <div className="dropdown-header">
                    <h4>Notifications</h4>
                  </div>
                  <div className="dropdown-list">
                    {notifications.length === 0 ? (
                      <div className="dropdown-empty">You&apos;re all caught up.</div>
                    ) : (
                      notifications.slice(0, 6).map((n) => (
                        <div key={n.id} className={`notif-item${n.unread ? " unread" : ""}`}>
                          <div className="ni-icon">
                            <Icon name="notification" size={15} />
                          </div>
                          <div className="ni-body">
                            <div className="ni-title">{n.title}</div>
                            {n.sub && <div className="ni-sub">{n.sub}</div>}
                            <div className="ni-time">{n.time}</div>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                  <div
                    className="dropdown-header"
                    style={{ borderBottom: "none", borderTop: "1px solid var(--color-border)", justifyContent: "center" }}
                  >
                    <Link prefetch={false}
                      href={`/${role}/notifications`}
                      className="link"
                      onClick={() => setOpenPanel(null)}
                    >
                      View all notifications
                    </Link>
                  </div>
                </div>
              )}
            </div>

            <div style={{ position: "relative" }}>
              <div
                className="topbar-profile"
                onClick={() => setOpenPanel((p) => (p === "profile" ? null : "profile"))}
              >
                <div className="avatar sz-28">{initials}</div>
                <div className="profile-meta hide-mobile">
                  <div className="pname">{name}</div>
                  <div className="prole">{ROLE_LABEL[role]}</div>
                </div>
                <Icon name="chevronDown" size={14} />
              </div>
              {openPanel === "profile" && (
                <div className="dropdown-panel" style={{ width: 220 }}>
                  <div className="dropdown-header">
                    <h4>{name}</h4>
                  </div>
                  <Link prefetch={false} href={`/${role}/profile`} className="menu-item" onClick={() => setOpenPanel(null)}>
                    <Icon name="creators" size={15} /> My Profile
                  </Link>
                  <Link prefetch={false} href={`/${role}/wallet`} className="menu-item" onClick={() => setOpenPanel(null)}>
                    <Icon name="wallet" size={15} /> Wallet & Billing
                  </Link>
                  <div className="menu-divider" />
                  <form action={logoutAction}>
                    <button
                      type="submit"
                      className="menu-item"
                      style={{ color: "var(--color-danger)", width: "100%", border: "none", background: "none", cursor: "pointer" }}
                    >
                      <Icon name="logout" size={15} /> Log Out
                    </button>
                  </form>
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="content" onClick={() => openPanel && setOpenPanel(null)}>
          {children}
        </main>
      </div>
    </div>
  );
}
