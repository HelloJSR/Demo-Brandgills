import { getCreditBuckets } from "@/lib/credit-buckets";
import { CreditWalletCard } from "@/components/wallet/CreditWalletCard";
import { createAdminClient } from "@/lib/supabase/admin";

// Local-only demo (never pushed). Read-only: shows the split for one account.
export default async function Page({ searchParams }: { searchParams: Promise<{ id?: string }> }) {
  const { id } = await searchParams;
  const { data: p } = await createAdminClient().from("profiles").select("id, credits, membership_expires_at").eq("id", id ?? "").maybeSingle();
  const buckets = p ? await getCreditBuckets(p) : { membership: 0, membershipExpiresAt: null, topUp: 5000, topUpNextExpiry: null, total: 5000, planActive: false };
  return (
    <div style={{ padding: 40, maxWidth: 760 }}>
      <CreditWalletCard buckets={buckets} creditsHref="/creator/credits" plansHref="/creator/membership" hasPlan={buckets.planActive} />
      <pre style={{ marginTop: 16, fontSize: 12 }}>{JSON.stringify(buckets, null, 1)}</pre>
    </div>
  );
}
