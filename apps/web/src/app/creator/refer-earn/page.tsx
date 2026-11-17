import { headers } from "next/headers";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { getPlatformSettings } from "@/lib/platform-settings";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui/PageHeader";
import { EmptyState } from "@/components/ui/EmptyState";
import { ReferView } from "@/components/refer/ReferView";
import { ensureReferCode, myReferStats, referForCreator, referRunning, refLinkPath } from "@/lib/creator-refer";
import "../../refer-earn.css";

// Creator menu → Refer & Earn: the creator's own link to the landing page the
// admin set (Admin → Platform Settings → Refer & Earn), share kit and progress.
export default async function CreatorReferEarnPage() {
  const [profile, settings] = await Promise.all([getCurrentProfile(), getPlatformSettings()]);
  const r = settings.creator_refer;
  const supabase = await createClient();
  const { data: cp } = await supabase.from("creator_profiles").select("verified").eq("profile_id", profile.id).maybeSingle();
  const forMe = referForCreator(r, { country: profile.country ?? null, verified: !!cp?.verified });

  if (!forMe || !r.url || !referRunning(r)) {
    const ended = forMe && r.url && r.ends_on && r.ends_on < new Date().toISOString().slice(0, 10);
    return (
      <div>
        <PageHeader title="Refer & Earn" />
        <EmptyState icon="users" title={ended ? "This offer has ended" : "Refer & Earn is coming soon"} desc={ended ? "Watch this space for the next one." : "BrandGills will share the details here shortly."} />
      </div>
    );
  }

  const code = await ensureReferCode(profile);
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  const origin = host ? `${h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https")}://${host}` : "https://app.brandgills.ai";
  const link = code ? `${origin}${refLinkPath(code)}` : r.url;
  const stats = await myReferStats(profile.id).catch(() => ({ clicks: 0, joined: 0, rewarded: 0, waiting: 0 }));
  const name = (profile.full_name ?? profile.username ?? "").split(/\s+/)[0] || "A creator";

  return (
    <div>
      <PageHeader title={r.title} sub={r.text} />
      <ReferView r={r} name={name} link={link} stats={stats} />
    </div>
  );
}
