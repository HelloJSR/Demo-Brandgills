import { getCurrentProfile } from "@/lib/auth/require-role";
import { isAgencyPortal } from "@/lib/portal";
import { toAgencyPath } from "@/lib/portal-path";
import { siteUrl } from "@/lib/email-template";
import { PageHeader } from "@/components/ui/PageHeader";
import { Icon } from "@/components/icons/Icon";
import { GrReviewFlow } from "@/components/google-reviews/GrReviewFlow";
import { getGrLocations } from "@/lib/google-reviews/data";
import { GR_BASE, reviewPagePath } from "@/lib/google-reviews/types";
import Link from "next/link";

// Google Reviews → Customer page: try the page customers see after scanning the review QR.
export default async function GoogleReviewsCustomerPage() {
  const profile = await getCurrentProfile();
  const [locations, agency] = await Promise.all([getGrLocations(profile.id), isAgencyPortal()]);
  const brand = profile.business_name || profile.full_name || "Your brand";
  const loc = locations.find((l) => l.active) ?? null;
  return (
    <div className="gr">
      <PageHeader title="Customer page" sub="What customers see after scanning your review QR." />
      <div className="gr-cp">
        <div className="gr-cp-phone">
          <div className="gr-cp-screen">
            <GrReviewFlow preview locationId={loc?.id ?? "preview"} brand={brand} location={loc?.title ?? "Downtown"} reviewUrl={loc?.review_url ?? "https://search.google.com/local/writereview"} />
          </div>
        </div>
        <div className="card gr-cp-info">
          <h3>How it works</h3>
          <ol className="gr-cp-steps">
            <li>
              <b>Stars first.</b> The customer taps how their visit was.
            </li>
            <li>
              <b>Highlights.</b> They pick what they liked, or what could be better.
            </li>
            <li>
              <b>A ready review.</b> We write a starting point from their picks; they change it to their own words.
            </li>
            <li>
              <b>Copy &amp; open Google.</b> The review is copied, Google&apos;s review box opens, they paste and post.
            </li>
          </ol>
          <p className="gr-note">
            Every customer gets the same Google button, whatever stars they pick. A private note to your team is offered alongside, never instead: hiding Google from unhappy customers (review gating) is against Google&apos;s rules.
          </p>
          {loc ? (
            <div className="gr-compose-acts">
              <a href={`${siteUrl()}${reviewPagePath(loc.id)}`} target="_blank" rel="noreferrer" className="btn btn-primary btn-sm">
                <Icon name="external" size={13} /> Open the live page
              </a>
            </div>
          ) : (
            <div className="gr-compose-acts">
              <Link href={agency ? toAgencyPath(`${GR_BASE}/locations`) : `${GR_BASE}/locations`} className="btn btn-primary btn-sm">
                <Icon name="plus" size={13} /> Add a location
              </Link>
            </div>
          )}
          <p className="gr-muted mt-12">This preview doesn&apos;t send anything. Try it.</p>
        </div>
      </div>
    </div>
  );
}
