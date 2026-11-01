import { getCurrentProfile } from "@/lib/auth/require-role";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui/PageHeader";
import { Icon } from "@/components/icons/Icon";
import { SocialPlatformCard, SOCIAL_PLATFORMS, LIVE_PLATFORMS } from "@/components/creator/SocialPlatformCard";
import { ConnectPlatform } from "./ConnectPlatform";
import { refreshYoutubeChannel, refreshMetaAccount } from "./actions";
import { findStaleAccounts } from "@/lib/social-health";
import { ReconnectBanner } from "@/components/creator/ReconnectBanner";
import { ownershipCode } from "@/lib/identity";

type AccountRow = { id: string; handle: string; followers: number; engagement: number; last_synced_at: string | null; ownership_verified: boolean };

function SocialGroup({ title, sub, platforms, accounts, profileId, startIndex }: { title: string; sub: string; platforms: string[]; accounts: Map<string, AccountRow>; profileId: string; startIndex: number }) {
  const code = ownershipCode(profileId);
  return (
    <section className="social-group">
      <div className="social-group-head">
        <b>{title}</b>
        <span>{sub}</span>
      </div>
      <div className="social-accounts-grid mb-16">
        {platforms.map((platform, i) => {
          const a = accounts.get(platform);
          return (
            <SocialPlatformCard
              key={platform}
              platform={platform}
              account={a}
              index={startIndex + i}
              refreshAction={a ? (platform === "YouTube" ? refreshYoutubeChannel.bind(null, a.id, a.handle) : refreshMetaAccount.bind(null, a.id)) : undefined}
              connectSlot={<ConnectPlatform platform={platform} code={code} connected={!!a} verified={!!a?.ownership_verified} />}
            />
          );
        })}
      </div>
    </section>
  );
}

export default async function CreatorSocialPage({
  searchParams,
}: {
  searchParams: Promise<{ meta_success?: string; meta_error?: string }>;
}) {
  const { meta_success, meta_error } = await searchParams;
  const profile = await getCurrentProfile();
  const supabase = await createClient();
  const full = await supabase
    .from("social_accounts")
    .select("id, platform, handle, followers, engagement, last_synced_at, ownership_verified")
    .eq("creator_id", profile.id)
    .order("followers", { ascending: false });
  // Until migration 0054 has run the column doesn't exist — fall back quietly.
  const accounts = full.error
    ? ((await supabase.from("social_accounts").select("id, platform, handle, followers, engagement, last_synced_at").eq("creator_id", profile.id).order("followers", { ascending: false })).data ?? []).map((a) => ({ ...a, ownership_verified: false }))
    : (full.data ?? []);

  const byPlatform = new Map<string, AccountRow>(accounts.map((a) => [a.platform, a]));
  const livePlatforms = SOCIAL_PLATFORMS.filter((p) => LIVE_PLATFORMS.includes(p));
  const soonPlatforms = SOCIAL_PLATFORMS.filter((p) => !LIVE_PLATFORMS.includes(p));

  return (
    <div>
      <PageHeader title="Social Accounts" sub="Connect your channels so brands can see your reach." />

      <div className="idn-banner">
        <span className="idn-ic">
          <Icon name="shield" size={20} />
        </span>
        <div>
          <b>One creator · one identity · one BrandGills account</b>
          <p>
            Every channel you connect is tied to this account and can&apos;t be linked to another one. That keeps brands&apos; campaigns fair and your reach numbers trusted.
          </p>
          <ul>
            <li>
              <Icon name="check" size={12} /> Instagram, Facebook &amp; YouTube are verified at connect, Snapchat with its own login — no typing someone else&apos;s handle
            </li>
            <li>
              <Icon name="check" size={12} /> A channel already on another account is blocked automatically
            </li>
            <li>
              <Icon name="check" size={12} /> Need to change your identity? Create a new account — contact Support to close this one
            </li>
          </ul>
        </div>
      </div>

      {meta_success && (
        <div className="badge badge-success mb-16" style={{ display: "flex" }}>
          {meta_success}
        </div>
      )}
      {meta_error && <div className="auth-error">{meta_error}</div>}
      <ReconnectBanner accounts={findStaleAccounts(accounts ?? [], new Date().getTime())} showLink={false} />

      <div className="social-section-head">
        <h3>Your platforms</h3>
        <span className="social-count">
          {byPlatform.size} of {SOCIAL_PLATFORMS.length} connected
        </span>
      </div>
      <SocialGroup title="Connect now" sub="Verified login — these channels are confirmed as yours." platforms={livePlatforms} accounts={byPlatform} profileId={profile.id} startIndex={0} />
      <SocialGroup title="More platforms" sub="Live login is on its way. For now you can add them yourself — they show as self-reported." platforms={soonPlatforms} accounts={byPlatform} profileId={profile.id} startIndex={livePlatforms.length} />
    </div>
  );
}
