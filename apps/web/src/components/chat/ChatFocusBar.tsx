"use client";

import { useRouter } from "next/navigation";
import { Icon, type IconName } from "@/components/icons/Icon";
import { ThemeToggle } from "@/components/shell/ThemeToggle";

/** sessionStorage key AppShell keeps pointed at the last non-chat page. */
export const LAST_PORTAL_PATH_KEY = "bg-last-portal-path";

// Top bar of the full-screen pages (Chat, AI Studio — like Teams / WhatsApp Web): the portal's
// sidebar and topbar are hidden on these routes, so this is the way back.
export function ChatFocusBar({ portal, title, sub, icon = "chatDouble", className }: { portal: "creator" | "brand"; title: string; sub: string; icon?: IconName; className?: string }) {
  const router = useRouter();

  function goBack() {
    let target = `/${portal}/dashboard`;
    try {
      const last = sessionStorage.getItem(LAST_PORTAL_PATH_KEY);
      if (last && last.startsWith(`/${portal}/`)) target = last;
    } catch {
      // Storage blocked — fall back to the dashboard.
    }
    router.push(target);
  }

  return (
    <header className={`chat-focus-bar${className ? ` ${className}` : ""}`}>
      <button type="button" className="chat-focus-back" onClick={goBack}>
        <Icon name="chevronLeft" size={16} />
        <span>Back to portal</span>
      </button>
      <div className="chat-focus-title">
        <span className="chat-focus-mark">
          <Icon name={icon} size={16} />
        </span>
        <div>
          <b>{title}</b>
          <small>{sub}</small>
        </div>
      </div>
      <div className="chat-focus-right">
        <ThemeToggle />
        <span className="chat-focus-live">
          <i /> Live
        </span>
      </div>
    </header>
  );
}
