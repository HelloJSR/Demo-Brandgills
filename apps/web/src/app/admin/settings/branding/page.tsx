import { AdminFormPage, FormSection } from "@/components/admin/AdminFormPage";
import { ActionForm } from "@/components/admin/ActionForm";
import { getPlatformSettings } from "@/lib/platform-settings";
import { saveBranding } from "../actions";

export default async function BrandingSettingsPage() {
  const { branding, general } = await getPlatformSettings();
  return (
    <AdminFormPage
      backHref="/admin/settings"
      backLabel="Platform Settings"
      title="Branding"
      description="The logo in every portal's sidebar, the browser-tab icon, the tagline and the accent colour."
      icon="image"
    >
      <ActionForm action={saveBranding} submitLabel="Save branding" redirectTo="/admin/settings" cancelHref="/admin/settings">
        <FormSection title="Logo" hint="Square PNG/SVG works best (shown at 36×36 in the sidebar). Up to 2MB. Empty = the BG mark.">
          <div className="brand-asset-row">
            <span className="brand-asset-preview">
              {branding.logo_url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={branding.logo_url} alt="" />
              ) : (
                <b>BG</b>
              )}
            </span>
            <div className="field" style={{ flex: 1 }}>
              <label htmlFor="logo">Upload logo</label>
              <input id="logo" name="logo" type="file" accept="image/*" />
              {branding.logo_url && (
                <label className="checkbox-row mt-8">
                  <input type="checkbox" name="remove_logo" /> Remove current logo
                </label>
              )}
            </div>
          </div>
        </FormSection>
        <FormSection title="Browser tab icon" hint="A small square image (32×32 or 64×64). Empty = the default icon.">
          <div className="brand-asset-row">
            <span className="brand-asset-preview sm">
              {branding.favicon_url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={branding.favicon_url} alt="" />
              ) : (
                <b>BG</b>
              )}
            </span>
            <div className="field" style={{ flex: 1 }}>
              <label htmlFor="favicon">Upload icon</label>
              <input id="favicon" name="favicon" type="file" accept="image/*" />
              {branding.favicon_url && (
                <label className="checkbox-row mt-8">
                  <input type="checkbox" name="remove_favicon" /> Remove current icon
                </label>
              )}
            </div>
          </div>
        </FormSection>
        <FormSection title="Text & colour">
          <div className="input-row">
            <div className="field">
              <label htmlFor="tagline">Sidebar tagline</label>
              <input id="tagline" name="tagline" maxLength={60} defaultValue={branding.tagline} placeholder="AI Marketing Platform" />
              <div className="hint">Shown under “{general.platform_name}” in the creator and brand sidebars.</div>
            </div>
            <div className="field">
              <label htmlFor="accent_color">Accent colour</label>
              <input id="accent_color" name="accent_color" type="color" defaultValue={branding.accent_color || "#f3a33a"} style={{ height: 42, padding: 4 }} />
              <label className="checkbox-row mt-8">
                <input type="checkbox" name="reset_accent" defaultChecked={!branding.accent_color} /> Use the default gold
              </label>
            </div>
          </div>
        </FormSection>
      </ActionForm>
    </AdminFormPage>
  );
}
