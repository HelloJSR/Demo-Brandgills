import Link from "next/link";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { createClient } from "@/lib/supabase/server";
import { getPublicProfilesByIds } from "@/lib/collaboration-data";
import { PageHeader } from "@/components/ui/PageHeader";
import { EmptyState } from "@/components/ui/EmptyState";
import { fmtCurrencyLocalized } from "@/lib/currency";
import { fmtDate } from "@/lib/format";

export default async function CreatorAgreementsPage() {
  const profile = await getCurrentProfile();
  const supabase = await createClient();

  const { data: collabs } = await supabase.from("collaborations").select("id, brand_id").eq("creator_id", profile.id);
  const collabIds = (collabs ?? []).map((c) => c.id);
  const brandIds = Array.from(new Set((collabs ?? []).map((c) => c.brand_id)));

  const [{ data: agreements }, brandById] = await Promise.all([
    collabIds.length
      ? supabase
          .from("agreements")
          .select("id, collaboration_id, amount, status, created_at")
          .in("collaboration_id", collabIds)
          .order("created_at", { ascending: false })
      : Promise.resolve({ data: [] }),
    getPublicProfilesByIds(brandIds),
  ]);

  const brandByCollab = new Map((collabs ?? []).map((c) => [c.id, c.brand_id]));

  const rows = agreements ?? [];

  return (
    <div>
      <PageHeader title="Agreements" sub="Digital agreements from your collaborations, with e-signature and a full audit trail." />
      <div className="card">
        {rows.length === 0 ? (
          <EmptyState icon="agreement" title="No agreements yet" desc="Agreements are created automatically once you accept a collaboration invitation." />
        ) : (
          rows.map((a) => {
            const brandId = brandByCollab.get(a.collaboration_id);
            const brand = brandId ? brandById.get(brandId) : null;
            const brandName = brand?.business_name || brand?.full_name || "Brand";
            return (
              <Link prefetch={false} href={`/creator/collaborations/${a.collaboration_id}`} className="collab-row" key={a.id}>
                <div style={{ minWidth: 0 }}>
                  <div className="fw-600">{brandName}</div>
                  <div className="cr-meta">Created {fmtDate(a.created_at)}</div>
                </div>
                <div className="flex items-center gap-16">
                  <span className="cr-amount">{fmtCurrencyLocalized(a.amount, profile.country)}</span>
                  <span className={`badge badge-${a.status === "signed" ? "success" : "warning"}`}>
                    {a.status === "signed" ? "Signed" : "Pending Signature"}
                  </span>
                </div>
              </Link>
            );
          })
        )}
      </div>
    </div>
  );
}
