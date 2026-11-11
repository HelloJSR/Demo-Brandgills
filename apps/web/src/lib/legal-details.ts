import { createAdminClient } from "@/lib/supabase/admin";
import { BRAND_LICENSE_KEYS, CREATOR_PERMIT_KEYS, pickLegalDoc, type LegalDoc } from "@/lib/legal-doc-numbers";

// The legal details an agreement names its parties by, from the verification documents
// each side uploaded (see lib/legal-doc-numbers.ts for which numbers are used).

export interface PartyLegalDetails {
  brandLegalName: string;
  brandLicense: LegalDoc | null;
  creatorLegalName: string;
  creatorPermit: LegalDoc | null;
}

export async function getPartyLegalDetails(brandId: string, creatorId: string): Promise<PartyLegalDetails> {
  const admin = createAdminClient();
  const [{ data: people }, { data: docs }] = await Promise.all([
    admin.from("profiles").select("id, full_name, business_name, username").in("id", [brandId, creatorId]),
    admin.from("verification_documents").select("profile_id, doc_key, label, doc_number").in("profile_id", [brandId, creatorId]),
  ]);
  const person = (id: string) => (people ?? []).find((p) => p.id === id);
  const docsOf = (id: string) => (docs ?? []).filter((d) => d.profile_id === id);
  const brand = person(brandId);
  const creator = person(creatorId);
  return {
    brandLegalName: brand?.business_name || brand?.full_name || "Brand",
    brandLicense: pickLegalDoc(docsOf(brandId), BRAND_LICENSE_KEYS),
    creatorLegalName: creator?.full_name || creator?.username || "Creator",
    creatorPermit: pickLegalDoc(docsOf(creatorId), CREATOR_PERMIT_KEYS),
  };
}
