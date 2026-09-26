import Link from "next/link";
import { notFound } from "next/navigation";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { getUnlockedCreatorMediaKit } from "@/lib/discovery-data";
import { recordCreatorView } from "@/lib/brand-lists";
import { PageHeader } from "@/components/ui/PageHeader";
import { Icon } from "@/components/icons/Icon";
import { MediaKitContent } from "@/components/creator/MediaKitContent";

export default async function BrandCreatorProfilePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const profile = await getCurrentProfile();
  const result = await getUnlockedCreatorMediaKit(profile.id, id);
  if (!result) notFound();
  await recordCreatorView(profile.id, id);

  return (
    <div className="media-kit-rich">
      <div className="breadcrumb">
        <Link className="bc-link" href="/brand/discovery">
          Creator Discovery
        </Link>
        <Icon name="chevronRight" size={11} />
        <span>{result.name}</span>
      </div>
      <PageHeader
        title={result.name}
        sub="Full media kit — unlocked from your Creator Discovery roster."
        actions={
          <Link href="/brand/discovery" className="btn btn-secondary">
            <Icon name="chevronLeft" size={15} /> Back to Discovery
          </Link>
        }
      />
      <MediaKitContent
        country={profile.country}
        data={result.mediaKit}
        footerAction={
          <Link href={`/brand/collaborations/new?creator=${result.username ?? ""}`} className="btn btn-gold">
            <Icon name="send" size={15} /> Send Offer
          </Link>
        }
      />
    </div>
  );
}
