import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { getPlatformSettings } from "@/lib/platform-settings";
import { verificationDocsFor, type VerificationAudience, type VerificationDocRequirement } from "@brandgills/shared";

// Country-wise verification documents (migration 0052). Requirements come
// from Admin → Verifications → Document requirements; uploads are rows in
// verification_documents with the file in a private bucket.

export const VERIFICATION_BUCKET: Record<VerificationAudience, string> = { creator: "creator-licenses", brand: "brand-documents" };

export interface UploadedDoc {
  id: string;
  key: string;
  label: string;
  number: string | null;
  status: "submitted" | "approved" | "rejected";
  reviewNote: string | null;
  uploadedAt: string;
  filePath: string;
  /** Signed URL (10 min) to view the file. */
  url: string | null;
}

export async function requirementsFor(audience: VerificationAudience, country: string | null | undefined): Promise<VerificationDocRequirement[]> {
  const settings = await getPlatformSettings();
  return verificationDocsFor(settings.verification[audience], country);
}

/** A person's uploaded verification documents, with short-lived view links. */
export async function uploadedDocs(profileId: string, audience: VerificationAudience): Promise<UploadedDoc[]> {
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("verification_documents")
    .select("id, doc_key, label, doc_number, status, review_note, updated_at, file_path")
    .eq("profile_id", profileId)
    .eq("audience", audience)
    .order("created_at");
  if (error || !data) return [];
  const bucket = admin.storage.from(VERIFICATION_BUCKET[audience]);
  return Promise.all(
    (data as { id: string; doc_key: string; label: string; doc_number: string | null; status: UploadedDoc["status"]; review_note: string | null; updated_at: string; file_path: string }[]).map(async (d) => {
      const { data: signed } = await bucket.createSignedUrl(d.file_path, 600);
      return { id: d.id, key: d.doc_key, label: d.label, number: d.doc_number, status: d.status, reviewNote: d.review_note, uploadedAt: d.updated_at, filePath: d.file_path, url: signed?.signedUrl ?? null };
    }),
  );
}

/** Required documents from the list that haven't been uploaded yet. */
export function missingRequired(reqs: VerificationDocRequirement[], docs: UploadedDoc[]): VerificationDocRequirement[] {
  const have = new Set(docs.filter((d) => d.status !== "rejected").map((d) => d.key));
  return reqs.filter((r) => r.required && !have.has(r.key));
}

/**
 * Brands that get the blue "verified" tick: an admin has approved their
 * verification documents. Every document their country requires must be
 * approved; where the country requires none, they need at least one
 * approved document and nothing still pending or rejected. No documents,
 * no tick — an approved account alone doesn't count.
 */
export async function verifiedBrandIds(brands: { id: string; country: string | null }[]): Promise<Set<string>> {
  if (brands.length === 0) return new Set();
  const [settings, { data, error }] = await Promise.all([
    getPlatformSettings(),
    createAdminClient()
      .from("verification_documents")
      .select("profile_id, doc_key, status")
      .eq("audience", "brand")
      .in(
        "profile_id",
        brands.map((b) => b.id),
      ),
  ]);
  if (error || !data) return new Set();
  const docsByBrand = new Map<string, { doc_key: string; status: string }[]>();
  for (const d of data as { profile_id: string; doc_key: string; status: string }[]) {
    const list = docsByBrand.get(d.profile_id) ?? [];
    list.push(d);
    docsByBrand.set(d.profile_id, list);
  }
  const verified = new Set<string>();
  for (const b of brands) {
    const docs = docsByBrand.get(b.id) ?? [];
    if (docs.length === 0) continue;
    const approved = new Set(docs.filter((d) => d.status === "approved").map((d) => d.doc_key));
    const required = verificationDocsFor(settings.verification.brand, b.country).filter((r) => r.required);
    const ok = required.length ? required.every((r) => approved.has(r.key)) : docs.every((d) => d.status === "approved");
    if (ok) verified.add(b.id);
  }
  return verified;
}
