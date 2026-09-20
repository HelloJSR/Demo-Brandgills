"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon, type IconName } from "@/components/icons/Icon";
import { ThemeToggle } from "./ThemeToggle";
import { SearchProvider } from "./SearchContext";
import { NAV_CONFIG, ROLE_LABEL } from "@/lib/nav-config";
import type { NavSection } from "@/lib/nav-config";
import { fmtNumber, initialsOf } from "@/lib/format";
import { CURRENCIES } from "@/lib/currency";
import { logoutAction } from "@/app/(auth)/actions";
import type { AccountType } from "@brandgills/shared";

// The current tab's own name, shown where a generic global search box used
// to sit — most pages had nothing wired to actually search, and the ones
// that did already gained their own local search box, so this reclaims that
// header space for something every page can use: telling you where you are.
function getPageTitle(sections: NavSection[], pathname: string): string {
  const items = sections.flatMap((s) => s.items);
  const exact = items.find((i) => i.href === pathname);
  if (exact) return exact.label;
  const nested = items.filter((i) => pathname.startsWith(`${i.href}/`));
  if (nested.length > 0) {
    return nested.reduce((longest, i) => (i.href.length > longest.href.length ? i : longest)).label;
  }
  return "Dashboard";
}

const NOTIF_CATEGORY_META: Record<string, { label: string; icon: IconName; tone: string }> = {
  payment: { label: "Payments", icon: "wallet", tone: "success" },
  collaboration: { label: "Collabs", icon: "collab", tone: "gold" },
  campaign: { label: "Campaigns", icon: "campaigns", tone: "info" },
  message: { label: "Messages", icon: "chat", tone: "info" },
};

