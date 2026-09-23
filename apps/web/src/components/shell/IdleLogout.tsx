"use client";

import { useEffect, useRef } from "react";
import { logoutAction } from "@/app/(auth)/actions";

const ACTIVITY_EVENTS = ["mousemove", "mousedown", "keydown", "scroll", "touchstart"] as const;
const STORAGE_KEY = "bg-last-activity";

// Automatic session timeout (proposal §9 "Secure Authentication"): signs the
// user out after the admin-configured period of inactivity. Last activity
// is shared across tabs via localStorage so an active tab keeps the others
// alive too.
export function IdleLogout({ minutes }: { minutes: number }) {
  const lastWrite = useRef(0);

  useEffect(() => {
    if (!(minutes > 0)) return;
    const limitMs = minutes * 60_000;

    const markActive = () => {
      const now = Date.now();
      if (now - lastWrite.current < 15_000) return; // throttle writes
      lastWrite.current = now;
      try {
        localStorage.setItem(STORAGE_KEY, String(now));
      } catch {
        // storage unavailable — the in-memory timestamp still works for this tab
      }
    };
    const lastActivity = () => {
      try {
        const stored = Number(localStorage.getItem(STORAGE_KEY));
        return Math.max(stored || 0, lastWrite.current);
      } catch {
        return lastWrite.current;
      }
    };

    lastWrite.current = 0;
    markActive();
    ACTIVITY_EVENTS.forEach((e) => window.addEventListener(e, markActive, { passive: true }));
    const timer = window.setInterval(() => {
      if (Date.now() - lastActivity() > limitMs) {
        window.clearInterval(timer);
        void logoutAction();
      }
    }, 30_000);

    return () => {
      window.clearInterval(timer);
      ACTIVITY_EVENTS.forEach((e) => window.removeEventListener(e, markActive));
    };
  }, [minutes]);

  return null;
}
