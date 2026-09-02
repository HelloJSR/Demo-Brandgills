"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getCurrentProfile } from "@/lib/auth/require-role";

export type ActionState = { error?: string; success?: string } | undefined;

export async function updateCreatorProfile(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const profile = await getCurrentProfile();
  const supabase = await createClient();

  const bio = String(formData.get("bio") ?? "").trim();
  const about = String(formData.get("about") ?? "").trim();
  const location = String(formData.get("location") ?? "").trim();
  const priceFromRaw = String(formData.get("price_from") ?? "").trim();
  const availability = String(formData.get("availability") ?? "Available");
  const isPublic = formData.get("is_public") === "on";
  const trustLine = String(formData.get("trust_line") ?? "").trim();
  const categories = String(formData.get("categories") ?? "")
    .split(",")
    .map((c) => c.trim())
    .filter(Boolean);
  const languages = String(formData.get("languages") ?? "")
    .split(",")
    .map((l) => l.trim())
    .filter(Boolean);
  const topCities = String(formData.get("top_cities") ?? "")
    .split(",")
    .map((c) => c.trim())
    .filter(Boolean);

  const genderFemaleRaw = String(formData.get("gender_female_pct") ?? "").trim();
  const ageBandLabels = ["18-24", "25-34", "35-44", "45+"];
  const ageBands = ageBandLabels
    .map((k) => ({ k, v: Number(String(formData.get(`age_band_${k}`) ?? "").trim() || 0) }))
    .filter((b) => b.v > 0);

  // Cover photo: only touch the column if a new file was picked or the
  // creator asked to remove it — otherwise leave the existing one alone.
  let coverUrlUpdate: { cover_url?: string | null } = {};
  const coverPhoto = formData.get("cover_photo");
  if (coverPhoto instanceof File && coverPhoto.size > 0) {
    if (!coverPhoto.type.startsWith("image/")) return { error: "Cover photo must be an image file." };
    if (coverPhoto.size > 5 * 1024 * 1024) return { error: "Cover photo must be under 5MB." };
    const ext = coverPhoto.name.split(".").pop() || "jpg";
    const path = `${profile.id}/cover-${Date.now()}.${ext}`;
    const { error: uploadError } = await supabase.storage
      .from("creator-media")
      .upload(path, coverPhoto, { upsert: true, contentType: coverPhoto.type });
    if (uploadError) return { error: uploadError.message };
    const { data: publicUrlData } = supabase.storage.from("creator-media").getPublicUrl(path);
    coverUrlUpdate = { cover_url: publicUrlData.publicUrl };
  } else if (formData.get("remove_cover") === "on") {
    coverUrlUpdate = { cover_url: null };
  }

  const { error } = await supabase
    .from("creator_profiles")
    .update({
      bio: bio || null,
      about: about || null,
      location: location || null,
      price_from: priceFromRaw ? Number(priceFromRaw) : null,
      availability,
      is_public: isPublic,
      categories,
      languages,
      trust_line: trustLine || null,
      top_cities: topCities.length ? topCities : null,
      gender_female_pct: genderFemaleRaw ? Number(genderFemaleRaw) : null,
      age_bands: ageBands.length ? ageBands : null,
      ...coverUrlUpdate,
    })
    .eq("profile_id", profile.id);

  if (error) return { error: error.message };
  revalidatePath("/creator/profile");
  return { success: "Profile updated." };
}

export async function addPortfolioItem(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const profile = await getCurrentProfile();
  const supabase = await createClient();

  const brandName = String(formData.get("brand_name") ?? "").trim();
  const campaignName = String(formData.get("campaign_name") ?? "").trim();
  const platform = String(formData.get("platform") ?? "").trim();
  const resultText = String(formData.get("result_text") ?? "").trim();

  if (!brandName) return { error: "Brand name is required." };

  const { error } = await supabase.from("portfolio_items").insert({
    creator_id: profile.id,
    brand_name: brandName,
    campaign_name: campaignName || null,
    platform: platform || null,
    result_text: resultText || null,
  });
  if (error) return { error: error.message };
  revalidatePath("/creator/profile");
  return { success: "Portfolio item added." };
}

export async function deletePortfolioItem(id: string) {
  const profile = await getCurrentProfile();
  const supabase = await createClient();
  await supabase.from("portfolio_items").delete().eq("id", id).eq("creator_id", profile.id);
  revalidatePath("/creator/profile");
}

export async function addService(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const profile = await getCurrentProfile();
  const supabase = await createClient();

  const name = String(formData.get("name") ?? "").trim();
  const priceRaw = String(formData.get("price") ?? "").trim();
  const deliverables = String(formData.get("deliverables") ?? "").trim();
  const turnaroundRaw = String(formData.get("turnaround_days") ?? "").trim();

  if (!name || !priceRaw) return { error: "Name and price are required." };

  const { error } = await supabase.from("creator_services").insert({
    creator_id: profile.id,
    name,
    price: Number(priceRaw),
    deliverables: deliverables || null,
    turnaround_days: turnaroundRaw ? Number(turnaroundRaw) : null,
  });
  if (error) return { error: error.message };
  revalidatePath("/creator/profile");
  return { success: "Service package added." };
}

export async function deleteService(id: string) {
  const profile = await getCurrentProfile();
  const supabase = await createClient();
  await supabase.from("creator_services").delete().eq("id", id).eq("creator_id", profile.id);
  revalidatePath("/creator/profile");
}
