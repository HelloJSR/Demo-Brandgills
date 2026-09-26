import { getCurrentProfile } from "@/lib/auth/require-role";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui/PageHeader";
import { EmptyState } from "@/components/ui/EmptyState";
import { Icon } from "@/components/icons/Icon";
import { PlatformBadge } from "@/components/creator/PlatformBadge";
import { SocialForm } from "./SocialForm";
import { removeSocialAccount, refreshYoutubeChannel, refreshMetaAccount } from "./actions";
import { fmtDate, fmtNumber } from "@/lib/format";
import { findStaleAccounts } from "@/lib/social-health";
import { ReconnectBanner } from "@/components/creator/ReconnectBanner";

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
      <ReconnectBanner accounts={findStaleAccounts(accounts ?? [], new Date().getTime())} showLink={false} />

      {(accounts ?? []).length === 0 ? (
        <div className="card mb-16">
          <EmptyState icon="social" title="No accounts connected yet" desc="Add your first platform below." compact />
        </div>
      ) : (
        <div className="social-accounts-grid mb-16">
          {(accounts ?? []).map((a) => {
            const autoSynced = AUTO_SYNCED.has(a.platform);
            const refreshAction =
              a.platform === "YouTube"
                ? refreshYoutubeChannel.bind(null, a.id, a.handle)
                : refreshMetaAccount.bind(null, a.id);
            const platformClass = `platform-${a.platform.toLowerCase()}`;
            return (
              <div className="social-account-card" key={a.id}>
                <div className="social-account-top">
                  <span className={`social-account-icon ${platformClass}`}>
                    <PlatformBadge name={a.platform} iconOnly />
                  </span>
                  <div style={{ minWidth: 0 }}>
                    <div className="social-account-name-row">
                      <span className="social-account-name">{a.platform}</span>
                      {autoSynced && <span className="badge badge-gold">Auto-synced</span>}
                    </div>
                    <div className="social-account-handle">{a.handle}</div>
                  </div>
                </div>

                <div className="social-account-stats">
                  <div>
                    <div className="social-account-stat-value">{fmtNumber(a.followers)}</div>
                    <div className="social-account-stat-label">Followers</div>
                  </div>
                  <div>
                    <div className="social-account-stat-value">{a.engagement > 0 ? `${a.engagement}%` : "—"}</div>
                    <div className="social-account-stat-label">Engagement</div>
                  </div>
                </div>

                <div className="social-account-footer">
                  <span className="social-account-synced">{a.last_synced_at ? `Last synced ${fmtDate(a.last_synced_at)}` : "Not synced yet"}</span>
                  <div className="social-account-actions">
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
              </div>
            );
          })}
        </div>
      )}

      <div className="card">
        <div className="card-header">
          <h3>Connect a Platform</h3>
        </div>
        <SocialForm />
      </div>
    </div>
  );
}
