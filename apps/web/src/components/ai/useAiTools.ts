"use client";

import { usePathname } from "next/navigation";
import { aiToolsVisibleAt } from "@/lib/ai-launch";

/** True when AI buttons may show on the current page (lib/ai-launch.ts). */
export function useAiTools(): boolean {
  return aiToolsVisibleAt(usePathname());
}
