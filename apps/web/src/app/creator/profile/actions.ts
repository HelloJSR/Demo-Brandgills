"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { COUNTRY_OPTIONS, localToInr } from "@/lib/currency";
import { gateActionFeature } from "@/lib/features";
import { joinPlatforms } from "@/lib/portfolio";
import { COMPLETED_STAGES } from "@/lib/portfolio-data";
import { getPublicProfilesByIds } from "@/lib/collaboration-data";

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

/** Uploads to the private creator-licenses bucket — no public URL, since
    government ID/license documents shouldn't be guessable/readable by URL. */
async function uploadLicenseDocument(
  supabase: Awaited<ReturnType<typeof createClient>>,
  profileId: string,
  formData: FormData,
): Promise<{ path?: string; error?: string }> {
  const file = formData.get("license_document");
  if (!(file instanceof File) || file.size === 0) return {};
  const okTypes = ["application/pdf", "image/jpeg", "image/png"];
  if (!okTypes.includes(file.type)) return { error: "License document must be a PDF, JPG or PNG." };
  if (file.size > 10 * 1024 * 1024) return { error: "License document must be under 10MB." };
  const ext = file.name.split(".").pop() || "pdf";
  const path = `${profileId}/license-${Date.now()}.${ext}`;
  const { error: uploadError } = await supabase.storage.from("creator-licenses").upload(path, file, { contentType: file.type });
  if (uploadError) return { error: uploadError.message };
  return { path };
}

export async function updateCreatorProfile(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const profile = await getCurrentProfile();
  const supabase = await createClient();

  const bio = String(formData.get("bio") ?? "").trim();
  const about = String(formData.get("about") ?? "").trim();
  const requestedLocation = String(formData.get("location") ?? "").trim();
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

  // Name and location are locked once set — the location picked at
  // registration (country) and the city can only be changed by an admin, on
  // request. A city that was never filled in can still be added once.
  const { data: existing } = await supabase.from("creator_profiles").select("location").eq("profile_id", profile.id).maybeSingle();
  const location = existing?.location?.trim() || requestedLocation;

  const nationalityRaw = String(formData.get("nationality") ?? "").trim().toUpperCase();
  const nationality = COUNTRY_OPTIONS.some((c) => c.code === nationalityRaw) ? nationalityRaw : null;

  const row = {
      bio: bio || null,
      about: about || null,
      location: location || null,
      // Prices are typed in the creator's own currency; stored in INR.
      price_from: priceFromRaw ? localToInr(Number(priceFromRaw), profile.country) : null,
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
  };
  let { error } = await supabase
    .from("creator_profiles")
    .update({ ...row, nationality })
    .eq("profile_id", profile.id);
  // Migration 0089 (nationality) not run yet: save everything else.
  if (error && (error.code === "PGRST204" || error.code === "42703") && /nationality/.test(error.message ?? "")) {
    ({ error } = await supabase.from("creator_profiles").update(row).eq("profile_id", profile.id));
  }

  if (error) return { error: error.message };

  revalidatePath("/creator/profile");
  revalidatePath("/creator/profile/edit");
  revalidatePath("/creator/media-kit");
  return { success: "Profile updated." };
}

/** The portfolio form's platforms (one hidden "platform" input per pick) → "Instagram, YouTube". */
const platformsFrom = (formData: FormData) => joinPlatforms(formData.getAll("platform").map((v) => String(v)));

/** Missing column = migration 0062 not run yet; the item is then saved without the link. */
const missingCollabColumn = (error: { code?: string; message?: string } | null) =>
  !!error && (error.code === "PGRST204" || error.code === "42703") && /collaboration_id/.test(error.message ?? "");