const NOTIF_CATEGORY_LINK: Record<string, string> = {
  payment: "wallet",
  collaboration: "collaborations",
  campaign: "campaigns",
  message: "chat",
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
  avatarUrl?: string | null;
  walletBalance: number;
  notifications: ShellNotification[];
  /** Nav item id -> count, for the small badge next to that sidebar link
   *  (e.g. unread chats, pending applications). Zero/undefined = no badge. */
  navBadges?: Record<string, number>;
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
  avatarUrl,
  walletBalance,
  notifications,
  navBadges = {},
  children,
}: {
  role: AccountType;
  name: string;
  avatarUrl?: string | null;
  walletBalance: number;
  notifications: ShellNotification[];
  navBadges?: Record<string, number>;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [openPanel, setOpenPanel] = useState<"notif" | "profile" | null>(null);
  const [notifFilter, setNotifFilter] = useState<string>("all");
  const sections = NAV_CONFIG[role];
  const pageTitle = getPageTitle(sections, pathname);
  const initials = initialsOf(name);
  const unreadCount = notifications.filter((n) => n.unread).length;
  const notifCategories = Array.from(new Set(notifications.map((n) => n.category)));
  const notifCounts = notifications.reduce<Record<string, number>>((acc, n) => {
    acc[n.category] = (acc[n.category] ?? 0) + 1;
    return acc;
  }, {});
  const filteredNotifs = notifFilter === "all" ? notifications : notifications.filter((n) => n.category === notifFilter);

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
                const badgeCount = item.id === "notifications" ? unreadCount : navBadges[item.id] ?? 0;
                return (
                  <div key={item.id}>
                    <Link
                      href={item.href}
                      className={`nav-item${active ? " active" : ""}`}
                      onClick={() => setMobileOpen(false)}
                    >
                      <Icon name={item.icon} size={18} className="nav-ic" />
                      <span className="label">{item.label}</span>
                      {badgeCount > 0 && <span className="nav-badge">{badgeCount}</span>}
                    </Link>
                    {item.subItems && active && !collapsed && (
                      <div className="nav-subitems">
                        {item.subItems.map((sub) => (
                          <Link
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
          <h1 className="topbar-title">{pageTitle}</h1>
          <div className="topbar-actions">
            <ThemeToggle />
            <Link href={`/${role}/wallet`} className="wallet-chip" title="Wallet & Credits">
              <span className="coin">
                <Icon name="dirham" size={12} />
              </span>
              <span>{fmtNumber(Math.round(walletBalance * CURRENCIES.AE.perInr))}</span>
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
                <>
                  <div className="notif-panel-backdrop" onClick={() => setOpenPanel(null)} />
                  <div className="notif-panel">
                    <div className="notif-panel-header">
                      <div className="notif-panel-header-left">
                        <span className="notif-panel-bell">
                          <Icon name="bell" size={18} />
                        </span>
                        <div>
                          <div className="notif-panel-title">
                            Notifications
                            {unreadCount > 0 && <span className="badge badge-gold">{unreadCount} New</span>}
                          </div>
                          <div className="notif-panel-sub">
                            {notifications.length} recent update{notifications.length === 1 ? "" : "s"}
                          </div>
                        </div>
                      </div>
                      <button type="button" className="notif-panel-close" onClick={() => setOpenPanel(null)}>
                        <Icon name="close" size={14} />
                      </button>
                    </div>

                    <div className="notif-panel-tabs">
                      <button
                        type="button"
                        className={`notif-panel-tab${notifFilter === "all" ? " active" : ""}`}
                        onClick={() => setNotifFilter("all")}
                      >
                        All <span className="count">{notifications.length}</span>
                      </button>
                      {notifCategories.map((cat) => {
                        const meta = NOTIF_CATEGORY_META[cat];
                        return (
                          <button
                            type="button"
                            key={cat}
                            className={`notif-panel-tab${notifFilter === cat ? " active" : ""}`}
                            onClick={() => setNotifFilter(cat)}
                          >
                            {meta?.label ?? cat} <span className="count">{notifCounts[cat]}</span>
                          </button>
                        );
                      })}
                    </div>

                    <div className="notif-panel-list">
                      {filteredNotifs.length === 0 ? (
                        <div className="dropdown-empty">You&apos;re all caught up.</div>
                      ) : (
                        filteredNotifs.map((n) => {
                          const meta = NOTIF_CATEGORY_META[n.category] ?? { label: n.category, icon: "notification" as IconName, tone: "gold" };
                          const href = `/${role}/${NOTIF_CATEGORY_LINK[n.category] ?? "notifications"}`;
                          return (
                            <div key={n.id} className={`notif-panel-card${n.unread ? " unread" : ""}`}>
                              <span className={`notif-panel-icon tone-${meta.tone}`}>
                                <Icon name={meta.icon} size={16} />
                              </span>
                              <div className="notif-panel-body">
                                <div className="notif-panel-top-row">
                                  <span className="notif-panel-card-title">{n.title}</span>
                                  <span className="notif-panel-time">{n.time}</span>
                                </div>
                                {n.sub && <div className="notif-panel-desc">{n.sub}</div>}
                                <div className="notif-panel-card-footer">
                                  <span className={`notif-panel-tag tone-${meta.tone}`}>{meta.label}</span>
                                  <Link href={href} className="notif-panel-view-link" onClick={() => setOpenPanel(null)}>
                                    View <Icon name="chevronRight" size={10} />
                                  </Link>
                                </div>
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>

                    <div className="notif-panel-footer">
                      <span>
                        Showing {filteredNotifs.length} update{filteredNotifs.length === 1 ? "" : "s"}
                      </span>
                      <Link href={`/${role}/notifications`} className="link" onClick={() => setOpenPanel(null)}>
                        View all →
                      </Link>
                    </div>
                  </div>
                </>
              )}
            </div>

            <div style={{ position: "relative" }}>
              <div
                className="topbar-profile"
                onClick={() => setOpenPanel((p) => (p === "profile" ? null : "profile"))}
              >
                <div className="avatar sz-28" style={avatarUrl ? { backgroundImage: `url('${avatarUrl}')` } : undefined}>
                  {!avatarUrl && initials}
                </div>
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
                  <Link href={`/${role}/profile`} className="menu-item" onClick={() => setOpenPanel(null)}>
                    <Icon name="creators" size={15} /> My Profile
                  </Link>
                  <Link href={`/${role}/wallet`} className="menu-item" onClick={() => setOpenPanel(null)}>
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
