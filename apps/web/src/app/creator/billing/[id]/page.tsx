import { getCurrentProfile } from "@/lib/auth/require-role";
import { BillingDocument } from "@/components/billing/BillingDocument";

// One invoice / receipt from the billing history.
export default async function CreatorBillingDocumentPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ download?: string }> }) {
  const [{ id }, { download }, profile] = await Promise.all([params, searchParams, getCurrentProfile()]);
  return <BillingDocument profile={profile} portal="creator" id={id} autoDownload={download === "1"} />;
}
