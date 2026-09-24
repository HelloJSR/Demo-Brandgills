import { notFound } from "next/navigation";
import { AdminFormPage, FormSection } from "@/components/admin/AdminFormPage";
import { ActionForm } from "@/components/admin/ActionForm";
import { setCreatorFlags } from "../../actions";
import { loadAdminUser } from "../load";

export default async function CreatorVisibilityPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const u = await loadAdminUser(id);
  if (u.profile.account_type !== "creator") notFound();
  const { data: cp } = await u.supabase.from("creator_profiles").select("verified, featured, is_public").eq("profile_id", id).maybeSingle();
  if (!cp) notFound();

  return (
    <AdminFormPage
      backHref={u.back}
      backLabel={u.name}
      title="Visibility & badges"
      description="Control how this creator appears to brands in discovery."
      icon="star"
    >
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
              <span>Highlighted to brands in discovery.</span>
            </div>
          </label>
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
