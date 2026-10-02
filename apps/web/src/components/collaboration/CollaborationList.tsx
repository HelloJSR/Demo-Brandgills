import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { getPublicProfilesByIds } from "@/lib/collaboration-data";
import { PageHeader } from "@/components/ui/PageHeader";
import { EmptyState } from "@/components/ui/EmptyState";
import { CollaborationBoard, type CollaborationRow } from "./CollaborationBoard";

export async function CollaborationList({ viewerRole }: { viewerRole: "creator" | "brand" }) {
  const profile = await getCurrentProfile();
  const supabase = await createClient();
  const isBrand = viewerRole === "brand";
  const basePath = isBrand ? "/brand/collaborations" : "/creator/collaborations";

  const { data: collabs } = await supabase
    .from("collaborations")
    .select("id, brand_id, creator_id, campaign_id, stage, amount, deadline, platform, created_at")
    .eq(isBrand ? "brand_id" : "creator_id", profile.id)
    .order("created_at", { ascending: false });

  const rawRows = collabs ?? [];
  const otherIds = Array.from(new Set(rawRows.map((r) => (isBrand ? r.creator_id : r.brand_id))));
  const campaignIds = Array.from(new Set(rawRows.map((r) => r.campaign_id).filter((id): id is string => !!id)));

  const [otherById, { data: campaignRows }] = await Promise.all([
    getPublicProfilesByIds(otherIds),
    campaignIds.length
      ? supabase.from("campaigns").select("id, title, cover_url, description, category, campaign_type, platforms, deliverables").in("id", campaignIds)
      : Promise.resolve({
          data: [] as {
            id: string;
            title: string;
            cover_url: string | null;
            description: string | null;
            category: string | null;
            campaign_type: string | null;
            platforms: string[] | null;
            deliverables: string[] | null;
          }[],
        }),
  ]);
  const campaignById = new Map((campaignRows ?? []).map((c) => [c.id, c]));

  const rows: CollaborationRow[] = rawRows.map((c) => {
    const other = otherById.get(isBrand ? c.creator_id : c.brand_id);
    const otherName = isBrand ? other?.full_name || other?.username : other?.business_name || other?.full_name;
    const campaign = c.campaign_id ? campaignById.get(c.campaign_id) : undefined;
    return {
      id: c.id,
      otherPartyName: otherName || "Unknown",
      otherPartyAvatarUrl: other?.avatarUrl ?? null,
      otherPartyVerified: !!other?.verified,
      campaignTitle: campaign?.title ?? null,
      description: campaign?.description ?? null,
      category: campaign?.category ?? null,
      campaignType: campaign?.campaign_type ?? null,
      tags: [...(campaign?.deliverables ?? []), ...(campaign?.platforms?.length ? campaign.platforms : c.platform ? [c.platform] : [])],
      coverUrl: campaign?.cover_url ?? null,
      platform: c.platform,
      amount: c.amount,
      stage: c.stage,
      deadline: c.deadline,
    };
  });

  return (
    <div>
      <PageHeader
        title="Collaborations"
        sub="Track every collaboration through its full lifecycle — invitation to completion."
        actions={
          isBrand ? (
            <Link href="/brand/collaborations/new" className="btn btn-gold">
              Invite a Creator
            </Link>
          ) : undefined
        }
      />
      {rows.length === 0 ? (
        <div className="card">
          <EmptyState
            icon="collab"
            title="No collaborations yet"
            desc={isBrand ? "Invite a creator to start your first collaboration." : "Invitations from brands will show up here."}
            action={
              isBrand ? (
                <Link href="/brand/collaborations/new" className="btn btn-gold btn-sm">
                  Invite a Creator
                </Link>
              ) : undefined
            }
          />
        </div>
      ) : (
        <CollaborationBoard rows={rows} basePath={basePath} country={profile.country} />
      )}
    </div>
  );
}
