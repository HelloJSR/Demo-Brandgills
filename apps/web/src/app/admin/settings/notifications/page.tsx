import { AdminFormPage, FormSection } from "@/components/admin/AdminFormPage";
import { ActionForm } from "@/components/admin/ActionForm";
import { getPlatformSettings } from "@/lib/platform-settings";
import { getIntegrations } from "@/lib/admin/integrations";
import { savePlatformSettings } from "../actions";

const CHANNELS = [
  { key: "email", label: "E-mail", integration: "email", hint: "Registrations, agreements, payments, reminders." },
  { key: "whatsapp", label: "WhatsApp", integration: "whatsapp", hint: "Approved templates for invitations, payments and reminders." },
  { key: "sms", label: "SMS", integration: "sms", hint: "OTP, payment updates and urgent reminders." },
  { key: "push", label: "Browser / mobile push", integration: "push", hint: "Real-time alerts for platform activity." },
] as const;

export default async function NotificationChannelsPage() {
  const settings = await getPlatformSettings();
  const connected = new Map(getIntegrations().map((i) => [i.key, i.ok]));
  return (
    <AdminFormPage
      backHref="/admin/settings"
      backLabel="Platform Settings"
      title="Notification channels"
      description="Which channels BrandGills may use for automatic notifications. In-app notifications are always on."
      icon="bell"
    >
      <ActionForm action={savePlatformSettings.bind(null, "notifications")} submitLabel="Save channels" redirectTo="/admin/settings" cancelHref="/admin/settings">
        <FormSection title="Channels" hint="A channel only sends once its provider is configured.">
          {CHANNELS.map((c) => (
            <label className="adm-toggle-row" key={c.key}>
              <input type="checkbox" name={c.key} defaultChecked={settings.notifications[c.key]} />
              <div>
                <b>
                  {c.label}
                  {!connected.get(c.integration) && <span className="badge badge-neutral" style={{ marginLeft: 8 }}>Provider not connected</span>}
                </b>
                <span>{c.hint}</span>
              </div>
            </label>
          ))}
        </FormSection>
      </ActionForm>
    </AdminFormPage>
  );
}