export async function addPortfolioItem(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const profile = await getCurrentProfile();
  const supabase = await createClient();

  let brandName = String(formData.get("brand_name") ?? "").trim();
  const campaignName = String(formData.get("campaign_name") ?? "").trim();
  const platform = platformsFrom(formData);
  const resultText = String(formData.get("result_text") ?? "").trim();
  const collaborationId = String(formData.get("collaboration_id") ?? "").trim() || null;

  // "From BrandGills": only the creator's own finished collaboration, and the
  // brand name always comes from it — that's what "Verified" vouches for.
  if (collaborationId) {
    const { data: collab } = await supabase
      .from("collaborations")
      .select("id, brand_id")
      .eq("id", collaborationId)
      .eq("creator_id", profile.id)
      .in("stage", COMPLETED_STAGES)
      .maybeSingle();
    if (!collab) return { error: "That collaboration can't be added — only your completed BrandGills collaborations can." };
    const b = (await getPublicProfilesByIds([collab.brand_id])).get(collab.brand_id);
    brandName = b?.business_name || b?.full_name || brandName;
    const { data: existing, error: lookupError } = await supabase
      .from("portfolio_items")
      .select("id")
      .eq("creator_id", profile.id)
      .eq("collaboration_id", collaborationId)
      .limit(1);
    if (!lookupError && existing?.length) return { error: "This collaboration is already in your portfolio." };
  }

  if (!brandName) return { error: "Brand name is required." };

  // Access Control: adding portfolio items may be turned off or cost credits.
  const portfolioGate = await gateActionFeature(profile.id, "creator.portfolio_add");
  if (!portfolioGate.ok) return { error: portfolioGate.error };

  const cover = await uploadPhoto(supabase, profile.id, formData, "cover_photo", "remove_cover", "portfolio");
  if (cover.error) return { error: cover.error };

  const row = {
    creator_id: profile.id,
    brand_name: brandName,
    campaign_name: campaignName || null,
    platform,
    result_text: resultText || null,
    cover_url: cover.url ?? null,
  };
  let { error } = collaborationId
    ? await supabase.from("portfolio_items").insert({ ...row, collaboration_id: collaborationId })
    : await supabase.from("portfolio_items").insert(row);
  if (missingCollabColumn(error)) ({ error } = await supabase.from("portfolio_items").insert(row));
  if (error) return { error: error.code === "23505" ? "This collaboration is already in your portfolio." : error.message };
  revalidatePath("/creator/profile");
  revalidatePath("/creator/profile/edit");
  revalidatePath("/creator/portfolio");
  revalidatePath("/creator/media-kit");
  return { success: "Portfolio item added." };
}

export async function deletePortfolioItem(id: string) {
  const profile = await getCurrentProfile();
  const supabase = await createClient();
  await supabase.from("portfolio_items").delete().eq("id", id).eq("creator_id", profile.id);
  revalidatePath("/creator/profile");
  revalidatePath("/creator/portfolio");
  revalidatePath("/creator/media-kit");
}

function parseServiceFields(formData: FormData) {
  return {
    name: String(formData.get("name") ?? "").trim(),
    priceRaw: String(formData.get("price") ?? "").trim(),
    description: String(formData.get("description") ?? "").trim(),
    deliverables: String(formData.get("deliverables") ?? "").trim(),
    turnaroundRaw: String(formData.get("turnaround_days") ?? "").trim(),
    // "Custom": the creator's own package type.
    category: (() => {
      const choice = String(formData.get("category") ?? "").trim();
      const other = String(formData.get("category_other") ?? "").trim().slice(0, 60);
      return choice === "Custom" ? other || "Custom" : choice;
    })(),
    platforms: formData.getAll("platforms").map(String),
    equipment: formData.getAll("equipment").map(String),
    gearSpecs: String(formData.get("gear_specs") ?? "").trim(),
    addonLabel: String(formData.get("addon_label") ?? "").trim(),
    addonPriceRaw: String(formData.get("addon_price") ?? "").trim(),
  };
}

function revalidatePackagePaths() {
  revalidatePath("/creator/profile");
  revalidatePath("/creator/profile/packages");
  revalidatePath("/creator/media-kit");
}

export async function addService(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const profile = await getCurrentProfile();
  const supabase = await createClient();
  const f = parseServiceFields(formData);

  if (!f.name || !f.priceRaw) return { error: "Name and price are required." };

  const { error } = await supabase.from("creator_services").insert({
    creator_id: profile.id,
    name: f.name,
    price: localToInr(Number(f.priceRaw), profile.country),
    description: f.description || null,
    deliverables: f.deliverables || null,
    turnaround_days: f.turnaroundRaw ? Number(f.turnaroundRaw) : null,
    category: f.category || null,
    platforms: f.platforms,
    equipment: f.equipment,
    gear_specs: f.gearSpecs || null,
    addon_label: f.addonLabel || null,
    addon_price: f.addonPriceRaw ? localToInr(Number(f.addonPriceRaw), profile.country) : null,
  });
  if (error) return { error: error.message };
  revalidatePackagePaths();
  return { success: "Service package added." };
}

