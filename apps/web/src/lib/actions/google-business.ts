"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { reviewUrlFrom } from "@/lib/review-link";
import { setupPending } from "@/lib/setup-pending";

export type ReviewLinkState = { error?: string; success?: string } | undefined;

export async function saveReviewLink(_prev: ReviewLinkState, formData: FormData): Promise<ReviewLinkState> {
  const profile = await getCurrentProfile();
  if (profile.account_type !== "brand") return { error: "Only brands can save a review link." };
  const raw = String(formData.get("place") ?? "");
  const url = reviewUrlFrom(raw);
  if (raw.trim() && !url) return { error: "Paste a Google Place ID or a Google review link (g.page, maps or search.google.com)." };
  const headline = String(formData.get("headline") ?? "").trim().slice(0, 80);

  const supabase = await createClient();
  const { error } = await supabase
    .from("brand_profiles")
    .update({ google_review_url: url, review_qr_headline: headline || null })
    .eq("profile_id", profile.id);
  if (error) return { error: /google_review_url|review_qr_headline/.test(error.message) ? setupPending("Review links aren't set up yet (run migration 0045).") : error.message };
  revalidatePath("/brand/google-business");
  return { success: "Review link saved." };
}
