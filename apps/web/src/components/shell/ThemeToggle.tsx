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
      className="icon-btn"
      type="button"
      onClick={toggle}
      title={isLight ? "Switch to dark mode" : "Switch to light mode"}
      aria-label={isLight ? "Switch to dark mode" : "Switch to light mode"}
    >
      <Icon name={isLight ? "moon" : "sun"} size={17} />
    </button>
  );
}
