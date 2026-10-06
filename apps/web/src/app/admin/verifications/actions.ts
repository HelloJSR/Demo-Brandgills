"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/auth/require-role";
import { logAdminAction } from "@/lib/admin/audit";
import { notifyUser } from "@/lib/admin/notify";
import { createAdminClient } from "@/lib/supabase/admin";
import { invalidatePlatformSettings } from "@/lib/platform-settings";
import { mergePlatformSettings, type VerificationAudience, type VerificationDocRequirement } from "@brandgills/shared";
import type { AdminActionState } from "@/components/admin/ActionForm";

export async function approveVerification(profileId: string) {
  const admin = await requireRole("admin");
  const supabase = await createClient();
  const { error } = await supabase.from("creator_profiles").update({ verification_status: "verified", verified: true }).eq("profile_id", profileId);
  if (error) return;
  // Every document they sent is approved with it (migration 0052; no-op before it).
  await supabase.from("verification_documents").update({ status: "approved", review_note: null, updated_at: new Date().toISOString() }).eq("profile_id", profileId).neq("status", "rejected");

  await logAdminAction(admin.id, "creator.verify", { targetUserId: profileId, entityType: "creator_profile", entityId: profileId });
  await notifyUser(profileId, {
    category: "account",
    title: "You're now a Verified Creator",
    sub: "Your documents were approved — the Verified badge now shows on your profile.",
    link: "/creator/profile",
    emailSubject: "BrandGills: you're now a Verified Creator",
  });
  revalidatePath("/admin/verifications");
}

export async function rejectVerification(profileId: string, formData: FormData) {
  const admin = await requireRole("admin");
  const reason = String(formData.get("reason") ?? "").trim();
  const supabase = await createClient();
  const { error } = await supabase.from("creator_profiles").update({ verification_status: "rejected" }).eq("profile_id", profileId);
  if (error) return;
  await supabase.from("verification_documents").update({ status: "rejected", review_note: reason || "Please upload this document again.", updated_at: new Date().toISOString() }).eq("profile_id", profileId).eq("status", "submitted");

  await logAdminAction(admin.id, "creator.verification_rejected", { targetUserId: profileId, entityType: "creator_profile", entityId: profileId, notes: reason || null });
  await notifyUser(profileId, {
    category: "account",
    title: "Your verification wasn't approved",
    sub: reason || "Please check your documents and submit again.",
    link: "/creator/profile/edit",
    emailSubject: "BrandGills: verification not approved",
  });
  revalidatePath("/admin/verifications");
}

// -----------------------------------------------------------------------
// One document: approve or reject (with a note the person sees).
// -----------------------------------------------------------------------
export async function setVerificationDocStatus(docId: string, status: "approved" | "rejected", _prev: AdminActionState, formData: FormData): Promise<AdminActionState> {
  const admin = await requireRole("admin");
  const note = String(formData.get("note") ?? "").trim().slice(0, 300);
  const service = createAdminClient();
  const { data: doc } = await service.from("verification_documents").select("id, profile_id, audience, label").eq("id", docId).maybeSingle();
  if (!doc) return { error: "Document not found." };
  const { error } = await service
    .from("verification_documents")
    .update({ status, review_note: status === "rejected" ? note || "Please upload this document again." : null, updated_at: new Date().toISOString() })
    .eq("id", docId);
  if (error) return { error: error.message };
  if (status === "rejected") {
    await notifyUser(doc.profile_id, {
      category: "account",
      title: `${doc.label} needs to be uploaded again`,
      sub: note || "Please upload a clear, valid copy.",
      link: doc.audience === "creator" ? "/creator/profile/edit" : "/brand/profile",
    });
  }
  await logAdminAction(admin.id, `verification.doc_${status}`, { targetUserId: doc.profile_id, entityType: "verification_document", entityId: docId, notes: note || null });
  revalidatePath("/admin/verifications");
  revalidatePath("/admin/approvals");
  return { success: status === "approved" ? "Approved." : "Rejected." };
}

// -----------------------------------------------------------------------
// Document requirements per country (creators / brands)
// -----------------------------------------------------------------------
function cleanList(list: unknown): VerificationDocRequirement[] | string {
  if (!Array.isArray(list)) return "Invalid list.";
  const out: VerificationDocRequirement[] = [];
  const keys = new Set<string>();
  for (const raw of list) {
    const r = raw as Partial<VerificationDocRequirement>;
    const label = String(r.label ?? "").trim().slice(0, 80);
    if (!label) continue;
    let key = String(r.key ?? "").trim().toLowerCase().replace(/[^a-z0-9_]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 40);
    if (!key) key = label.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 40) || "doc";
    while (keys.has(key)) key = `${key}_2`;
    keys.add(key);
    out.push({ key, label, required: !!r.required, needs_number: !!r.needs_number, note: String(r.note ?? "").trim().slice(0, 160) });
  }
  return out;
}

export async function saveVerificationDocs(audience: VerificationAudience, _prev: AdminActionState, formData: FormData): Promise<AdminActionState> {
  const admin = await requireRole("admin");
  let parsed: unknown;
  try {
    parsed = JSON.parse(String(formData.get("payload") ?? "{}"));
  } catch {
    return { error: "Couldn't read the lists — refresh and try again." };
  }
  if (!parsed || typeof parsed !== "object") return { error: "Couldn't read the lists." };
  const map: Record<string, VerificationDocRequirement[]> = {};
  for (const [country, list] of Object.entries(parsed as Record<string, unknown>)) {
    const code = country === "default" ? "default" : country.toUpperCase();
    if (code !== "default" && !/^[A-Z]{2}$/.test(code)) return { error: `"${country}" isn't a country code.` };
    const clean = cleanList(list);
    if (typeof clean === "string") return { error: clean };
    map[code] = clean;
  }
  if (!map.default) map.default = [];

  const service = createAdminClient();
  const { data: row } = await service.from("platform_settings").select("settings").eq("id", true).maybeSingle();
  const current = mergePlatformSettings(row?.settings);
  const next = { ...current, verification: { ...current.verification, [audience]: map } };
  const { error } = await service.from("platform_settings").upsert({ id: true, settings: next, updated_at: new Date().toISOString(), updated_by: admin.id });
  if (error) return { error: error.message };
  invalidatePlatformSettings();
  await logAdminAction(admin.id, `settings.verification_${audience}`, { entityType: "platform_settings", entityId: "verification", metadata: { countries: Object.keys(map) } });
  revalidatePath("/admin/verifications/requirements/creators");
  revalidatePath("/admin/verifications/requirements/brands");
  return { success: "Saved — the new lists show up for everyone right away." };
}

// Form-friendly wrappers (ActionForm shows the result inline).
export async function approveVerificationAction(profileId: string, _prev: AdminActionState, _formData: FormData): Promise<AdminActionState> {
  await approveVerification(profileId);
  return { success: "Approved — Verified Creator." };
}
export async function rejectVerificationAction(profileId: string, _prev: AdminActionState, formData: FormData): Promise<AdminActionState> {
  await rejectVerification(profileId, formData);
  return { success: "Rejected — the creator was told why." };
}
