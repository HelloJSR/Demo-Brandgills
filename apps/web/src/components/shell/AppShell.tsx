"use client";

import { Suspense, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon, type IconName } from "@/components/icons/Icon";
import { useLiveBalances } from "@/components/shell/useLiveBalances";
import { CurrencyGlyph } from "@/components/icons/CurrencyGlyph";
import { VerificationGate } from "@/components/creator/VerificationGate";
import { isGatePathAllowed, type GateStatus } from "@/lib/creator-gate";
import { isGeneralPath } from "@/lib/brand-membership";
import { ThemeToggle } from "./ThemeToggle";
import { SearchProvider } from "./SearchContext";
import { SearchPalette } from "./SearchPalette";
import { AnnouncementBar, type ShellBanner } from "./AnnouncementBar";
import { IdleLogout } from "./IdleLogout";
import { MobileTabBar, hasMobileTabs, tabsFor } from "./MobileTabBar";
import { LAST_PORTAL_PATH_KEY } from "@/components/chat/ChatFocusBar";
import { NAV_CONFIG, ROLE_LABEL } from "@/lib/nav-config";
import type { NavSection } from "@/lib/nav-config";
import { fmtNumber, initialsOf } from "@/lib/format";
import { currencyForCountry, inrToLocal } from "@/lib/currency";
import { logoutAction } from "@/app/(auth)/actions";
import { adminCanAccess, ADMIN_ROLE_META, type AccountType, type AdminRole } from "@brandgills/shared";
import { WorkspaceSwitcher, type SwitcherOption } from "@/components/shell/WorkspaceSwitcher";
import { toAgencyPath, toBrandPath } from "@/lib/portal-path";
import { AgencyLinks } from "./AgencyLinks";
import { StripeReturn } from "@/components/wallet/StripeReturn";
import { BrandLogo } from "@/components/brand/BrandLogo";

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

/** Longest nav href the current path sits under (so /admin/users/123 keeps
 *  "All Users" highlighted). */
function getActiveHref(sections: NavSection[], pathname: string): string | null {
  const matches = sections.flatMap((s) => s.items).filter((i) => pathname === i.href || pathname.startsWith(`${i.href}/`));
  return matches.length ? matches.reduce((a, b) => (b.href.length > a.href.length ? b : a)).href : null;
}

