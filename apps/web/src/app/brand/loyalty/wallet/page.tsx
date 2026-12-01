import { getCurrentProfile } from "@/lib/auth/require-role";
import { currentWorkspaceRole } from "@/lib/workspace";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui/PageHeader";
import { WalletDesigner } from "@/components/loyalty/WalletDesigner";
import { getCardUpdates, getMembers, getProgram, getRewards } from "@/lib/loyalty/data";
import { tierOf } from "@/lib/loyalty/types";

// Loyalty & Coupons → Wallet card: the digital card members keep on their phone.
export default async function LoyaltyWalletPage() {
  const profile = await getCurrentProfile();
  const supabase = await createClient();
  const [program, rewards, members, updates, role, { data: bp }] = await Promise.all([
    getProgram(profile.id),
    getRewards(profile.id),
    getMembers(profile.id),
    getCardUpdates(profile.id),
    currentWorkspaceRole(),
    supabase.from("brand_profiles").select("logo_url").eq("profile_id", profile.id).maybeSingle(),
  ]);
  const sample = [...members].sort((a, b) => b.lifetime_points - a.lifetime_points)[0];
  const holders = members.filter((m) => m.wallet);
  const audiences = [
    { value: "all", label: `All card holders · ${holders.length}` },
    ...program.tiers.map((t) => ({ value: t.name, label: `${t.name} members · ${holders.filter((m) => tierOf(program, m.lifetime_points).name === t.name).length}` })),
    { value: "near", label: `Close to a reward · ${holders.filter((m) => rewards.some((r) => r.active && r.points > m.points && r.points - m.points <= 40)).length}` },
  ];
  return (
    <div>
      <PageHeader title="Wallet card" sub="The card members save in Apple Wallet or Google Wallet, with their points, level and stamps." />
      <WalletDesigner
        program={program}
        rewards={rewards}
        brandName={profile.business_name || profile.full_name || "Your brand"}
        logoUrl={(bp?.logo_url as string | null) ?? null}
        sample={sample ? { name: sample.name || "Member", mobile: sample.mobile, points: sample.points, lifetime: sample.lifetime_points, stamps: sample.stamps, visits: sample.visits } : { name: "Sara", mobile: "971500000000", points: 340, lifetime: 620, stamps: 6, visits: 9 }}
        holders={{ apple: members.filter((m) => m.wallet === "apple").length, google: members.filter((m) => m.wallet === "google").length, none: members.filter((m) => !m.wallet).length }}
        audiences={audiences}
        updates={updates}
        canEdit={role !== "viewer"}
      />
    </div>
  );
}
