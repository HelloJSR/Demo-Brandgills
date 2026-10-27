import { AdminFormPage, FormSection } from "@/components/admin/AdminFormPage";
import { ActionForm } from "@/components/admin/ActionForm";
import { getPlatformSettings } from "@/lib/platform-settings";
import { savePlatformSettings } from "../actions";

export default async function GeneralSettingsPage() {
  const settings = await getPlatformSettings();
  return (
    <AdminFormPage
      backHref="/admin/settings"
      backLabel="Platform Settings"
      title="General settings"
      description="Platform identity, support contacts, session security and maintenance mode."
      icon="settings"
    >
      <ActionForm action={savePlatformSettings.bind(null, "general")} submitLabel="Save general settings" redirectTo="/admin/settings" cancelHref="/admin/settings">
        <FormSection title="Platform">
          <div className="field">
            <label htmlFor="platform_name">Platform name</label>
            <input id="platform_name" name="platform_name" defaultValue={settings.general.platform_name} />
          </div>
        </FormSection>
        <FormSection title="Support contacts" hint="Shown to users on the Help & Support pages.">
          <div className="adm-fields-2">
            <div className="field">
              <label htmlFor="support_email">Support e-mail</label>
              <input id="support_email" name="support_email" type="email" defaultValue={settings.general.support_email} placeholder="support@brandgills.com" />
            </div>
            <div className="field">
              <label htmlFor="support_phone">Support phone</label>
              <input id="support_phone" name="support_phone" defaultValue={settings.general.support_phone} placeholder="+971 …" />
            </div>
          </div>
        </FormSection>
        <FormSection title="Security" hint="Applies to every portal (§9 Secure Authentication — automatic session timeout).">
          <div className="field" style={{ maxWidth: 300 }}>
            <label htmlFor="session_timeout_minutes">Auto sign-out after inactivity (minutes)</label>
            <input id="session_timeout_minutes" name="session_timeout_minutes" type="number" min="5" max="1440" defaultValue={settings.general.session_timeout_minutes} />
          </div>
          <label className="adm-toggle-row">
            <input type="checkbox" name="self_password_reset" defaultChecked={settings.general.self_password_reset} />
            <div>
              <b>Let people reset their own password</b>
              <span>On: &ldquo;Forgot password&rdquo; e-mails a reset link straight away. Off: the request comes to you, and you send a reset link or a new password from the user&apos;s page in one click.</span>
            </div>
          </label>
        </FormSection>
        <FormSection title="Maintenance">
          <label className="adm-toggle-row">
            <input type="checkbox" name="maintenance_mode" defaultChecked={settings.general.maintenance_mode} />
            <div>
              <b>Maintenance mode</b>
              <span>Shows a maintenance banner across the Creator and Brand portals.</span>
            </div>
          </label>
        </FormSection>
      </ActionForm>
    </AdminFormPage>
  );
}
