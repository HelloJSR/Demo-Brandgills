import Link from "next/link";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { createClient } from "@/lib/supabase/server";
import { getPublicProfilesByIds } from "@/lib/collaboration-data";
import { PageHeader } from "@/components/ui/PageHeader";
import { EmptyState } from "@/components/ui/EmptyState";
import { initialsOf, fmtDate } from "@/lib/format";

export default async function CreatorChatPage() {
  const profile = await getCurrentProfile();
  const supabase = await createClient();

  const { data: threads } = await supabase
    .from("chat_threads")
    .select("id, collaboration_id, brand_id")
    .eq("creator_id", profile.id);

  const rows = threads ?? [];
  const brandIds = Array.from(new Set(rows.map((t) => t.brand_id)));
  const brandById = await getPublicProfilesByIds(brandIds);

  const withLastMessage = await Promise.all(
    rows.map(async (t) => {
      const { data: last } = await supabase
        .from("chat_messages")
        .select("body, created_at")
        .eq("thread_id", t.id)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      return { ...t, last };
    }),
  );

  return (
    <div>
      <PageHeader title="Chat &amp; Negotiation" sub="Messages with brands, organized by collaboration." />
      <div className="card">
        {withLastMessage.length === 0 ? (
          <EmptyState icon="chat" title="No conversations yet" desc="Chat opens automatically once a brand invites you to collaborate." />
        ) : (
          withLastMessage.map((t) => {
            const brand = brandById.get(t.brand_id);
            const name = brand?.business_name || brand?.full_name || "Brand";
            return (
              <Link prefetch={false} href={`/creator/collaborations/${t.collaboration_id}`} className="collab-row" key={t.id}>
                <div className="cr-party">
                  <div className="avatar sz-36">{initialsOf(name)}</div>
                  <div style={{ minWidth: 0 }}>
                    <div className="fw-600">{name}</div>
                    <div className="cr-meta">{t.last?.body || "No messages yet"}</div>
                  </div>
                </div>
                {t.last && <span className="text-xs text-muted">{fmtDate(t.last.created_at)}</span>}
              </Link>
            );
          })
        )}
      </div>
    </div>
  );
}
