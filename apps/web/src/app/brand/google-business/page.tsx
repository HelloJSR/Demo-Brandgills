import { PageHeader } from "@/components/ui/PageHeader";
import { ReviewQrStudio } from "@/components/brand/ReviewQrStudio";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { createClient } from "@/lib/supabase/server";
import { placeIdOf } from "@/lib/review-link";

export default async function BrandGoogleBusinessPage() {
  const profile = await getCurrentProfile();
  const supabase = await createClient();
  // select("*") so the page still works before migration 0045 adds the columns.
  const { data: bp } = await supabase.from("brand_profiles").select("*").eq("profile_id", profile.id).maybeSingle();
  const reviewUrl = (bp?.google_review_url as string | null | undefined) ?? null;

  return (
    <div>
      <PageHeader title="Google reviews" sub="Turn happy customers into Google reviews — a review link and a printable QR poster for your counter, table or packaging." />
      <ReviewQrStudio
        brandName={profile.business_name || profile.full_name || "Your brand"}
        logoUrl={(bp?.logo_url as string | null | undefined) ?? null}
        initialPlace={placeIdOf(reviewUrl)}
        initialHeadline={(bp?.review_qr_headline as string | null | undefined) ?? ""}
      />
      <p className="text-sm text-muted mt-16">Replying to reviews from here needs Google Business Profile API access — it will appear on this page once connected.</p>
    </div>
  );
}
