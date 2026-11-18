"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getCurrentProfile } from "@/lib/auth/require-role";
import type { CreatorCertification } from "@brandgills/shared";
import { gateActionFeature } from "@/lib/features";
import { setupPending } from "@/lib/setup-pending";

export type CertState = { error?: string; success?: string } | undefined;
const MAX = 12;

/** Saves the whole list (the editor submits every row). */
export async function saveCertifications(_prev: CertState, formData: FormData): Promise<CertState> {
  const profile = await getCurrentProfile();
  if (profile.account_type !== "creator") return { error: "Only creators have certifications." };
  const gate = await gateActionFeature(profile.id, "creator.certifications");
  if (!gate.ok) return { error: gate.error };
  const titles = formData.getAll("title").map(String);
  const issuers = formData.getAll("issuer").map(String);
  const years = formData.getAll("year").map(String);
  const urls = formData.getAll("url").map(String);
  const thisYear = new Date().getFullYear();

  const list: CreatorCertification[] = [];
  for (let i = 0; i < titles.length; i++) {
    const title = titles[i].trim().slice(0, 120);
    if (!title) continue;
    const yearNum = Number(years[i]);
    const url = (urls[i] ?? "").trim();
    if (url && !/^https?:\/\//i.test(url)) return { error: `The link for "${title}" must start with https://` };
    list.push({
      title,
      issuer: (issuers[i] ?? "").trim().slice(0, 120),
      year: Number.isInteger(yearNum) && yearNum >= 1950 && yearNum <= thisYear + 1 ? yearNum : null,
      url: url || null,
    });
  }
  if (list.length > MAX) return { error: `Add up to ${MAX} certifications.` };

  const supabase = await createClient();
  const { error } = await supabase.from("creator_profiles").update({ certifications: list }).eq("profile_id", profile.id);
  if (error) return { error: /certifications/.test(error.message) ? setupPending("Certifications aren't set up yet (run migration 0042).") : error.message };
  revalidatePath("/creator/media-kit");
  revalidatePath("/creator/profile");
  return { success: "Certifications saved." };
}
