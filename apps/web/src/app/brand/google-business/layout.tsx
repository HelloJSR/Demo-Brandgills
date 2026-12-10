import type { ReactNode } from "react";
import { FeatureGate } from "@/components/access/FeatureGate";
import { EmptyState } from "@/components/ui/EmptyState";
import { ReviewQrStudio } from "@/components/brand/ReviewQrStudio";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { createClient } from "@/lib/supabase/server";
import { placeIdOf } from "@/lib/review-link";
import { setupPending } from "@/lib/setup-pending";
import { grMissingMigration } from "@/lib/google-reviews/data";
import "../../google-reviews.css";

// Google Reviews. Admin → Access Control decides whether this section is
// free, needs a one-time credit unlock, or is turned off.
export default function Layout({ children }: { children: ReactNode }) {
  return (
    <FeatureGate featureKey="brand.google_business">
      <Ready>{children}</Ready>
    </FeatureGate>
  );
}

// Until migration 0092 is run the brand keeps the review link and QR poster it already had.
async function Ready({ children }: { children: ReactNode }) {
  if (!(await grMissingMigration())) return <>{children}</>;
  const profile = await getCurrentProfile();
  const supabase = await createClient();
  const { data: bp } = await supabase.from("brand_profiles").select("*").eq("profile_id", profile.id).maybeSingle();
  const reviewUrl = (bp?.google_review_url as string | null | undefined) ?? null;
  return (
    <div>
      <EmptyState
        icon="star"
        title="Google Reviews is almost ready"
        desc={setupPending("Run supabase/migrations/0092_google_reviews.sql in the Supabase SQL editor. Then Dashboard, Reviews, AI auto-reply, Alerts, Ask for reviews, Locations & QR and Customer page all open.")}
      />
      <h3 className="gr-pending-h">Meanwhile: your review link &amp; QR poster</h3>
      <ReviewQrStudio
        brandName={profile.business_name || profile.full_name || "Your brand"}
        logoUrl={(bp?.logo_url as string | null | undefined) ?? null}
        initialPlace={placeIdOf(reviewUrl)}
        initialHeadline={(bp?.review_qr_headline as string | null | undefined) ?? ""}
      />
    </div>
  );
}
