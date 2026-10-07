import type { ReactNode } from "react";
import Link from "next/link";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { pageAccess } from "@/lib/features";
import { unlockFeatureForm } from "@/lib/actions/features";
import { EmptyState } from "@/components/ui/EmptyState";
import { UnlockButton } from "@/components/access/UnlockButton";
import { featureItem } from "@brandgills/shared";

// Wraps a portal section (used from that section's layout.tsx) so the
// admin's Access Control setting for it is enforced on the server:
// Off → "turned off" screen, Credits (not yet unlocked) → unlock screen.
export async function FeatureGate({ featureKey, children }: { featureKey: string; children: ReactNode }) {
  const profile = await getCurrentProfile();
  const access = await pageAccess(profile.id, featureKey);
  if (access.state === "open") return <>{children}</>;

  const item = featureItem(featureKey);
  const title = item?.title ?? "This feature";
  const walletHref = `/${profile.account_type}/wallet`;

  if (access.state === "off" && access.plan) {
    // The member's plan doesn't include this section: shown locked, with the way to get it.
    const plansHref = profile.account_type === "brand" ? "/brand/membership" : `/${profile.account_type}/wallet`;
    return (
      <div className="feature-gate">
        <EmptyState
          icon="lock"
          title={`${title} isn't in your plan`}
          desc={`${item?.description ?? ""} Your current membership doesn't include this section. Upgrade your plan to open it.`.trim()}
          action={
            <div className="feature-gate-actions">
              <Link href={plansHref} className="btn btn-gold">
                View membership plans
              </Link>
            </div>
          }
        />
      </div>
    );
  }

  if (access.state === "off") {
    return (
      <div className="feature-gate">
        <EmptyState icon="lock" title={`${title} is unavailable`} desc="BrandGills has turned this feature off for now. It will appear again when it's re-enabled." />
      </div>
    );
  }

  return (
    <div className="feature-gate">
      <EmptyState
        icon="lock"
        title={`Unlock ${title}`}
        desc={`${item?.description ?? ""} Unlock it once for ${access.credits} credit${access.credits === 1 ? "" : "s"} and it stays open for you.`.trim()}
        action={
          <div className="feature-gate-actions">
            <UnlockButton action={unlockFeatureForm.bind(null, featureKey)} credits={access.credits} label="Unlock" what={title} className="btn btn-gold" />
            <Link href={walletHref} className="btn btn-secondary">
              Buy credits
            </Link>
          </div>
        }
      />
    </div>
  );
}
