import { requireRole } from "@/lib/auth/require-role";
import { createClient } from "@/lib/supabase/server";
import { getPublicProfilesByIds } from "@/lib/collaboration-data";
import { PageHeader } from "@/components/ui/PageHeader";
import { EmptyState } from "@/components/ui/EmptyState";
import { approveVerification, rejectVerification } from "./actions";

export default async function AdminVerificationsPage() {
  await requireRole("admin");
  const supabase = await createClient();

  const { data: pending } = await supabase
    .from("creator_profiles")
    .select("profile_id, license_number, license_document_url, updated_at")
    .eq("verification_status", "pending")
    .order("updated_at", { ascending: true });

  const rows = pending ?? [];
  const profileById = await getPublicProfilesByIds(rows.map((r) => r.profile_id));

  const withDocs = await Promise.all(
    rows.map(async (r) => {
      let docUrl: string | null = null;
      if (r.license_document_url) {
        const { data } = await supabase.storage.from("creator-licenses").createSignedUrl(r.license_document_url, 600);
        docUrl = data?.signedUrl ?? null;
      }
      const p = profileById.get(r.profile_id);
      return { ...r, docUrl, name: p?.full_name || p?.business_name || p?.username || "Creator" };
    }),
  );

  return (
    <div>
      <PageHeader title="Creator Verifications" sub="Review license submissions and approve the Verified Creator badge." />
      {withDocs.length === 0 ? (
        <EmptyState icon="shield" title="No pending verifications" desc="New license submissions will show up here." />
      ) : (
        <div className="card">
          {withDocs.map((r) => (
            <div className="partner-row" key={r.profile_id}>
              <div style={{ minWidth: 0 }}>
                <div className="pr-name">{r.name}</div>
                <div className="text-xs text-muted mt-8">License #{r.license_number}</div>
                {r.docUrl && (
                  <a href={r.docUrl} target="_blank" rel="noreferrer" className="link text-xs mt-8" style={{ display: "inline-block" }}>
                    View document
                  </a>
                )}
              </div>
              <div style={{ display: "flex", gap: 8 }}>
                <form action={approveVerification.bind(null, r.profile_id)}>
                  <button type="submit" className="btn btn-gold btn-sm">
                    Approve
                  </button>
                </form>
                <form action={rejectVerification.bind(null, r.profile_id)} style={{ display: "flex", gap: 6 }}>
                  <input name="reason" type="text" placeholder="Reason (optional)" style={{ width: 150 }} />
                  <button type="submit" className="btn btn-secondary btn-sm">
                    Reject
                  </button>
                </form>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
