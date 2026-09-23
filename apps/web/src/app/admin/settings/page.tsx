import Link from "next/link";
import { PageHeader } from "@/components/ui/PageHeader";
import { ActionForm } from "@/components/admin/ActionForm";
import { SectionCard, StatusBadge } from "@/components/admin/AdminUi";
import { getPlatformSettings } from "@/lib/platform-settings";
import { getIntegrations } from "@/lib/admin/integrations";
import { savePlatformSettings } from "./actions";

// General platform configuration (§4.18 "Manage general platform settings
// including branding, notification settings, email configurations, payment
// integrations, communication channels, and platform preferences").
// Provider API keys are environment variables — this page only reports
// whether each one is configured, never its value.
export default async function AdminSettingsPage() {
  const settings = await getPlatformSettings();

  const integrations = getIntegrations();

  return (
    <div>
      <PageHeader title="Platform Settings" />
      <div className="admin-two-col">
        <div>
          <SectionCard title="General">
            <ActionForm action={savePlatformSettings.bind(null, "general")} submitLabel="Save general settings">
              <div className="field">
                <label>Platform name</label>
                <input name="platform_name" defaultValue={settings.general.platform_name} />
              </div>
              <div className="field-grid admin-compact-grid">
                <div className="field">
                  <label>Support e-mail</label>
                  <input name="support_email" type="email" defaultValue={settings.general.support_email} placeholder="support@brandgills.com" />
                </div>
                <div className="field">
                  <label>Support phone</label>
                  <input name="support_phone" defaultValue={settings.general.support_phone} placeholder="+91 …" />
                </div>
              </div>
              <div className="field">
                <label>Auto sign-out after inactivity (minutes)</label>
                <input name="session_timeout_minutes" type="number" min="5" max="1440" defaultValue={settings.general.session_timeout_minutes} />
                <div className="hint">Applies to every portal (§9 Secure Authentication — automatic session timeout).</div>
              </div>
              <label className="checkbox-row mb-12">
                <input type="checkbox" name="maintenance_mode" defaultChecked={settings.general.maintenance_mode} /> Maintenance mode — show a maintenance
                banner across the Creator and Brand portals
              </label>
            </ActionForm>
          </SectionCard>

          <SectionCard title="Notification Channels">
            <p className="text-xs text-muted mb-12">
              Which channels BrandGills may use for automatic notifications. In-app notifications are always on. A channel only sends once its provider is
              configured (see Integrations).
            </p>
            <ActionForm action={savePlatformSettings.bind(null, "notifications")} submitLabel="Save channels">
              <label className="checkbox-row mb-8">
                <input type="checkbox" name="email" defaultChecked={settings.notifications.email} /> E-mail
              </label>
              <label className="checkbox-row mb-8">
                <input type="checkbox" name="whatsapp" defaultChecked={settings.notifications.whatsapp} /> WhatsApp
              </label>
              <label className="checkbox-row mb-8">
                <input type="checkbox" name="sms" defaultChecked={settings.notifications.sms} /> SMS
              </label>
              <label className="checkbox-row mb-12">
                <input type="checkbox" name="push" defaultChecked={settings.notifications.push} /> Browser / mobile push
              </label>
            </ActionForm>
          </SectionCard>
        </div>

        <div>
          <div id="integrations" />
          <SectionCard title="Integrations">
            {integrations.map((i) => (
              <div className="partner-row" key={i.name}>
                <span className="text-sm">{i.name}</span>
                <StatusBadge tone={i.ok ? "success" : "neutral"}>{i.ok ? "Configured" : "Not configured"}</StatusBadge>
              </div>
            ))}
            <p className="text-xs text-muted mt-8">
              API keys are set as server environment variables (see <code>.env.example</code>) and are never stored in the database or shown here.
            </p>
          </SectionCard>

          <SectionCard title="Related Settings">
            <div className="admin-quick-links">
              <Link className="link" href="/admin/pricing">
                Commission, credit packages & payout rules →
              </Link>
              <Link className="link" href="/admin/memberships">
                Membership plans →
              </Link>
              <Link className="link" href="/admin/ai-usage">
                AI providers, costs & limits →
              </Link>
              <Link className="link" href="/admin/sales">
                Sales commission defaults →
              </Link>
              <Link className="link" href="/admin/content">
                Terms, privacy policy, FAQs & blog →
              </Link>
            </div>
          </SectionCard>
        </div>
      </div>
    </div>
  );
}
