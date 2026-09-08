import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { getPublicProfilesByIds } from "@/lib/collaboration-data";
import { PageHeader } from "@/components/ui/PageHeader";
import { EmptyState } from "@/components/ui/EmptyState";
import { StageBadge } from "./StageBadge";
import { fmtCurrencyLocalized } from "@/lib/currency";
import { fmtDate } from "@/lib/format";
import { initialsOf } from "@/lib/format";
import type { CollabStage } from "@brandgills/shared";

export async function CollaborationList({ viewerRole }: { viewerRole: "creator" | "brand" }) {
  const profile = await getCurrentProfile();
  const supabase = await createClient();
  const isBrand = viewerRole === "brand";
  const basePath = isBrand ? "/brand/collaborations" : "/creator/collaborations";

  const { data: collabs } = await supabase
    .from("collaborations")
    .select("id, brand_id, creator_id, stage, amount, deadline, platform, created_at")
    .eq(isBrand ? "brand_id" : "creator_id", profile.id)
    .order("created_at", { ascending: false });

  const rows = collabs ?? [];
  const otherIds = Array.from(new Set(rows.map((r) => (isBrand ? r.creator_id : r.brand_id))));
  const otherById = await getPublicProfilesByIds(otherIds);

  return (
    <div>
      <PageHeader
        title="Collaborations"
        sub="Track every collaboration through its full lifecycle — invitation to completion."
        actions={
          isBrand ? (
            <Link href="/brand/collaborations/new" className="btn btn-gold" prefetch={false}>
              Invite a Creator
            </Link>
          ) : undefined
        }
      />
      <div className="card">
        {rows.length === 0 ? (
          <EmptyState
            icon="collab"
            title="No collaborations yet"
            desc={isBrand ? "Invite a creator to start your first collaboration." : "Invitations from brands will show up here."}
            action={
              isBrand ? (
                <Link href="/brand/collaborations/new" className="btn btn-gold btn-sm" prefetch={false}>
                  Invite a Creator
                </Link>
              ) : undefined
            }
          />
        ) : (
          rows.map((c) => {
            const other = otherById.get(isBrand ? c.creator_id : c.brand_id);
            const otherName = isBrand ? other?.full_name || other?.username : other?.business_name || other?.full_name;
            return (
              <Link href={`${basePath}/${c.id}`} className="collab-row" key={c.id} prefetch={false}>
                <div className="cr-party">
                  <div className="avatar sz-36">{initialsOf(otherName || "?")}</div>
                  <div style={{ minWidth: 0 }}>
                    <div className="fw-600">{otherName || "Unknown"}</div>
                    <div className="cr-meta">
                      {c.platform || "No platform"}
                      {c.deadline ? ` · Due ${fmtDate(c.deadline)}` : ""}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-16">
                  <span className="cr-amount">{fmtCurrencyLocalized(c.amount ?? 0, profile.country)}</span>
                  <StageBadge stage={c.stage as CollabStage} />
                </div>
              </Link>
            );
          })
        )}
      </div>
    </div>
  );
}
