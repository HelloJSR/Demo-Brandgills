"use client";

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Icon, type IconName } from "@/components/icons/Icon";
import { STUDIO_CREATE_EVENT, type StudioCreateKind } from "@/components/content-studio/StudioBits";
import { MESSAGES_SUBPATH } from "@/lib/content-studio/paths";
import { AI_MARKETING_LIVE } from "@/lib/ai-marketing";
import { useAiTools } from "@/components/ai/useAiTools";

// The frame around every AI Content Studio page: a compact title, then one row with the
// Content Calendar / Emails / Messaging tabs (sliding pill) and the "Create" split button.
// Email campaigns live in Emails and WhatsApp campaigns in Messaging (no separate Campaigns tab).
// Search is the app's own (top bar, Ctrl+K), so the studio has no second search box.

type TabId = "calendar" | "emails" | "messaging";

const TABS: { id: TabId; label: string; icon: IconName; path: string }[] = [
  { id: "calendar", label: "Content Calendar", icon: "calendar", path: "" },
  { id: "emails", label: "Emails", icon: "mail", path: "/emails" },
  { id: "messaging", label: "Messaging", icon: "chatDouble", path: "/messaging" },
];

const HERO: Record<TabId, { title: ReactNode; sub: string; create: string; kind: StudioCreateKind }> = {
  calendar: {
    title: "Content Calendar",
    sub: "Every campaign across your channels on one calendar. Drag a card to move it.",
    create: "Create content",
    kind: "campaign",
  },
  emails: {
    title: "Emails",
    sub: "Send email campaigns to your customers, see how they did, and manage your templates.",
    create: "Create email",
    kind: "email",
  },
  messaging: {
    title: "WhatsApp messages",
    sub: "Send WhatsApp campaigns, see how they did, and manage your messages and contacts.",
    create: "Create message",
    kind: "message",
  },
};

type CreateKind = StudioCreateKind | "ai" | "send-email" | "send-wa";
type MenuRow = [CreateKind, IconName, string, string, string];

const CREATE_MENU: MenuRow[] = [
  ["campaign", "calendar", "Plan content", "On the calendar, any channel", "social"],
  ["email", "mail", "Email template", "Reusable email with live preview", "email"],
  ["message", "chatDouble", "WhatsApp message", "Reviewed by WhatsApp", "whatsapp"],
  ["send-email", "send", "Email campaign", "Send an email template to customers", "email"],
  ["send-wa", "send", "WhatsApp campaign", "Send an approved message to contacts", "whatsapp"],
  ["ai", "ai", "Plan with AI", "AI drafts the next few weeks", "ads"],
];

const KIND_TAB: Record<StudioCreateKind, TabId> = { campaign: "calendar", email: "emails", message: "messaging" };

export interface StudioShellProps {
  /** The studio's address in this portal: /brand/ai-studio, or /agency/ai-studio for agencies. */
  basePath: string;
  counts: { calendar: number; emails: number; messaging: number };
  /** Viewers can look around but not create. */
  canCreate: boolean;
  children: ReactNode;
}

export function StudioShell(props: StudioShellProps) {
  const pathname = usePathname();
  // AI Tools (…/ai), Media Studio (…/media) and the New campaign wizard (…/campaigns) have their own
  // layouts, so the calendar header steps aside there.
  if (["/ai", "/media", "/campaigns"].some((p) => pathname === props.basePath + p || pathname.startsWith(`${props.basePath + p}/`))) return <>{props.children}</>;
  return <StudioFrame {...props} />;
}

