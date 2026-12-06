import { notFound } from "next/navigation";
import { AdminFormPage, FormSection } from "@/components/admin/AdminFormPage";
import { ActionForm } from "@/components/admin/ActionForm";
import { createAdminClient } from "@/lib/supabase/admin";
import { setCreatorFlags } from "../../actions";
import { setFeaturedPlacement } from "../../../reviews/actions";
import { loadAdminUser } from "../load";

// A user's Visibility & badges: creators get the verified badge, Featured (with
// its position) and discovery; brands and agencies get Featured (with its position).

function PositionField({ value }: { value: number | null }) {
  return (
    <div className="field" style={{ maxWidth: 260 }}>
      <label htmlFor="position">Position among featured</label>
      <input id="position" name="position" type="number" min="1" max="999" step="1" defaultValue={value ?? ""} placeholder="e.g. 1" />
      <span className="hint">1 shows first. Empty = after the numbered ones.</span>
    </div>
  );
}

export default async function VisibilityPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const u = await loadAdminUser(id);
  const type = u.profile.account_type;

  if (type === "brand" || type === "agency") {
    // "*": featured / featured_rank come with migration 0112.
    const { data: bp } = await createAdminClient().from("brand_profiles").select("*").eq("profile_id", id).maybeSingle();
    const row = (bp ?? {}) as { featured?: boolean; featured_rank?: number | null };
    return (
      <AdminFormPage backHref={u.back} backLabel={u.name} title="Visibility & badges" description="Control how this brand appears to creators." icon="star">
        <ActionForm action={setFeaturedPlacement.bind(null, id, "brand", null)} submitLabel="Save visibility" redirectTo={u.back} cancelHref={u.back}>
          <FormSection title="Featured">
            <label className="adm-toggle-row">
              <input type="checkbox" name="featured" defaultChecked={!!row.featured} />
              <div>
                <b>Featured brand</b>
                <span>Their campaigns lead the creators&apos; Find Collaborations list, with a Featured badge.</span>
              </div>
            </label>
            <PositionField value={row.featured_rank ?? null} />
          </FormSection>
        </ActionForm>
      </AdminFormPage>
    );
  }

  if (type !== "creator") notFound();
  // "*": featured_rank comes with migration 0112.
  const { data: cp } = await u.supabase.from("creator_profiles").select("*").eq("profile_id", id).maybeSingle();
  if (!cp) notFound();

  return (
    <AdminFormPage backHref={u.back} backLabel={u.name} title="Visibility & badges" description="Control how this creator appears to brands in discovery." icon="star">
      <ActionForm action={setCreatorFlags.bind(null, id)} submitLabel="Save visibility & badges" redirectTo={u.back} cancelHref={u.back}>
        <FormSection title="Badges">
          <label className="adm-toggle-row">
            <input type="checkbox" name="verified" defaultChecked={cp.verified} />
            <div>
              <b>Verified badge</b>
              <span>Shown next to their name everywhere on the platform.</span>
            </div>
          </label>
          <label className="adm-toggle-row">
            <input type="checkbox" name="featured" defaultChecked={cp.featured} />
            <div>
              <b>Featured creator</b>
              <span>Shown first in the brands&apos; Find Creators list, with a Featured badge.</span>
            </div>
          </label>
          <PositionField value={(cp as { featured_rank?: number | null }).featured_rank ?? null} />
        </FormSection>
        <FormSection title="Discovery">
          <label className="adm-toggle-row">
            <input type="checkbox" name="is_public" defaultChecked={cp.is_public} />
            <div>
              <b>Profile visible in discovery</b>
              <span>Untick to hide them from brand search without suspending the account.</span>
            </div>
          </label>
        </FormSection>
      </ActionForm>
    </AdminFormPage>
  );
}
