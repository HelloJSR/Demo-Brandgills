import { getCurrentProfile } from "@/lib/auth/require-role";
import { BillingDocument } from "@/components/billing/BillingDocument";

// One invoice / receipt from the billing history.
export default async function CreatorBillingDocumentPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ print?: string }> }) {
  const [{ id }, { print }, profile] = await Promise.all([params, searchParams, getCurrentProfile()]);
  return <BillingDocument profile={profile} portal="creator" id={id} autoPrint={print === "1"} />;
}
