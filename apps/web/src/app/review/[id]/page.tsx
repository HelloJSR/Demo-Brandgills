import type { Metadata, Viewport } from "next";
import { createAdminClient } from "@/lib/supabase/admin";
import { GrReviewFlow } from "@/components/google-reviews/GrReviewFlow";
import "../../google-reviews.css";

// What a customer sees after scanning a review QR or tapping the link in a
// review request: stars, highlights, a suggested review and the Google button.

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Leave a review", robots: { index: false, follow: false } };
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#0b0b0e" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function ReviewPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const admin = createAdminClient();
  const { data: loc } = UUID.test(id) ? await admin.from("gr_locations").select("id, brand_id, title, review_url, active").eq("id", id).maybeSingle() : { data: null };
  if (!loc || !loc.active) {
    return (
      <main className="grp-page">
        <div className="grp">
          <div className="grp-card grp-done">
            <h1>This review page isn&apos;t available</h1>
            <p className="grp-sub">Please ask the staff for the latest QR code.</p>
          </div>
          <p className="grp-foot">Powered by BrandGills</p>
        </div>
      </main>
    );
  }
  const { data: p } = await admin.from("profiles").select("business_name, full_name").eq("id", loc.brand_id).maybeSingle();
  return (
    <main className="grp-page">
      <GrReviewFlow locationId={loc.id} brand={p?.business_name || p?.full_name || "Us"} location={loc.title} reviewUrl={loc.review_url} />
    </main>
  );
}
