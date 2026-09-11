"use client";

import { useEffect, useState } from "react";
import { Icon } from "@/components/icons/Icon";

export function ThemeToggle() {
  const [isLight, setIsLight] = useState(false);

  useEffect(() => {
    setIsLight(document.documentElement.getAttribute("data-theme") === "light");
  }, []);

  function toggle() {
    const next = !isLight;
    setIsLight(next);
    if (next) {
      document.documentElement.setAttribute("data-theme", "light");
      localStorage.setItem("bg-theme", "light");
    } else {
      document.documentElement.removeAttribute("data-theme");
      localStorage.setItem("bg-theme", "dark");
    }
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
