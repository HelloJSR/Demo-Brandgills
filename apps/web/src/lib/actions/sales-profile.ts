"use server";

import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth/require-role";
import { createAdminClient } from "@/lib/supabase/admin";
import { isSupportedCountry } from "@/lib/currency";
import { AGENT_LANGUAGES } from "@/lib/languages";
import { checkMobile } from "@/lib/phone";
import { isMobileTaken } from "@/lib/mobile";
import { setupPending } from "@/lib/setup-pending";

// Sales → My Profile: the member fills in and edits their own details — name,
// numbers, photo, address and place, languages, experience, emergency contact.
// Commission, sponsor, territory, engagement and joining date stay with BrandGills.

export type SalesProfileField =
  | "full_name"
  | "mobile"
  | "photo"
  | "date_of_birth"
  | "gender"
  | "address_line1"
  | "city"
  | "state"
  | "country"
  | "postal_code"
  | "emergency_phone";
export type SalesProfileState = { error?: string; field?: SalesProfileField; success?: string } | undefined;

const GENDERS = ["Female", "Male", "Other"];
const EXPERIENCE = ["New to sales", "1–2 years", "3–5 years", "5+ years"];
const MAX_PHOTO = 5 * 1024 * 1024;
const isDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));

export async function updateSalesProfile(_prev: SalesProfileState, fd: FormData): Promise<SalesProfileState> {
  const me = await requireRole("sales");
  const str = (k: string, max: number) => String(fd.get(k) ?? "").trim().slice(0, max);
  const fail = (error: string, field?: SalesProfileField): SalesProfileState => ({ error, field });

  const fullName = str("full_name", 80);
  const country = str("country", 2).toUpperCase();
  const state = str("state", 80);
  const city = str("city", 80);
  const line1 = str("address_line1", 160);
  const line2 = str("address_line2", 160);
  const postal = str("postal_code", 20);
  const dob = str("date_of_birth", 10);
  const gender = str("gender", 20);
  const experience = str("experience", 40);
  const emergencyName = str("emergency_name", 80);
  const emergencyRelation = str("emergency_relation", 40);
  const emergencyRaw = str("emergency_phone", 30);
  const languages = fd
    .getAll("languages")
    .map(String)
    .filter((l) => (AGENT_LANGUAGES as readonly string[]).includes(l))
    .slice(0, 12);

  if (fullName.length < 2) return fail("Enter your full name.", "full_name");
  if (!country || !isSupportedCountry(country)) return fail("Choose your country.", "country");
  const mobile = checkMobile(country, str("mobile", 30));
  if (!mobile.ok) return fail(mobile.error, "mobile");
  if (await isMobileTaken(mobile.full, me.id)) return fail("This mobile number is already used by another account.", "mobile");
  if (!line1) return fail("Enter your address.", "address_line1");
  if (!state) return fail("Choose your state / region.", "state");
  if (!city) return fail("Enter your city.", "city");
  if (dob) {
    if (!isDate(dob)) return fail("Pick a valid date of birth.", "date_of_birth");
    const age = (Date.now() - Date.parse(dob)) / (365.25 * 86_400_000);
    if (age < 16 || age > 100) return fail("Check the date of birth.", "date_of_birth");
  }
  if (gender && !GENDERS.includes(gender)) return fail("Choose a gender from the list.", "gender");
  let emergencyPhone: string | null = null;
  if (emergencyRaw) {
    const em = checkMobile(country, emergencyRaw);
    if (!em.ok) return fail(`Emergency contact: ${em.error}`, "emergency_phone");
    emergencyPhone = em.full;
  }

  const service = createAdminClient();

  // A new photo, if one was chosen.
  let photoUrl: string | undefined;
  const photo = fd.get("photo");
  if (photo instanceof File && photo.size > 0) {
    if (!photo.type.startsWith("image/")) return fail("Choose an image file for the photo.", "photo");
    if (photo.size > MAX_PHOTO) return fail("The photo must be under 5 MB.", "photo");
    const ext = (photo.name.split(".").pop() || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "") || "jpg";
    const path = `${me.id}/photo-${Date.now()}.${ext}`;
    const { error } = await service.storage.from("sales-media").upload(path, photo, { contentType: photo.type, upsert: true });
    if (error) {
      console.error(`[sales-profile] photo upload failed: ${error.message}`);
      return fail("The photo couldn't be uploaded. Try a smaller image, or save without it.", "photo");
    }
    photoUrl = service.storage.from("sales-media").getPublicUrl(path).data.publicUrl;
  }

  const { error: profileError } = await service.from("profiles").update({ full_name: fullName, mobile: mobile.full, country }).eq("id", me.id);
  if (profileError) {
    console.error(`[sales-profile] profile update failed: ${profileError.message}`);
    return fail("Couldn't save your profile. Please try again in a moment.");
  }

  const details = {
    profile_id: me.id,
    ...(photoUrl ? { photo_url: photoUrl } : {}),
    date_of_birth: dob || null,
    gender: gender || null,
    address_line1: line1,
    address_line2: line2 || null,
    city,
    state,
    country,
    postal_code: postal || null,
    experience: EXPERIENCE.includes(experience) ? experience : null,
    languages,
    emergency_name: emergencyName || null,
    emergency_relation: emergencyRelation || null,
    emergency_phone: emergencyPhone,
    updated_at: new Date().toISOString(),
  };
  const { error: detailsError } = await service.from("sales_agent_details").upsert(details, { onConflict: "profile_id" });
  if (detailsError) {
    if (/sales_agent_details/.test(detailsError.message)) return fail(setupPending("Profile details need migration 0064_sales_agents_by_sponsor.sql in Supabase."));
    console.error(`[sales-profile] details save failed: ${detailsError.message}`);
    return fail("Your name and number are saved, but the other details couldn't be saved. Please try again.");
  }

  revalidatePath("/sales", "layout");
  return { success: "Profile saved." };
}
