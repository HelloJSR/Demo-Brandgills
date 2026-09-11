"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getCurrentProfile } from "@/lib/auth/require-role";

export type ActionState = { error?: string; success?: string } | undefined;

async function uploadPhoto(
  supabase: Awaited<ReturnType<typeof createClient>>,
  profileId: string,
  formData: FormData,
  fileField: string,
  removeField: string,
  slug: string,
): Promise<{ url?: string | null; error?: string }> {
  const file = formData.get(fileField);
  if (file instanceof File && file.size > 0) {
    if (!file.type.startsWith("image/")) return { error: `${slug === "cover" ? "Cover" : "Profile"} photo must be an image file.` };
    if (file.size > 5 * 1024 * 1024) return { error: `${slug === "cover" ? "Cover" : "Profile"} photo must be under 5MB.` };
    const ext = file.name.split(".").pop() || "jpg";
    const path = `${profileId}/${slug}-${Date.now()}.${ext}`;
    const { error: uploadError } = await supabase.storage.from("creator-media").upload(path, file, { upsert: true, contentType: file.type });
    if (uploadError) return { error: uploadError.message };
    const { data: publicUrlData } = supabase.storage.from("creator-media").getPublicUrl(path);
    return { url: publicUrlData.publicUrl };
  }
  if (formData.get(removeField) === "on") return { url: null };
  return {};
}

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

  // Cover + avatar: only touch a column if a new file was picked or the
  // creator asked to remove it — otherwise leave the existing one alone.
  const cover = await uploadPhoto(supabase, profile.id, formData, "cover_photo", "remove_cover", "cover");
  if (cover.error) return { error: cover.error };
  const avatar = await uploadPhoto(supabase, profile.id, formData, "avatar_photo", "remove_avatar", "avatar");
  if (avatar.error) return { error: avatar.error };
  const coverUrlUpdate = "url" in cover ? { cover_url: cover.url } : {};
  const avatarUrlUpdate = "url" in avatar ? { avatar_url: avatar.url } : {};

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
      ...avatarUrlUpdate,
    })
    .eq("profile_id", profile.id);

  if (error) return { error: error.message };

  const country = String(formData.get("country") ?? "").trim();
  if (country) {
    await supabase.from("profiles").update({ country }).eq("id", profile.id);
  }

  revalidatePath("/creator/profile");
  revalidatePath("/creator/profile/edit");
  revalidatePath("/creator/media-kit");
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
  revalidatePath("/creator/profile/edit");
  return { success: "Portfolio item added." };
}

export async function deletePortfolioItem(id: string) {
  const profile = await getCurrentProfile();
  const supabase = await createClient();
  await supabase.from("portfolio_items").delete().eq("id", id).eq("creator_id", profile.id);
  revalidatePath("/creator/profile");
  revalidatePath("/creator/profile/edit");
}

export async function addService(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const profile = await getCurrentProfile();
  const supabase = await createClient();

  const name = String(formData.get("name") ?? "").trim();
  const priceRaw = String(formData.get("price") ?? "").trim();
  const deliverables = String(formData.get("deliverables") ?? "").trim();
  const turnaroundRaw = String(formData.get("turnaround_days") ?? "").trim();
  const category = String(formData.get("category") ?? "").trim();
  const platforms = formData.getAll("platforms").map(String);
  const equipment = formData.getAll("equipment").map(String);
  const gearSpecs = String(formData.get("gear_specs") ?? "").trim();
  const addonLabel = String(formData.get("addon_label") ?? "").trim();
  const addonPriceRaw = String(formData.get("addon_price") ?? "").trim();

  if (!name || !priceRaw) return { error: "Name and price are required." };

  const { error } = await supabase.from("creator_services").insert({
    creator_id: profile.id,
    name,
    price: Number(priceRaw),
    deliverables: deliverables || null,
    turnaround_days: turnaroundRaw ? Number(turnaroundRaw) : null,
    category: category || null,
    platforms,
    equipment,
    gear_specs: gearSpecs || null,
    addon_label: addonLabel || null,
    addon_price: addonPriceRaw ? Number(addonPriceRaw) : null,
  });
  if (error) return { error: error.message };
  revalidatePath("/creator/profile");
  revalidatePath("/creator/profile/edit");
  revalidatePath("/creator/media-kit");
  return { success: "Service package added." };
}

export async function deleteService(id: string) {
  const profile = await getCurrentProfile();
  const supabase = await createClient();
  await supabase.from("creator_services").delete().eq("id", id).eq("creator_id", profile.id);
  revalidatePath("/creator/profile");
  revalidatePath("/creator/profile/edit");
}