function StudioFrame({ basePath, counts, canCreate, children }: StudioShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const tab: TabId = TABS.slice(1).find((t) => pathname === basePath + t.path || pathname.startsWith(`${basePath + t.path}/`))?.id ?? "calendar";
  const hero = HERO[tab];
  const [menu, setMenu] = useState(false);
  const aiOn = useAiTools();
  const [stuck, setStuck] = useState(false);
  const tabsRef = useRef<HTMLDivElement>(null);
  const pillRef = useRef<HTMLSpanElement>(null);
  const hrefOf = (id: TabId) => basePath + (TABS.find((t) => t.id === id)?.path ?? "");

  // The pill slides under the active tab.
  useLayoutEffect(() => {
    const place = () => {
      const on = tabsRef.current?.querySelector<HTMLElement>("a[aria-current='page']");
      const pill = pillRef.current;
      if (!on || !pill) return;
      pill.style.width = `${on.offsetWidth}px`;
      pill.style.transform = `translateX(${on.offsetLeft - 4}px)`;
    };
    place();
    window.addEventListener("resize", place);
    document.fonts?.ready.then(place).catch(() => {});
    return () => window.removeEventListener("resize", place);
  }, [tab]);

  // In the portal the page scrolls inside .content (below the topbar), not the window.
  const navRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const box = navRef.current?.closest<HTMLElement>(".content");
    const top = () => (box ? box.scrollTop : window.scrollY);
    const onScroll = () => setStuck(top() > 120);
    const target: HTMLElement | Window = box ?? window;
    target.addEventListener("scroll", onScroll, { passive: true });
    return () => target.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    if (!menu) return;
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !(e.target as Element | null)?.closest?.(".st-split")) setMenu(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [menu]);

  /** Opens a create flow: on this page right away, on another page once it loads. */
  const create = (kind: CreateKind) => {
    setMenu(false);
    // Email and WhatsApp campaigns are made in the New campaign wizard.
    if (kind === "send-email") return router.push(`${basePath}/campaigns/new?ch=email`);
    if (kind === "send-wa") return router.push(`${basePath}/campaigns/new?ch=whatsapp`);
    // A WhatsApp message is made on the Messages page, which sits below the campaigns list
    // while campaigns are open (lib/content-studio/paths.ts).
    if (kind === "message") {
      const messages = basePath + MESSAGES_SUBPATH;
      if (pathname === messages) window.dispatchEvent(new CustomEvent(STUDIO_CREATE_EVENT, { detail: kind }));
      else router.push(`${messages}?create=message`);
      return;
    }
    const target: TabId = kind === "ai" ? "calendar" : KIND_TAB[kind];
    if (target === tab) {
      window.dispatchEvent(new CustomEvent(STUDIO_CREATE_EVENT, { detail: kind === "ai" ? "ai" : kind }));
      return;
    }
    router.push(`${hrefOf(target)}?create=${kind}`);
  };

  return (
    <div className="st">
      <header className="st-hero">
        <div className="st-hero-tt">
          <h1>{hero.title}</h1>
        </div>
      </header>

      <nav ref={navRef} className={`st-nav${stuck ? " stuck" : ""}`} aria-label="AI Content Studio">
        <div className="st-tabs" ref={tabsRef}>
          <span className="st-pill" ref={pillRef} aria-hidden />
          {TABS.map((t) => (
            <Link key={t.id} href={hrefOf(t.id)} aria-current={t.id === tab ? "page" : undefined} className={t.id === tab ? "on" : undefined}>
              {t.label}
              <span className="st-n">{counts[t.id]}</span>
            </Link>
          ))}
        </div>
        <span className="st-sp" />
        {canCreate && (
          <div className="st-split">
            <button type="button" className="btn st-btn-ink" onClick={() => create(hero.kind)}>
              <Icon name="plus" size={16} />
              {hero.create}
            </button>
            <button type="button" className="btn st-btn-ink st-caret" aria-label="More ways to create" aria-haspopup="menu" aria-expanded={menu} onClick={() => setMenu((m) => !m)}>
              <Icon name="chevronDown" size={15} />
            </button>
            {menu && (
              <div className="st-menu" role="menu">
                {CREATE_MENU
                  .filter(([kind]) => (aiOn || kind !== "ai") && (AI_MARKETING_LIVE || kind !== "send-wa"))
                  .map(([kind, icon, label, sub, tone]) => (
                  <button key={kind} type="button" role="menuitem" onClick={() => create(kind)}>
                    <span className={`ccal-chan ccal-chan-${tone} st-menu-ic`}>
                      <Icon name={icon} size={14} />
                    </span>
                    <span>
                      {label}
                      <small>{sub}</small>
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </nav>

      {children}

    </div>
  );
}

