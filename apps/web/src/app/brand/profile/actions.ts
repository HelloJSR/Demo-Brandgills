"use server";

import { isMobileTaken } from "@/lib/mobile";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getCurrentProfile } from "@/lib/auth/require-role";
import type { BrandSocialLinks, BrandHighlight, BrandTeamRole } from "@brandgills/shared";
import { BRAND_TEAM_ROLES } from "@brandgills/shared";

export type ActionState = { error?: string; success?: string } | undefined;

const HIGHLIGHT_SLOTS = 4;

function revalidateProfile() {
  revalidatePath("/brand/profile");
  revalidatePath("/brand/profile/edit");
  revalidatePath("/brand/dashboard");
}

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
    if (!file.type.startsWith("image/")) return { error: `${slug === "cover" ? "Cover" : "Logo"} photo must be an image file.` };
    if (file.size > 5 * 1024 * 1024) return { error: `${slug === "cover" ? "Cover" : "Logo"} photo must be under 5MB.` };
    const ext = file.name.split(".").pop() || "jpg";
    const path = `${profileId}/${slug}-${Date.now()}.${ext}`;
    const { error: uploadError } = await supabase.storage.from("brand-media").upload(path, file, { upsert: true, contentType: file.type });
    if (uploadError) return { error: uploadError.message };
    const { data: publicUrlData } = supabase.storage.from("brand-media").getPublicUrl(path);
    return { url: publicUrlData.publicUrl };
  }
  if (formData.get(removeField) === "on") return { url: null };
  return {};
}

export async function updateBrandProfile(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const profile = await getCurrentProfile();
  const supabase = await createClient();

  const businessName = String(formData.get("business_name") ?? "").trim();
  const category = String(formData.get("category") ?? "").trim();
  const mobile = String(formData.get("mobile") ?? "").trim();
  const tagline = String(formData.get("tagline") ?? "").trim();
  const description = String(formData.get("description") ?? "").trim();
  const website = String(formData.get("website") ?? "").trim();
  const headquarters = String(formData.get("headquarters") ?? "").trim();
  const attributes = String(formData.get("attributes") ?? "")
    .split(",")
    .map((a) => a.trim())
    .filter(Boolean);
  const brandVoice = String(formData.get("brand_voice") ?? "").trim();
  const brandDos = String(formData.get("brand_dos") ?? "").trim();
  const brandDonts = String(formData.get("brand_donts") ?? "").trim();
  const brandColors = String(formData.get("brand_colors") ?? "").trim();
  if (mobile && mobile !== (profile.mobile ?? "") && (await isMobileTaken(mobile, profile.id))) {
    return { error: "Another account already uses this mobile number." };
  }

  const highlights: BrandHighlight[] = [];
  for (let i = 1; i <= HIGHLIGHT_SLOTS; i++) {
    const title = String(formData.get(`highlight_title_${i}`) ?? "").trim();
    if (!title) continue;
    highlights.push({
      icon: String(formData.get(`highlight_icon_${i}`) ?? "star").trim() || "star",
      title,
      sub: String(formData.get(`highlight_sub_${i}`) ?? "").trim(),
    });
  }

  const socialLinks: BrandSocialLinks = {};
  for (const key of ["instagram", "facebook", "linkedin", "twitter", "youtube", "tiktok"] as const) {
    const value = String(formData.get(`social_${key}`) ?? "").trim();
    if (value) socialLinks[key] = value;
  }

  const logo = await uploadPhoto(supabase, profile.id, formData, "logo_photo", "remove_logo", "logo");
  if (logo.error) return { error: logo.error };
  const cover = await uploadPhoto(supabase, profile.id, formData, "cover_photo", "remove_cover", "cover");
  if (cover.error) return { error: cover.error };
  const logoUrlUpdate = "url" in logo ? { logo_url: logo.url } : {};
  const coverUrlUpdate = "url" in cover ? { cover_url: cover.url } : {};

  const { error } = await supabase
    .from("brand_profiles")
    .update({
      tagline: tagline || null,
      description: description || null,
      website: website || null,
      headquarters: headquarters || null,
      attributes,
      highlights,
      brand_voice: brandVoice || null,
      brand_dos: brandDos || null,
      brand_donts: brandDonts || null,
      brand_colors: brandColors || null,
      social_links: socialLinks,
      ...logoUrlUpdate,
      ...coverUrlUpdate,
    })
    .eq("profile_id", profile.id);
  if (error) return { error: error.message };

  const { error: profileError } = await supabase
    .from("profiles")
    .update({
      business_name: businessName || null,
      category: category || null,
      mobile: mobile || null,
    })
    .eq("id", profile.id);
  if (profileError) return { error: profileError.message };

  revalidateProfile();
  return { success: "Profile updated." };
}

