"use server";

import { revalidatePath } from "next/cache";
import { DEMO_PREFIX, isDemo, isStudioDemo } from "@/lib/demo/guard";
import { demoStore, resetDemoStore } from "@/lib/demo/store";

// Two buttons only the local Captive Portal demo (/zz-captive, dev only) has. Both do
// nothing outside the demo pages.

export async function resetCaptiveDemo(): Promise<{ ok: boolean; message: string }> {
  if (!(await isDemo())) return { ok: false, message: "Only the demo can be reset." };
  resetDemoStore("captive");
  revalidatePath(DEMO_PREFIX, "layout");
  return { ok: true, message: "Demo reset to the sample data" };
}

/** Stands in for Google's sign-in screen: the demo connection comes straight back. */
export async function reconnectDemoGoogle(): Promise<{ ok: boolean; message: string }> {
  if (!(await isDemo())) return { ok: false, message: "Only in the demo." };
  const d = demoStore().gr;
  d.connection = { ...d.connection, status: "connected", connected_at: new Date().toISOString(), last_sync_at: new Date().toISOString(), last_error: null };
  revalidatePath(DEMO_PREFIX, "layout");
  return { ok: true, message: "Google Business Profile connected" };
}

/** The AI Studio demo's "Reset demo" button (/zz-ai-studio, dev only). */
export async function resetStudioDemo(): Promise<{ ok: boolean; message: string }> {
  if (!(await isStudioDemo())) return { ok: false, message: "Only the demo can be reset." };
  resetDemoStore("studio");
  revalidatePath("/zz-ai-studio", "layout");
  return { ok: true, message: "Demo reset to the sample data" };
}