// Admin sidebar: which nav groups the viewer folded away. A per-browser
// convenience kept in localStorage, read through useSyncExternalStore so the
// server render (nothing folded) and the client agree.
const FOLDED_KEY = "bg-admin-nav-folded";
const FOLDED_EVENT = "bg-admin-nav-folded-change";
function readFolded(): string {
  try {
    return localStorage.getItem(FOLDED_KEY) ?? "[]";
  } catch {
    return "[]";
  }
}
function subscribeFolded(cb: () => void) {
  window.addEventListener(FOLDED_EVENT, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(FOLDED_EVENT, cb);
    window.removeEventListener("storage", cb);
  };
}
function parseFolded(raw: string): string[] {
  try {
    const v = JSON.parse(raw);
    return Array.isArray(v) ? v.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
}

/** Sidebar section the current page lives under (admin breadcrumb). */
function getPageSection(sections: NavSection[], pathname: string): string | null {
  const sec = sections.find((s) => s.items.some((i) => pathname === i.href || pathname.startsWith(`${i.href}/`)));
  return sec?.section && sec.section !== "Overview" ? sec.section : null;
}

const NOTIF_CATEGORY_META: Record<string, { label: string; icon: IconName; tone: string }> = {
  payment: { label: "Payments", icon: "wallet", tone: "success" },
  collaboration: { label: "Collabs", icon: "collab", tone: "gold" },
  campaign: { label: "Campaigns", icon: "campaigns", tone: "info" },
  message: { label: "Messages", icon: "chat", tone: "info" },
  announcement: { label: "Announcements", icon: "marketing", tone: "gold" },
  support: { label: "Support", icon: "info", tone: "info" },
  account: { label: "Account", icon: "shield", tone: "gold" },
  // Admin-only pending-task categories (see app/admin/layout.tsx).
  approvals: { label: "Approvals", icon: "checkCircle", tone: "gold" },
  verifications: { label: "Verifications", icon: "shield", tone: "info" },
  withdrawals: { label: "Payouts", icon: "wallet", tone: "success" },
};

const NOTIF_CATEGORY_LINK: Record<string, string> = {
  payment: "wallet",
  collaboration: "collaborations",
  campaign: "campaigns",
  message: "chat",
  support: "support",
  approvals: "approvals",
  verifications: "verifications",
  withdrawals: "withdrawals",
};

export interface ShellNotification {
  id: string;
  category: string;
  title: string;
  sub: string | null;
  unread: boolean;
  time: string;
  /** Opens this page instead of the category's. */
  link?: string | null;
}

export interface ShellBranding {
  name: string;
  logoUrl: string | null;
  tagline: string | null;
}

export function AppShell(props: {
  /** Brand portal: workspace switcher (own brand, team workspaces, agency client brands). */
  workspace?: { currentId: string; options: SwitcherOption[]; canAddClient: boolean };
  /** Console-style portals (Sales): the line under the workspace name. */
  workspaceSub?: string;
  /** Admin team role (null = super admin). */
  adminRole?: AdminRole | null;
  /** Admin → Settings → Branding (sidebar logo, name, tagline). */
  branding?: ShellBranding;
  role: AccountType;
  name: string;
  avatarUrl?: string | null;
  walletBalance: number;
  /** Credits balance shown next to the wallet in the top bar. */
  credits?: number;
  /** Account whose credits / wallet the top bar shows (kept live after any action). */
  balanceProfileId?: string;
  /** Active membership plan (creator / brand): name and days left; null = no plan. */
  plan?: { name: string; daysLeft: number } | null;
  /** Viewer country — the wallet chip shows the balance in its currency. */
  country?: string | null;
  notifications: ShellNotification[];
  /** Nav item id -> count, for the small badge next to that sidebar link
   *  (e.g. unread chats, pending applications). Zero/undefined = no badge. */
  navBadges?: Record<string, number>;
  /** Access Control: route → "off" (hidden), "locked" (lock icon until unlocked) or "plan" (lock icon: not in the member's plan). */
  navLocks?: Record<string, "off" | "locked" | "plan">;
  /** Creators not verified yet: every section except Verification is locked behind a popup. */
  verificationGate?: GateStatus | null;
  /** No membership plan yet (brand or creator): only the general sections open. */
  membershipGate?: boolean;
  /** Live admin announcements / maintenance notice shown above the page. */
  banners?: ShellBanner[];
  /** Auto sign-out after this many idle minutes (admin setting). */
  idleTimeoutMinutes?: number;
  /** Overrides the role name shown in the shell (e.g. "Agency" for a brand account). */
  roleLabel?: string;
  /** Brand Portal served at /agency/… for agencies (links and the current path map between the two). */
  pathBase?: "agency";
  /** Nav item id → label, e.g. brandProfile → "Agency Profile". */
  navLabels?: Record<string, string>;
  /** Admin only: core integrations connected vs total (topbar status pill). */
  systemStatus?: { connected: number; total: number };
  /** Extra control shown in the top bar, before the status pill (admin location picker). */
  topbarExtra?: ReactNode;
  /** Tutorials: the floating "Watch how" button for the current page. */
  help?: ReactNode;
  children: ReactNode;
}) {
  return (
    <SearchProvider>
      <AppShellInner {...props} />
    </SearchProvider>
  );
}

function AppShellInner({
  workspace,
  workspaceSub,
  adminRole,
  branding,
  role,
  name,
  avatarUrl,
  walletBalance,
  credits,
  balanceProfileId,
  plan,
  country,
  notifications,
  navBadges = {},
  navLocks = {},
  verificationGate = null,
  membershipGate = false,
  banners = [],
  idleTimeoutMinutes,
  roleLabel,
  pathBase,
  navLabels,
  systemStatus,
  topbarExtra,
  help,
  children,
}: {
  workspace?: { currentId: string; options: SwitcherOption[]; canAddClient: boolean };
  workspaceSub?: string;
  adminRole?: AdminRole | null;
  branding?: ShellBranding;
  role: AccountType;
  name: string;
  avatarUrl?: string | null;
  walletBalance: number;
  /** Credits balance shown next to the wallet in the top bar. */
  credits?: number;
  /** Account whose credits / wallet the top bar shows (kept live after any action). */
  balanceProfileId?: string;
  /** Active membership plan (creator / brand): name and days left; null = no plan. */
  plan?: { name: string; daysLeft: number } | null;
  /** Viewer country — the wallet chip shows the balance in its currency. */
  country?: string | null;
  notifications: ShellNotification[];
  navBadges?: Record<string, number>;
  /** Access Control: route → "off" (hidden from the sidebar) or "locked" (lock icon until unlocked). */
  navLocks?: Record<string, "off" | "locked" | "plan">;
  /** Creators not verified yet: every section except Verification is locked behind a popup. */
  verificationGate?: GateStatus | null;
  /** Brand with no membership plan: only the general sections open. */
  membershipGate?: boolean;
  banners?: ShellBanner[];
  idleTimeoutMinutes?: number;
  roleLabel?: string;
  pathBase?: "agency";
  navLabels?: Record<string, string>;
  systemStatus?: { connected: number; total: number };
  topbarExtra?: ReactNode;
  /** Tutorials: the floating "Watch how" button for the current page. */
  help?: ReactNode;
  children: ReactNode;
}) {
  const rawPathname = usePathname();
  // Agencies browse /agency/… — everything below compares Brand Portal routes.
  const agency = pathBase === "agency";
  const pathname = agency ? toBrandPath(rawPathname) : rawPathname;
  /** A Brand Portal href as this viewer's URL. */
  const pub = (href: string) => (agency ? toAgencyPath(href) : href);
  const base = agency ? "agency" : role;
  const adminSearchRef = useRef<HTMLInputElement>(null);
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  // Sub-menus the viewer folded by hand — remembered only for the page they are on,
  // so moving to any other menu closes (or reopens) them on its own.
  const [subToggle, setSubToggle] = useState<{ path: string; ids: string[] }>({ path: "", ids: [] });
  const balances = useLiveBalances(credits !== undefined ? balanceProfileId : undefined, { credits: credits ?? 0, wallet: walletBalance });
  const [openPanel, setOpenPanel] = useState<"notif" | "profile" | null>(null);
  const [notifFilter, setNotifFilter] = useState<string>("all");
  // Admin team roles: only the sections this admin can open.
  const sections = role === "admin"
    ? NAV_CONFIG[role].map((s) => ({ ...s, items: s.items.filter((i) => adminCanAccess(adminRole, i.href)) })).filter((s) => s.items.length > 0)
    : navLabels
      ? NAV_CONFIG[role].map((s) => ({ ...s, items: s.items.map((i) => (navLabels[i.id] ? { ...i, label: navLabels[i.id] } : i)) }))
      : NAV_CONFIG[role];
  const pageTitle = getPageTitle(sections, pathname);
  const unreadCount = notifications.filter((n) => n.unread).length;
  const notifCategories = Array.from(new Set(notifications.map((n) => n.category)));
  const notifCounts = notifications.reduce<Record<string, number>>((acc, n) => {
    acc[n.category] = (acc[n.category] ?? 0) + 1;
    return acc;
  }, {});
  const filteredNotifs = notifFilter === "all" ? notifications : notifications.filter((n) => n.category === notifFilter);
  // Admins have no wallet or public profile of their own — their account
  // menu points at platform settings instead.
  const isAdmin = role === "admin";
  // Sales uses the same console chrome as Admin (tiles, folding groups, breadcrumbs).
  const collapsedSubs = subToggle.path === pathname ? subToggle.ids : [];
  const toggleSub = (id: string) =>
    setSubToggle((s) => {
      const ids = s.path === pathname ? s.ids : [];
      return { path: pathname, ids: ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id] };
    });
  const consoleChrome = isAdmin || role === "sales";
  const pageSection = consoleChrome ? getPageSection(sections, pathname) : null;
  // Every portal highlights the menu item for the page being viewed, including its inner pages (e.g. a single campaign).
  const activeHref = getActiveHref(sections, pathname);
  const foldedSections = parseFolded(useSyncExternalStore(subscribeFolded, readFolded, () => "[]"));
  function toggleSection(section: string) {
    const next = foldedSections.includes(section) ? foldedSections.filter((s) => s !== section) : [...foldedSections, section];
    try {
      localStorage.setItem(FOLDED_KEY, JSON.stringify(next));
    } catch {
      // Storage blocked — folding just won't be remembered.
    }
    window.dispatchEvent(new Event(FOLDED_EVENT));
  }
  const pendingIntegrations = systemStatus ? systemStatus.total - systemStatus.connected : 0;
  // Chat and the email builder open full screen (Teams / WhatsApp style): no portal
  // sidebar or topbar; their own bar has a Back button to the last portal page.
  const focusMode = !isAdmin && /^\/(creator\/chat|brand\/chat|brand\/email-editor|brand\/message-editor)(\/|$)/.test(pathname);
  // Captive Portal and the WhatsApp / Email suites get the plainer, hand-made look (handmade.css).
  // AI Content Studio (and its email / message editors) keeps the site's standard look:
  // stat cards, pill tabs — the same as the local demo.
  const handmade = /^\/brand\/(wifi|loyalty|google-business|marketing)(\/|$)/.test(pathname);
  // Phones: a bottom tab bar in every portal (the rest of the menu sits behind "More").
  const tabs = hasMobileTabs(role)
    ? tabsFor(role, (href) => navLocks[href] !== "off" && (role !== "admin" || adminCanAccess(adminRole, href)))
    : [];
  const showTabBar = tabs.length > 0 && !focusMode;

  // Keep the highlighted item in view when the sidebar is taller than the screen.
  useEffect(() => {
    document.querySelector(".sidebar .nav-subitem.active, .sidebar .nav-item.active")?.scrollIntoView({ block: "nearest" });
  }, [pathname]);

  // The phone menu closes on any page change and on Escape.
  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);
  useEffect(() => {
    if (!mobileOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setMobileOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mobileOpen]);

  useEffect(() => {
    if (isAdmin || focusMode) return;
    try {
      sessionStorage.setItem(LAST_PORTAL_PATH_KEY, rawPathname);
    } catch {
      // Storage blocked — Back from chat goes to the dashboard instead.
    }
  }, [isAdmin, focusMode, rawPathname]);

  // Admin: "/" jumps to the user search, like most SaaS consoles.
  useEffect(() => {
    if (!consoleChrome) return;
    function onKey(e: KeyboardEvent) {
      const t = e.target as HTMLElement | null;
      if (e.key !== "/" || e.metaKey || e.ctrlKey || t?.closest("input, textarea, select, [contenteditable]")) return;
      e.preventDefault();
      adminSearchRef.current?.focus();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [consoleChrome]);

  return (
    <div
      id="app"
      // Every portal wears the console skin (admin-console.css); shell-admin
      // keeps admin-only pages (e.g. Access Control) scoped to admins.
      className={["shell-console", isAdmin ? "shell-admin" : "", role === "creator" ? "portal-creator" : role === "brand" ? "portal-brand" : "", focusMode ? "app-focus" : "", showTabBar ? "has-tabbar" : ""].filter(Boolean).join(" ")}
      style={{ display: "flex" }}
    >
      {agency && <AgencyLinks />}
      {/* Phones: tap outside the menu to close it. */}
      {mobileOpen && <div className="sidebar-backdrop" onClick={() => setMobileOpen(false)} aria-hidden />}
      {/* A folded desktop sidebar must not carry over to the phone menu, which always shows full labels. */}
      <aside className={`sidebar${collapsed && !mobileOpen ? " collapsed" : ""}${mobileOpen ? " mobile-open" : ""}`}>
        <button type="button" className="sidebar-close" onClick={() => setMobileOpen(false)} aria-label="Close menu">
          <Icon name="close" size={18} />
        </button>
        <div className="sidebar-brand">
          {branding?.logoUrl ? (
            <div className="mark has-logo" style={{ backgroundImage: `url('${branding.logoUrl}')` }} aria-hidden />
          ) : !branding?.name || branding.name === "BrandGills" ? (
            // The BrandGills AI logo; the gold "AI" mark stands in when the sidebar is folded.
            <div className="mark has-logo brand-ai-mark" aria-hidden />
          ) : (
            <div className="mark">{initialsOf(branding.name)}</div>
          )}
          <div className="brand-text">
            {!branding?.logoUrl && (!branding?.name || branding.name === "BrandGills") ? (
              <BrandLogo className="sidebar-logo" tone="onDark" priority />
            ) : (
              <div className="name">
                {branding?.name || "BrandGills"}
                <span style={{ color: "var(--color-gold)" }}>.</span>
              </div>
            )}
            <div className="tag">{isAdmin ? "Admin Console" : branding?.tagline || "AI Marketing Platform"}</div>
          </div>
        </div>
        {role === "sales" ? (
          <div className="admin-workspace">
            <span className="admin-workspace-icon">
              <Icon name={isAdmin ? "admin" : "sales"} size={14} />
            </span>
            <div className="admin-workspace-text">
              <b>{isAdmin ? "Platform HQ" : "Sales Workspace"}</b>
              <span>{!isAdmin ? workspaceSub ?? "Referral sales" : adminRole && adminRole !== "super" ? `${ADMIN_ROLE_META[adminRole].label} access` : "Full admin access"}</span>
            </div>
            <span className="admin-workspace-live" title="Live" />
          </div>
        ) : (
          role === "creator" ? (
            <Link href="/creator/profile" className="creator-side-me">
              <span className="cs-ring md">
                <span className="cs-ring-in">
                  <span className="cs-ph" style={avatarUrl ? { backgroundImage: `url('${avatarUrl}')` } : undefined}>
                    {!avatarUrl && <Icon name="creators" size={16} />}
                  </span>
                </span>
              </span>
              <span className="creator-side-me-text">
                <b>{name}</b>
                <span>View profile</span>
              </span>
            </Link>
          ) : (
            !isAdmin &&
            (workspace && workspace.options.length > 0 ? (
              <WorkspaceSwitcher currentId={workspace.currentId} options={workspace.options} canAddClient={workspace.canAddClient} collapsed={collapsed} />
            ) : (
              <div className="sidebar-role-chip">Viewing as {roleLabel ?? ROLE_LABEL[role]}</div>
            ))
          )
        )}
        {plan !== undefined && (role === "creator" || role === "brand") && (
          <Link href={`/${base}/membership`} className={`side-plan${plan ? " on" : ""}`} title={plan ? "Your active membership plan" : "Choose a membership plan"}>
            <Icon name="loyalty" size={13} />
            <span className="side-plan-text">
              <b>{plan ? plan.name : "No active plan"}</b>
              <small>{plan ? `${plan.daysLeft} day${plan.daysLeft === 1 ? "" : "s"} left` : "Choose a plan to unlock more"}</small>
            </span>
          </Link>
        )}
        <nav className="sidebar-nav">
          {sections.map((sec, secIndex) => {
            // Admin: groups fold away; the group holding the current page
            // always stays open.
            const holdsActive = sec.items.some((i) => i.href === activeHref);
            const folded = isAdmin && !collapsed && !!sec.section && !holdsActive && foldedSections.includes(sec.section);
            return (
            <div key={sec.section || `_${secIndex}`} className={consoleChrome ? `nav-group${folded ? " folded" : ""}` : undefined}>
              {sec.section &&
                (consoleChrome ? (
                  <button
                    type="button"
                    className="sidebar-section-label nav-group-toggle"
                    aria-expanded={!folded}
                    onClick={() => !holdsActive && toggleSection(sec.section)}
                    disabled={holdsActive}
                  >
                    <span>{sec.section}</span>
                    <Icon name="chevronDown" size={12} className="nav-group-chevron" />
                  </button>
                ) : (
                  <div className="sidebar-section-label">{sec.section}</div>
                ))}
              {!folded && sec.items.filter((item) => navLocks[item.href] !== "off").map((item) => {
                const inside = item.href === activeHref;
                // A sub-page the viewer is on: it takes the highlight, not its parent.
                const activeSub = item.subItems?.filter((s) => s.href && (pathname === s.href || pathname.startsWith(`${s.href}/`))).sort((a, b) => (b.href?.length ?? 0) - (a.href?.length ?? 0))[0];
                const active = inside && !activeSub;
                // Sub-menus show inside their section, or everywhere when the item asks for it.
                const showSubs = inside || pathname.startsWith(`${item.href}/`) || !!item.subsAlwaysOpen;
                const subsOpen = !!item.subItems && showSubs && !collapsedSubs.includes(item.id) && !collapsed;
                const badgeCount = item.id === "notifications" ? unreadCount : navBadges[item.id] ?? 0;
                return (
                  <div key={item.id} className={item.subItems ? "nav-has-subs" : undefined}>
                    <Link
                      href={pub(item.href)}
                      className={`nav-item${active ? " active" : ""}`}
                      onClick={(e) => {
                        // Already on this menu's own page: the click folds / unfolds its sub-menu.
                        if (item.subItems && !collapsed && pathname === item.href) {
                          e.preventDefault();
                          toggleSub(item.id);
                          return;
                        }
                        setMobileOpen(false);
                      }}
                      title={collapsed ? item.label : undefined}
                    >
                      <span className="nav-ic-tile">
                        <Icon name={item.icon} size={15} className="nav-ic" />
                      </span>
                      <span className="label">{item.label}</span>
                      {item.tag && <span className="nav-tag">{item.tag}</span>}
                      {badgeCount > 0 && <span className="nav-badge">{badgeCount}</span>}
                      {navLocks[item.href] === "locked" && (
                        <span className="nav-lock" title="Unlock with credits">
                          <Icon name="lock" size={12} />
                        </span>
                      )}
                      {navLocks[item.href] === "plan" && (
                        <span className="nav-lock" title="Not included in your plan">
                          <Icon name="lock" size={12} />
                        </span>
                      )}
                      {verificationGate && !isGatePathAllowed(role, item.href) && (
                        <span className="nav-lock" title="Unlocks after verification">
                          <Icon name="lock" size={12} />
                        </span>
                      )}
                      {!verificationGate && membershipGate && !isGeneralPath(role, item.href) && (
                        <span className="nav-lock" title="Unlocks with a membership plan">
                          <Icon name="lock" size={12} />
                        </span>
                      )}
                    </Link>
                    {item.subItems && !collapsed && showSubs && (
                      <button
                        type="button"
                        className={`nav-sub-toggle${subsOpen ? " open" : ""}`}
                        aria-expanded={subsOpen}
                        aria-label={`${subsOpen ? "Collapse" : "Expand"} ${item.label}`}
                        onClick={() => toggleSub(item.id)}
                      >
                        <Icon name="chevronDown" size={13} />
                      </button>
                    )}
                    {subsOpen && item.subItems && (
                      <div className="nav-subitems">
                        {item.subItems.map((sub) => (
                          <Link
                            key={sub.id}
                            href={pub(sub.href ?? `${item.href}#${sub.hash}`)}
                            className={`nav-subitem${activeSub?.id === sub.id ? " active" : ""}`}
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
            );
          })}
        </nav>
        {consoleChrome && (
          <div className="admin-sidebar-user">
            <div className="avatar sz-28" style={avatarUrl ? { backgroundImage: `url('${avatarUrl}')` } : undefined}>
              {!avatarUrl && <Icon name="creators" size={16} />}
            </div>
            <div className="admin-sidebar-user-meta">
              <b>{name}</b>
              <span>{isAdmin ? "Administrator" : roleLabel ?? ROLE_LABEL[role]}</span>
            </div>
          </div>
        )}
        {/* Always reachable from the menu, so phones don't depend on the top-bar profile menu. */}
        <div className="sidebar-foot">
          <form action={logoutAction} className="sidebar-logout">
            <button type="submit" title="Log Out">
              <Icon name="logout" size={16} />
              <span>Log Out</span>
            </button>
          </form>
          {/* Phones: the light/dark switch lives here so the top bar has room for the title. */}
          <span className="sidebar-theme">
            <ThemeToggle />
          </span>
        </div>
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
          {consoleChrome ? (
            <>
              <nav className="admin-crumbs" aria-label="Breadcrumb">
                <Link href={isAdmin ? "/admin/dashboard" : "/sales/dashboard"} className="admin-crumb-root">
                  {isAdmin ? "Admin" : "Sales"}
                </Link>
                {pageSection && (
                  <>
                    <Icon name="chevronRight" size={12} />
                    <span className="admin-crumb-mid">{pageSection}</span>
                  </>
                )}
                <Icon name="chevronRight" size={12} />
                <h1 className="topbar-title">{pageTitle}</h1>
              </nav>
              <form action={isAdmin ? "/admin/users" : "/sales/customers"} method="get" className="admin-topbar-search" role="search">
                <Icon name="search" size={14} />
                <input ref={adminSearchRef} name="q" placeholder={isAdmin ? "Search users by name, username or mobile" : "Search my clients"} aria-label={isAdmin ? "Search users" : "Search clients"} />
                <kbd>/</kbd>
              </form>
            </>
          ) : (
            <h1 className="topbar-title">{pageTitle}</h1>
          )}
          <div className="topbar-actions">
            {(role === "creator" || role === "brand") && <SearchPalette />}
            {(isAdmin || role === "sales") && topbarExtra}
            {isAdmin && systemStatus && (
              <Link
                href="/admin/settings#integrations"
                className={`admin-status-pill ${pendingIntegrations === 0 ? "ok" : "warn"}`}
                title="Integration status"
              >
                <span className="admin-status-dot" />
                <span className="hide-mobile">
                  {pendingIntegrations === 0
                    ? "All systems live"
                    : `${pendingIntegrations} integration${pendingIntegrations === 1 ? "" : "s"} pending`}
                </span>
              </Link>
            )}
            <ThemeToggle />
            {!consoleChrome && (
              <>
                {credits !== undefined && (
                  <Link href={`/${base}/credits`} className="wallet-chip credits-chip" title="Credits balance — used for unlocks and AI tools">
                    <span className="coin">
                      <Icon name="ai" size={13} />
                    </span>
                    <span className={balances.bumped ? "bal-bump" : undefined}>{balances.credits.toLocaleString("en-IN")}</span>
                    <span className="chip-label hide-mobile">credits</span>
                  </Link>
                )}
                <Link href={`/${base}/wallet`} className="wallet-chip" title={`Wallet balance in ${currencyForCountry(country).code}`}>
                  <span className="coin">
                    <CurrencyGlyph country={country} size={13} />
                  </span>
                  <span>{fmtNumber(Math.round(inrToLocal(credits !== undefined ? balances.wallet : walletBalance, country)))}</span>
                </Link>
              </>
            )}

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
                          const href = n.link ? n.link : role === "sales" ? `/sales/${n.category === "payment" ? "commissions" : "notifications"}` : `/${base}/${NOTIF_CATEGORY_LINK[n.category] ?? "notifications"}`;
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
                      <Link href={`/${base}/notifications`} className="link" onClick={() => setOpenPanel(null)}>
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
                  {!avatarUrl && <Icon name="creators" size={16} />}
                </div>
                <div className="profile-meta hide-mobile">
                  <div className="pname">{name}</div>
                  <div className="prole" title={roleLabel ?? ROLE_LABEL[role]}>{roleLabel ?? ROLE_LABEL[role]}</div>
                </div>
                <Icon name="chevronDown" size={14} />
              </div>
              {openPanel === "profile" && (
                <div className="dropdown-panel" style={{ width: 240 }}>
                  <div className="dropdown-header">
                    <h4>{name}</h4>
                    {plan !== undefined && (role === "creator" || role === "brand") && (
                      <Link href={`/${base}/membership`} className={`menu-plan${plan ? " on" : ""}`} onClick={() => setOpenPanel(null)}>
                        <Icon name="loyalty" size={12} />
                        <span>{plan ? `${plan.name} · ${plan.daysLeft}d left` : "No active plan — choose one"}</span>
                      </Link>
                    )}
                  </div>
                  {isAdmin ? (
                    <Link href="/admin/settings" className="menu-item" onClick={() => setOpenPanel(null)}>
                      <Icon name="settings" size={15} /> Platform Settings
                    </Link>
                  ) : (
                    <>
                      <Link href={`/${base}/profile`} className="menu-item" onClick={() => setOpenPanel(null)}>
                        <Icon name="creators" size={15} /> My Profile
                      </Link>
                      {role !== "sales" && (
                        <>
                          <Link href={`/${base}/wallet`} className="menu-item" onClick={() => setOpenPanel(null)}>
                            <Icon name="wallet" size={15} /> Wallet
                          </Link>
                          <Link href={`/${base}/credits`} className="menu-item" onClick={() => setOpenPanel(null)}>
                            <Icon name="ai" size={15} /> My Credits
                          </Link>
                        </>
                      )}
                      <Link href={`/${base}/support`} className="menu-item" onClick={() => setOpenPanel(null)}>
                        <Icon name="info" size={15} /> Help & Support
                      </Link>
                    </>
                  )}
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

        <main className={handmade ? "content hm" : "content"} onClick={() => openPanel && setOpenPanel(null)}>
          <AnnouncementBar banners={banners} />
          {/* Back from Stripe's payment page: confirm the payment and say how it went. */}
          <Suspense fallback={null}>
            <StripeReturn />
          </Suspense>
          {children}
        </main>
        {help}
        {showTabBar && (
          <MobileTabBar tabs={tabs} pathname={pathname} resolve={pub} badges={navBadges} onMore={() => setMobileOpen((v) => !v)} moreOpen={mobileOpen} />
        )}
        {idleTimeoutMinutes ? <IdleLogout minutes={idleTimeoutMinutes} /> : null}
        {verificationGate && <VerificationGate status={verificationGate} name={name} portal={role === "brand" ? "brand" : "creator"} />}
        {!verificationGate && membershipGate && <VerificationGate kind="membership" status="unverified" name={name} portal={role === "creator" ? "creator" : "brand"} />}
      </div>
    </div>
  );
}
