"use server";

import { revalidatePath } from "next/cache";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { createAdminClient } from "@/lib/supabase/admin";
import { getActor } from "@/lib/workspace";
import { missingRequired, requirementsFor, uploadedDocs, VERIFICATION_BUCKET } from "@/lib/verification";
import { workspaceRoleAtLeast, type VerificationAudience } from "@brandgills/shared";
import { notifyAdmins } from "@/lib/notify";
import { setupPending } from "@/lib/setup-pending";

export type VerificationActionState = { error?: string; success?: string } | undefined;

const OK_TYPES = ["application/pdf", "image/jpeg", "image/png", "image/webp"];
const MAX_BYTES = 10 * 1024 * 1024;

/** Who may upload for which audience: creators for themselves; brands (incl. pending approval) or a workspace admin. */
async function uploaderFor(audience: VerificationAudience) {
  const profile = await getCurrentProfile();
  if (audience === "creator" && profile.account_type !== "creator") return { error: "Only creators can upload these documents." as const };
  if (audience === "brand") {
    if (profile.account_type !== "brand") return { error: "Only brands can upload these documents." as const };
    const actor = await getActor();
    if (actor && !workspaceRoleAtLeast(actor.role, "admin")) return { error: "Only the brand owner or an admin can upload verification documents." as const };
  }
  return { profile };
}

// -----------------------------------------------------------------------
// Upload (or replace) one required / optional document
// -----------------------------------------------------------------------
export async function uploadVerificationDoc(audience: VerificationAudience, docKey: string, _prev: VerificationActionState, formData: FormData): Promise<VerificationActionState> {
  const who = await uploaderFor(audience);
  if ("error" in who) return { error: who.error };
  const { profile } = who;

  const reqs = await requirementsFor(audience, profile.country);
  const req = reqs.find((r) => r.key === docKey);
  if (!req) return { error: "This document isn't on the list for your country any more — refresh the page." };

  const number = String(formData.get("doc_number") ?? "").trim().slice(0, 80);
  if (req.needs_number && !number) return { error: `Enter the ${req.label} number.` };
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) return { error: "Choose the file to upload." };
  if (!OK_TYPES.includes(file.type)) return { error: "Upload a PDF, JPG, PNG or WEBP file." };
  if (file.size > MAX_BYTES) return { error: "The file must be under 10MB." };

  const admin = createAdminClient();
  const { data: existing } = await admin.from("verification_documents").select("id, status, file_path").eq("profile_id", profile.id).eq("doc_key", docKey).maybeSingle();
  if (existing?.status === "approved") return { error: "This document is already approved." };

  const ext = (file.name.split(".").pop() || "pdf").toLowerCase().replace(/[^a-z0-9]/g, "");
  const path = `${profile.id}/verification/${docKey}-${Date.now()}.${ext}`;
  const bucket = admin.storage.from(VERIFICATION_BUCKET[audience]);
  const { error: uploadError } = await bucket.upload(path, file, { contentType: file.type });
  if (uploadError) return { error: `Upload failed: ${uploadError.message}` };

  const { error } = await admin.from("verification_documents").upsert(
    {
      profile_id: profile.id,
      audience,
      doc_key: docKey,
      label: req.label,
      doc_number: number || null,
      file_path: path,
      status: "submitted",
      review_note: null,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "profile_id,doc_key" },
  );
  if (error) {
    await bucket.remove([path]);
    return { error: /verification_documents/.test(error.message) ? setupPending("Verification documents need migration 0052.") : error.message };
  }
  if (existing?.file_path) await bucket.remove([existing.file_path]);

  // A creator changing a document after a rejection goes back to "not submitted" until they submit again.
  if (audience === "creator") {
    await admin.from("creator_profiles").update({ verification_status: "unverified" }).eq("profile_id", profile.id).eq("verification_status", "rejected");
  }
  // A brand has every required document now: it's ready for review.
  if (audience === "brand" && missingRequired(reqs, await uploadedDocs(profile.id, "brand")).length === 0) {
    await notifyAdmins({
      category: "account",
      title: "Brand documents ready to review",
      sub: `${profile.business_name || profile.full_name || profile.username || "A user"} uploaded every required document.`,
      link: `/admin/users/${profile.id}`,
      emailSubject: `Brand verification ready: ${profile.business_name || profile.full_name || profile.username || "A user"}`,
      emailBody: `${profile.business_name || profile.full_name || profile.username || "A user"} has uploaded every document their country requires. Their account is waiting for your review.`,
      details: [{ label: "Last document", value: req.label }],
      ctaLabel: "Review documents",
    });
  }
  revalidatePath("/creator/profile/edit");
  revalidatePath("/creator/verification");
  revalidatePath("/brand/profile");
  revalidatePath("/brand/verification");
  revalidatePath("/pending-approval");
  return { success: `${req.label} uploaded.` };
}

// -----------------------------------------------------------------------
// Creator: send everything for review (all required documents present)
// -----------------------------------------------------------------------
export async function submitCreatorVerification(_prev: VerificationActionState, _formData: FormData): Promise<VerificationActionState> {
  const who = await uploaderFor("creator");
  if ("error" in who) return { error: who.error };
  const { profile } = who;
  const [reqs, docs] = await Promise.all([requirementsFor("creator", profile.country), uploadedDocs(profile.id, "creator")]);
  const missing = missingRequired(reqs, docs);
  if (missing.length) return { error: `Still needed: ${missing.map((m) => m.label).join(", ")}.` };
  if (docs.length === 0) return { error: "Upload your documents first." };

  // Keep the older single-licence columns filled so existing screens still show something.
  const primary = docs.find((d) => d.number) ?? docs[0];
  const admin = createAdminClient();
  const { error } = await admin
    .from("creator_profiles")
    .update({ verification_status: "pending", license_number: primary.number ?? primary.label, license_document_url: primary.filePath })
    .eq("profile_id", profile.id);
  if (error) return { error: error.message };
  revalidatePath("/creator/profile/edit");
  // "layout" so the sidebar gate (under review / locked) updates straight away.
  revalidatePath("/creator", "layout");
  revalidatePath("/admin/verifications");
  await notifyAdmins({
    category: "account",
    title: "Creator verification submitted",
    sub: `${profile.business_name || profile.full_name || profile.username || "A user"} sent ${docs.length} document${docs.length === 1 ? "" : "s"} for review.`,
    link: "/admin/verifications",
    emailSubject: `Creator verification submitted: ${profile.business_name || profile.full_name || profile.username || "A user"}`,
    emailBody: `${profile.business_name || profile.full_name || profile.username || "A user"} has sent their documents for the Verified Creator review.`,
    details: [{ label: "Documents", value: docs.map((d) => d.label).join(", ") }],
    ctaLabel: "Review documents",
  });
  return { success: "Submitted for review — we'll notify you once it's approved." };
}
