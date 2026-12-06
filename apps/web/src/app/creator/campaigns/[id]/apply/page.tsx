import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { getCampaignDetailForCreator } from "@/lib/creator-campaigns-data";
import { getAccessRule } from "@/lib/access";
import { PageHeader } from "@/components/ui/PageHeader";
import { Icon } from "@/components/icons/Icon";
import { ApplyCampaignForm } from "@/components/campaigns/ApplyCampaignForm";
import { currencyForCountry, fmtCurrencyLocalized, inrToLocal } from "@/lib/currency";
import { createClient } from "@/lib/supabase/server";
import { fmtNumber } from "@/lib/format";
import { accessCost } from "@brandgills/shared";
import { applicationsClosed } from "@/lib/campaign-deadline";

export default async function ApplyCampaignPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const profile = await getCurrentProfile();
  const item = await getCampaignDetailForCreator(id, profile.id);
  if (!item) notFound();
  // Access Control: the brand has to be unlocked first — the unlock button
  // lives on the campaign page.
  if (item.brandLocked) redirect(`/creator/campaigns/${id}`);
  // Closed (by the brand or past its date), or already applied: back to the brief.
  if (item.status !== "open" || applicationsClosed(item.campaign)) redirect(`/creator/campaigns/${id}`);

  const campaign = item.campaign;
  // A barter has no payout, so there is nothing to quote against.
  const payoutPerCreator = campaign.campaign_type === "paid" && campaign.budget ? Math.round(Number(campaign.budget) / Math.max(1, campaign.creator_slots)) : null;
  const currency = currencyForCountry(profile.country);
  const applyFee = accessCost(await getAccessRule("campaign_apply", profile.id));

  // The creator's own profile, so the AI pitch can speak to their niche and audience.
  const supabase = await createClient();
  const [{ data: creatorProfile }, { data: socials }] = await Promise.all([
    supabase.from("creator_profiles").select("categories, location, about, avatar_url").eq("profile_id", profile.id).maybeSingle(),
    supabase.from("social_accounts").select("platform, followers, engagement").eq("creator_id", profile.id),
  ]);
  const totalFollowers = (socials ?? []).reduce((sum, a) => sum + (a.followers ?? 0), 0);
  const creatorSummary =
    [
      creatorProfile?.categories?.length ? `niche: ${creatorProfile.categories.join(", ")}` : null,
      creatorProfile?.location ? `based in ${creatorProfile.location}` : null,
      totalFollowers ? `${fmtNumber(totalFollowers)} total followers` : null,
      socials?.length ? `on ${socials.map((a) => `${a.platform} (${fmtNumber(a.followers ?? 0)}, ${a.engagement ?? 0}% engagement)`).join(", ")}` : null,
      creatorProfile?.about ? `about: ${String(creatorProfile.about).slice(0, 300)}` : null,
    ]
      .filter(Boolean)
      .join("; ") || "no profile details yet";

  return (
    <div className="form-page-centered">
      <div className="breadcrumb">
        <Link className="bc-link" href="/creator/campaigns">
          Find Collaborations
        </Link>
        <Icon name="chevronRight" size={11} />
        <span>Apply</span>
      </div>
      <PageHeader
        title={campaign.title}
        sub={`Apply to ${item.brandName}'s collaboration brief — ${fmtCurrencyLocalized(payoutPerCreator, profile.country)} per creator.`}
        actions={
          <Link href="/creator/campaigns" className="btn btn-secondary">
            <Icon name="close" size={15} /> Cancel
          </Link>
        }
      />
      {applyFee > 0 && (
        <div className="alert-banner warning mb-16">
          <Icon name="info" size={14} />
          <span>
            Submitting this application uses <b>{applyFee} credits</b> (you have {profile.credits ?? 0}).
          </span>
        </div>
      )}
      <ApplyCampaignForm
        campaignId={campaign.id}
        currencySymbol={currency.symbol}
        context={{
          campaignTitle: campaign.title,
          brandName: item.brandName,
          brandLogoUrl: item.brandLogoUrl,
          brandVerified: item.brandVerified,
          deliverables: campaign.deliverables ?? [],
          platforms: campaign.platforms ?? [],
          category: campaign.category,
          brief: campaign.description,
          deadline: campaign.application_deadline,
          payoutLocal: payoutPerCreator ? inrToLocal(payoutPerCreator, profile.country) : null,
          payoutLabel: payoutPerCreator ? fmtCurrencyLocalized(payoutPerCreator, profile.country) : null,
          creatorName: profile.full_name || profile.username || "You",
          creatorAvatarUrl: (creatorProfile?.avatar_url as string | null | undefined) ?? null,
          creatorSummary,
        }}
      />
    </div>
  );
}
