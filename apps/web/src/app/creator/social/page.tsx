import { getCurrentProfile } from "@/lib/auth/require-role";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui/PageHeader";
import { EmptyState } from "@/components/ui/EmptyState";
import { Icon } from "@/components/icons/Icon";
import { SocialForm } from "./SocialForm";
import { removeSocialAccount, refreshYoutubeChannel, refreshMetaAccount } from "./actions";
import { fmtDate } from "@/lib/format";

const AUTO_SYNCED = new Set(["YouTube", "Instagram", "Facebook"]);

export default async function CreatorSocialPage({
  searchParams,
}: {
  searchParams: Promise<{ meta_success?: string; meta_error?: string }>;
}) {
  const { meta_success, meta_error } = await searchParams;
  const profile = await getCurrentProfile();
  const supabase = await createClient();
  const { data: accounts } = await supabase
    .from("social_accounts")
    .select("id, platform, handle, followers, engagement, last_synced_at")
    .eq("creator_id", profile.id)
    .order("followers", { ascending: false });

  return (
    <div>
      <PageHeader title="Social Accounts" sub="Connect your channels so brands can see your reach." />

      {meta_success && (
        <div className="badge badge-success mb-16" style={{ display: "flex" }}>
          {meta_success}
        </div>
      )}
      {meta_error && <div className="auth-error">{meta_error}</div>}

      <div className="card mb-16">
        {(accounts ?? []).length === 0 ? (
          <EmptyState icon="social" title="No accounts connected yet" desc="Add your first platform below." compact />
        ) : (
          (accounts ?? []).map((a) => {
            const autoSynced = AUTO_SYNCED.has(a.platform);
            const refreshAction =
              a.platform === "YouTube"
                ? refreshYoutubeChannel.bind(null, a.id, a.handle)
                : refreshMetaAccount.bind(null, a.id);
            return (
              <div className="partner-row" key={a.id}>
                <div style={{ minWidth: 0 }}>
                  <div className="pr-id">
                    {a.platform}
                    {autoSynced && (
                      <span className="badge badge-gold" style={{ marginLeft: 8 }}>
                        Auto-synced
                      </span>
                    )}
                  </div>
                  <div className="pr-name">{a.handle}</div>
                  {a.last_synced_at && <div className="text-xs text-muted mt-8">Last synced {fmtDate(a.last_synced_at)}</div>}
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
                  <span className="text-sm text-muted">
                    {a.followers.toLocaleString("en-IN")} followers
                    {a.engagement > 0 ? ` · ${a.engagement}% engagement` : ""}
                  </span>
                  {autoSynced && (
                    <form action={refreshAction}>
                      <button type="submit" className="icon-btn" title="Sync now" style={{ width: 30, height: 30 }}>
                        <Icon name="refresh" size={14} />
                      </button>
                    </form>
                  )}
                  <form action={removeSocialAccount.bind(null, a.id)}>
                    <button type="submit" className="icon-btn" title="Remove" style={{ width: 30, height: 30 }}>
                      <Icon name="trash" size={14} />
                    </button>
                  </form>
                </div>
              </div>
            );
          })
        )}
      </div>

      <div className="card">
        <div className="card-header">
          <h3>Connect a Platform</h3>
        </div>
        <SocialForm />
      </div>
    </div>
  );
}
