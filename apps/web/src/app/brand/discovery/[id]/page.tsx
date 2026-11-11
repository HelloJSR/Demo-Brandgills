import Link from "next/link";
import { notFound } from "next/navigation";
import { accessCost } from "@brandgills/shared";
import { getAccessRule } from "@/lib/access";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { unlockCreatorForm } from "@/lib/actions/discovery";
import { getCreatorProfileForBrand } from "@/lib/discovery-data";
import { recordCreatorView } from "@/lib/brand-lists";
import { PageHeader } from "@/components/ui/PageHeader";
import { Icon } from "@/components/icons/Icon";
import { UnlockButton } from "@/components/access/UnlockButton";
import { MediaKitContent } from "@/components/creator/MediaKitContent";

export default async function BrandCreatorProfilePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const profile = await getCurrentProfile();
  const result = await getCreatorProfileForBrand(profile.id, id);
  if (!result) notFound();
  await recordCreatorView(profile.id, id);
  const unlockCost = result.locked ? accessCost(await getAccessRule("creator_profile", profile.id)) : 0;
  const offerHref = result.locked ? `/brand/collaborations/new?to=${id}` : `/brand/collaborations/new?creator=${result.username ?? ""}`;

  return (
    <div className="media-kit-rich">
      <div className="breadcrumb">
        <Link className="bc-link" href="/brand/discovery">
          Find Creators
        </Link>
        <Icon name="chevronRight" size={11} />
        <span>{result.name}</span>
      </div>
      <PageHeader
        title={result.name}
        sub={result.locked ? "Stats, rates and past work are open. Name, username and contact details stay private." : "Full profile, unlocked by your brand."}
        actions={
          <Link href="/brand/discovery" className="btn btn-secondary">
            <Icon name="chevronLeft" size={15} /> Back to Find Creators
          </Link>
        }
      />
      <MediaKitContent
        country={profile.country}
        data={result.mediaKit}
        afterHero={
          result.locked ? (
            <div className="mk-lock-note">
              <span className="mk-lock-note-ic">
                <Icon name="lock" size={15} />
              </span>
              <div>
                <b>Name and username are hidden</b>
                <p>Unlock to see them, or send an offer: the creator is unlocked when the offer goes out.</p>
              </div>
              <UnlockButton action={unlockCreatorForm.bind(null, id)} credits={unlockCost} what="this creator's name and username" className="btn btn-secondary btn-sm" />
            </div>
          ) : undefined
        }
        footerAction={
          <Link href={offerHref} className="btn btn-gold">
            <Icon name="send" size={15} /> Send Offer
          </Link>
        }
      />
    </div>
  );
}