export async function updateService(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const profile = await getCurrentProfile();
  const supabase = await createClient();
  const id = String(formData.get("id") ?? "");
  const f = parseServiceFields(formData);

  if (!id) return { error: "Missing package id." };
  if (!f.name || !f.priceRaw) return { error: "Name and price are required." };

  const { error } = await supabase
    .from("creator_services")
    .update({
      name: f.name,
      price: localToInr(Number(f.priceRaw), profile.country),
      description: f.description || null,
      deliverables: f.deliverables || null,
      turnaround_days: f.turnaroundRaw ? Number(f.turnaroundRaw) : null,
      category: f.category || null,
      platforms: f.platforms,
      equipment: f.equipment,
      gear_specs: f.gearSpecs || null,
      addon_label: f.addonLabel || null,
      addon_price: f.addonPriceRaw ? localToInr(Number(f.addonPriceRaw), profile.country) : null,
    })
    .eq("id", id)
    .eq("creator_id", profile.id);
  if (error) return { error: error.message };
  revalidatePackagePaths();
  return { success: "Package updated." };
}

export async function deleteService(id: string) {
  const profile = await getCurrentProfile();
  const supabase = await createClient();
  await supabase.from("creator_services").delete().eq("id", id).eq("creator_id", profile.id);
  revalidatePackagePaths();
}

export async function submitVerification(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const profile = await getCurrentProfile();
  const supabase = await createClient();

  const licenseNumber = String(formData.get("license_number") ?? "").trim();
  if (!licenseNumber) return { error: "License number is required." };

  const doc = await uploadLicenseDocument(supabase, profile.id, formData);
  if (doc.error) return { error: doc.error };
  if (!doc.path) return { error: "License document is required." };

  const { error } = await supabase
    .from("creator_profiles")
    .update({
      license_number: licenseNumber,
      license_document_url: doc.path,
      verification_status: "pending",
    })
    .eq("profile_id", profile.id);
  if (error) return { error: error.message };

  revalidatePath("/creator/profile");
  revalidatePath("/creator/profile/edit");
  return { success: "Submitted for review. We'll notify you once it's approved." };
}

export async function updatePortfolioItem(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const profile = await getCurrentProfile();
  const supabase = await createClient();

  const id = String(formData.get("id") ?? "");
  const brandName = String(formData.get("brand_name") ?? "").trim();
  const campaignName = String(formData.get("campaign_name") ?? "").trim();
  const platform = platformsFrom(formData);
  const resultText = String(formData.get("result_text") ?? "").trim();
  if (!id) return { error: "Missing portfolio item." };
  if (!brandName) return { error: "Brand name is required." };

  // A verified (BrandGills) item keeps the brand it was imported with.
  const { data: current, error: lookupError } = await supabase.from("portfolio_items").select("collaboration_id").eq("id", id).eq("creator_id", profile.id).maybeSingle();
  const locked = !lookupError && !!(current as { collaboration_id: string | null } | null)?.collaboration_id;

  // Only touch the banner when a new one was picked.
  const cover = await uploadPhoto(supabase, profile.id, formData, "cover_photo", "remove_cover", "portfolio");
  if (cover.error) return { error: cover.error };

  const { error } = await supabase
    .from("portfolio_items")
    .update({
      ...(locked ? {} : { brand_name: brandName }),
      campaign_name: campaignName || null,
      platform,
      result_text: resultText || null,
      ...("url" in cover ? { cover_url: cover.url } : {}),
    })
    .eq("id", id)
    .eq("creator_id", profile.id);
  if (error) return { error: error.message };
  revalidatePath("/creator/profile");
  revalidatePath("/creator/portfolio");
  revalidatePath("/creator/media-kit");
  return { success: "Portfolio item updated." };
}
