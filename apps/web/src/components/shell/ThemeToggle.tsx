"use client";

import { useSyncExternalStore } from "react";
import { Icon } from "@/components/icons/Icon";

// The theme lives on <html data-theme="light"> (dark = no attribute; dark is
// the default). Reading it through useSyncExternalStore keeps the switch in
// step with the page without a setState-in-effect.
const THEME_EVENT = "bg-theme-change";
function subscribe(cb: () => void) {
  window.addEventListener(THEME_EVENT, cb);
  return () => window.removeEventListener(THEME_EVENT, cb);
}
const readIsLight = () => document.documentElement.getAttribute("data-theme") === "light";

export function ThemeToggle() {
  const isLight = useSyncExternalStore(subscribe, readIsLight, () => false);

  function toggle() {
    const next = !isLight;
    try {
      localStorage.setItem("bg-theme", next ? "light" : "dark");
    } catch {
      // Storage blocked — the switch still works for this page view.
    }
    if (next) document.documentElement.setAttribute("data-theme", "light");
    else document.documentElement.removeAttribute("data-theme");
    window.dispatchEvent(new Event(THEME_EVENT));
  }

  return (
    <button
      className="theme-switch"
      type="button"
      role="switch"
      aria-checked={isLight}
      onClick={toggle}
      title={isLight ? "Switch to dark mode" : "Switch to light mode"}
      aria-label={isLight ? "Switch to dark mode" : "Switch to light mode"}
    >
      <span className="theme-switch-icon">
        <Icon name="moon" size={12} />
      </span>
      <span className="theme-switch-icon">
        <Icon name="sun" size={12} />
      </span>
      <span className="theme-switch-thumb">
        <Icon name={isLight ? "sun" : "moon"} size={12} />
      </span>
    </button>
  );
}
