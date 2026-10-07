"use client";

import { useEffect } from "react";

/** Opens the browser's print dialog (Save as PDF) as soon as the document is on screen. */
export function AutoPrint() {
  useEffect(() => {
    const t = setTimeout(() => window.print(), 400);
    return () => clearTimeout(t);
  }, []);
  return null;
}
