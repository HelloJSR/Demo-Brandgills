"use server";

import { revalidatePath } from "next/cache";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { gateActionFeature, unlockPageFeature } from "@/lib/features";
import { featureItem } from "@brandgills/shared";

export type FeatureActionResult = { ok: true } | { ok: false; error: string };

/** "Unlock with credits" button on a locked page feature. */
export async function unlockFeature(key: string): Promise<FeatureActionResult> {
  const profile = await getCurrentProfile();
  const item = featureItem(key);
  // Screens without a sidebar link (campaign details, reports …) unlock the same way.
  if (!item || item.kind !== "page" || !item.key.startsWith(`${profile.account_type === "agency" ? "brand" : profile.account_type}.`)) {
    return { ok: false, error: "Unknown feature." };
  }
  const res = await unlockPageFeature(profile.id, key);
  if (!res.ok) return res;
  if (item.href) revalidatePath(item.href, "layout");
  revalidatePath(`/${profile.account_type}`, "layout");
  return { ok: true };
}

/**
 * For action features that run in the browser (e.g. the media kit PDF is
 * generated client-side): charge/validate on the server first, and only
 * proceed when this returns ok.
 */
export async function payForClientFeature(key: string): Promise<FeatureActionResult> {
  const profile = await getCurrentProfile();
  const item = featureItem(key);
  if (!item || item.kind !== "action") return { ok: false, error: "Unknown feature." };
  const res = await gateActionFeature(profile.id, key);
  if (!res.ok) return res;
  if (res.charged > 0) revalidatePath(`/${profile.account_type}`, "layout");
  return { ok: true };
}

/** Form-action wrapper around unlockFeature, for <UnlockButton>. */
export async function unlockFeatureForm(key: string, _prev: { error?: string; success?: string } | undefined, _formData: FormData) {
  const res = await unlockFeature(key);
  return res.ok ? { success: "Unlocked." } : { error: res.error };
}