// ---------------------------------------------------------------------------
// Media gallery
// ---------------------------------------------------------------------------
export async function addGalleryImage(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const profile = await getCurrentProfile();
  const supabase = await createClient();

  const file = formData.get("gallery_photo");
  if (!(file instanceof File) || file.size === 0) return { error: "Choose an image to add." };
  if (!file.type.startsWith("image/")) return { error: "Gallery image must be an image file." };
  if (file.size > 5 * 1024 * 1024) return { error: "Gallery image must be under 5MB." };

  const ext = file.name.split(".").pop() || "jpg";
  const path = `${profile.id}/gallery-${Date.now()}.${ext}`;
  const { error: uploadError } = await supabase.storage.from("brand-media").upload(path, file, { contentType: file.type });
  if (uploadError) return { error: uploadError.message };
  const { data: publicUrlData } = supabase.storage.from("brand-media").getPublicUrl(path);

  const { data: current } = await supabase.from("brand_profiles").select("gallery_urls").eq("profile_id", profile.id).single();
  const gallery_urls = [...(current?.gallery_urls ?? []), publicUrlData.publicUrl];

  const { error } = await supabase.from("brand_profiles").update({ gallery_urls }).eq("profile_id", profile.id);
  if (error) return { error: error.message };

  revalidateProfile();
  return { success: "Image added." };
}

export async function removeGalleryImage(url: string) {
  const profile = await getCurrentProfile();
  const supabase = await createClient();

  const { data: current } = await supabase.from("brand_profiles").select("gallery_urls").eq("profile_id", profile.id).single();
  const gallery_urls = (current?.gallery_urls ?? []).filter((u: string) => u !== url);
  await supabase.from("brand_profiles").update({ gallery_urls }).eq("profile_id", profile.id);
  revalidateProfile();
}

// ---------------------------------------------------------------------------
// Documents locker
// ---------------------------------------------------------------------------
export async function uploadBrandDocument(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const profile = await getCurrentProfile();
  const supabase = await createClient();

  const file = formData.get("document_file");
  if (!(file instanceof File) || file.size === 0) return { error: "Choose a file to upload." };
  const okTypes = ["application/pdf", "image/jpeg", "image/png", "application/msword", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"];
  if (!okTypes.includes(file.type)) return { error: "Document must be a PDF, Word doc, JPG or PNG." };
  if (file.size > 10 * 1024 * 1024) return { error: "Document must be under 10MB." };

  const ext = file.name.split(".").pop() || "pdf";
  const path = `${profile.id}/${Date.now()}.${ext}`;
  const { error: uploadError } = await supabase.storage.from("brand-documents").upload(path, file, { contentType: file.type });
  if (uploadError) return { error: uploadError.message };

  const { error } = await supabase.from("brand_documents").insert({
    brand_id: profile.id,
    name: file.name,
    file_path: path,
    file_size: file.size,
  });
  if (error) return { error: error.message };

  revalidatePath("/brand/profile");
  return { success: "Document uploaded." };
}

export async function deleteBrandDocument(id: string) {
  const profile = await getCurrentProfile();
  const supabase = await createClient();

  const { data: doc } = await supabase.from("brand_documents").select("file_path").eq("id", id).eq("brand_id", profile.id).maybeSingle();
  if (!doc) return;
  await supabase.storage.from("brand-documents").remove([doc.file_path]);
  await supabase.from("brand_documents").delete().eq("id", id).eq("brand_id", profile.id);
  revalidatePath("/brand/profile");
}

export async function getBrandDocumentUrl(filePath: string): Promise<string | null> {
  const supabase = await createClient();
  const { data } = await supabase.storage.from("brand-documents").createSignedUrl(filePath, 60 * 10);
  return data?.signedUrl ?? null;
}

// ---------------------------------------------------------------------------
// Team invites
// ---------------------------------------------------------------------------
export async function inviteTeamMember(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const profile = await getCurrentProfile();
  const supabase = await createClient();

  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const roleRaw = String(formData.get("role") ?? "viewer");
  const role: BrandTeamRole = BRAND_TEAM_ROLES.includes(roleRaw as BrandTeamRole) ? (roleRaw as BrandTeamRole) : "viewer";
  if (!email || !email.includes("@")) return { error: "Enter a valid email address." };

  const { error } = await supabase.from("brand_team_invites").insert({ brand_id: profile.id, email, role });
  if (error) {
    if (error.message.includes("duplicate")) return { error: "This person has already been invited." };
    return { error: error.message };
  }

  revalidatePath("/brand/profile");
  return { success: "Invitation recorded." };
}

export async function revokeTeamInvite(id: string) {
  const profile = await getCurrentProfile();
  const supabase = await createClient();
  await supabase.from("brand_team_invites").update({ status: "revoked" }).eq("id", id).eq("brand_id", profile.id);
  revalidatePath("/brand/profile");
}
