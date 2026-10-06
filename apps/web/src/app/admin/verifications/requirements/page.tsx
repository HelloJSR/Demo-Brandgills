import { redirect } from "next/navigation";

// "Document Requirements" has one page per audience (Creators / Brands) so the
// sidebar can highlight exactly the one being edited. Old links with
// ?for=brand keep working.
export default async function DocumentRequirementsIndex({ searchParams }: { searchParams: Promise<{ for?: string }> }) {
  const { for: forParam } = await searchParams;
  redirect(`/admin/verifications/requirements/${forParam === "brand" ? "brands" : "creators"}`);
}
