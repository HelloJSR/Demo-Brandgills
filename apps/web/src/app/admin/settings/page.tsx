import Link from "next/link";
import { Icon, type IconName } from "@/components/icons/Icon";
import { StatusBadge } from "@/components/admin/AdminUi";
import { getPlatformSettings } from "@/lib/platform-settings";
import { resolveInvoiceFormat } from "@/lib/invoice-format";
import { getIntegrations } from "@/lib/admin/integrations";

// General platform configuration (§4.18 "Manage general platform settings
// including branding, notification settings, email configurations, payment
// integrations, communication channels, and platform preferences").
// Overview only — each group is edited on its own page. Provider API keys
// are environment variables; this page only reports whether each one is
// configured, never its value.
export default async function AdminSettingsPage() {
  const settings = await getPlatformSettings();
  const integrations = getIntegrations();
  const channels = (["email", "whatsapp", "sms", "push"] as const).filter((c) => settings.notifications[c]);

  const related: { href: string; label: string; desc: string; icon: IconName }[] = [
    { href: "/admin/pricing", label: "Credits & Commission", desc: "Credit packages, commission and payout rules", icon: "target" },
    { href: "/admin/memberships", label: "Membership Plans", desc: "Plans, prices and benefits", icon: "loyalty" },
    { href: "/admin/coupons", label: "Membership Coupons", desc: "Discount codes for creators, brands and agencies", icon: "star" },
    { href: "/admin/access", label: "Access Control", desc: "What's locked and what unlocking costs", icon: "lock" },
    { href: "/admin/ai-usage/settings", label: "AI providers & limits", desc: "Providers, credit costs and limits", icon: "ai" },
    { href: "/admin/sales/settings", label: "Sales commission", desc: "Direct and team commission levels", icon: "sales" },
    { href: "/admin/content", label: "Website Content", desc: "Terms, privacy policy, FAQs and blog", icon: "mediakit" },
  ];

  return (
    <div>
      <div className="adm-list-head">
        <div>
          <h3>Platform</h3>
          <p>Identity, security and how BrandGills talks to users.</p>
        </div>
      </div>
      <div className="adm-summary-grid">
        <div className="adm-summary">
          <div className="adm-summary-top">
            <span className="adm-summary-icon">
              <Icon name="settings" size={16} />
            </span>
            <div className="adm-summary-title">
              <h4>General</h4>
              <p>Name, support contacts, security</p>
            </div>
            {settings.general.maintenance_mode && <StatusBadge tone="warning">Maintenance on</StatusBadge>}
          </div>
          <div className="adm-summary-rows">
            <div>
              <span>Platform name</span>
              <b>{settings.general.platform_name}</b>
            </div>
            <div>
              <span>Support e-mail</span>
              <b>{settings.general.support_email || "—"}</b>
            </div>
            <div>
              <span>Support phone</span>
              <b>{settings.general.support_phone || "—"}</b>
            </div>
            <div>
              <span>Auto sign-out</span>
              <b>{settings.general.session_timeout_minutes} min</b>
            </div>
          </div>
          <div className="adm-summary-foot">
            <span />
            <Link href="/admin/settings/general" className="btn btn-secondary btn-sm">
              <Icon name="edit" size={13} /> Edit
            </Link>
          </div>
        </div>

        <div className="adm-summary">
          <div className="adm-summary-top">
            <span className="adm-summary-icon">
              <Icon name="image" size={16} />
            </span>
            <div className="adm-summary-title">
              <h4>Branding</h4>
              <p>Logo, tab icon, tagline, accent colour</p>
            </div>
          </div>
          <div className="adm-summary-rows">
            <div>
              <span>Logo</span>
              <b>{settings.branding.logo_url ? "Uploaded" : "Default mark"}</b>
            </div>
            <div>
              <span>Tab icon</span>
              <b>{settings.branding.favicon_url ? "Uploaded" : "Default"}</b>
            </div>
            <div>
              <span>Tagline</span>
              <b>{settings.branding.tagline || "AI Marketing Platform"}</b>
            </div>
            <div>
              <span>Accent</span>
              <b style={settings.branding.accent_color ? { color: settings.branding.accent_color } : undefined}>{settings.branding.accent_color || "Default gold"}</b>
            </div>
          </div>
          <div className="adm-summary-foot">
            <span />
            <Link href="/admin/settings/branding" className="btn btn-secondary btn-sm">
              <Icon name="edit" size={13} /> Edit
            </Link>
          </div>
        </div>

        <div className="adm-summary">
          <div className="adm-summary-top">
            <span className="adm-summary-icon">
              <Icon name="users" size={16} />
            </span>
            <div className="adm-summary-title">
              <h4>Refer & Earn</h4>
              <p>Landing page on the Creator menu</p>
            </div>
            <StatusBadge tone={settings.creator_refer.enabled && settings.creator_refer.url ? "success" : "neutral"}>{settings.creator_refer.enabled ? (settings.creator_refer.url ? "On" : "No link yet") : "Hidden"}</StatusBadge>
          </div>
          <div className="adm-summary-rows">
            <div>
              <span>Landing page</span>
              <b style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: 220 }}>{settings.creator_refer.url || "—"}</b>
            </div>
            <div>
              <span>Heading</span>
              <b>{settings.creator_refer.title}</b>
            </div>
          </div>
          <div className="adm-summary-foot">
            <span />
            <Link href="/admin/settings/refer-earn" className="btn btn-secondary btn-sm">
              <Icon name="edit" size={13} /> Edit
            </Link>
          </div>
        </div>

        <div className="adm-summary">
          <div className="adm-summary-top">
            <span className="adm-summary-icon">
              <Icon name="list" size={16} />
            </span>
            <div className="adm-summary-title">
              <h4>Billing & invoices</h4>
              <p>Seller details and tax on invoices</p>
            </div>
          </div>
          <div className="adm-summary-rows">
            <div>
              <span>Company</span>
              <b>{settings.billing.company_name || "—"}</b>
            </div>
            <div>
              <span>Tax no.</span>
              <b>{settings.billing.tax_id || "—"}</b>
            </div>
            <div>
              <span>Tax on invoices</span>
              <b>{(() => {
                const f = resolveInvoiceFormat(settings, null);
                return f.tax_on ? `${f.tax_name} ${f.tax_pct}%` : "Not charged";
              })()}</b>
            </div>
          </div>
          <div className="adm-summary-foot">
            <Link href="/admin/invoices" className="btn btn-ghost btn-sm">
              View invoices
            </Link>
            <Link href="/admin/invoices/settings" className="btn btn-ghost btn-sm">
              Invoice Settings
            </Link>
            <Link href="/admin/settings/billing" className="btn btn-secondary btn-sm">
              <Icon name="edit" size={13} /> Edit
            </Link>
          </div>
        </div>

        <div className="adm-summary">
          <div className="adm-summary-top">
            <span className="adm-summary-icon">
              <Icon name="bell" size={16} />
            </span>
            <div className="adm-summary-title">
              <h4>Notification channels</h4>
              <p>In-app notifications are always on</p>
            </div>
          </div>
          <div className="adm-summary-rows">
            {(["email", "whatsapp", "sms", "push"] as const).map((c) => (
              <div key={c}>
                <span>{c === "push" ? "Push" : c === "sms" ? "SMS" : c === "email" ? "E-mail" : "WhatsApp"}</span>
                <b>{settings.notifications[c] ? "On" : "Off"}</b>
              </div>
            ))}
          </div>
          <div className="adm-summary-foot">
            <span className="text-xs text-muted">{channels.length} of 4 enabled</span>
            <Link href="/admin/settings/notifications" className="btn btn-secondary btn-sm">
              <Icon name="edit" size={13} /> Edit
            </Link>
          </div>
        </div>
      </div>

      <div className="adm-list-head adm-section-gap" id="integrations">
        <div>
          <h3>Integrations</h3>
          <p>API keys are server environment variables (see .env.example) — never stored in the database or shown here.</p>
        </div>
      </div>
      <div className="card mb-16">
        <ul className="adm-health-list">
          {integrations.map((i) => (
            <li key={i.key}>
              <span className="adm-health-icon">
                <Icon name={i.icon} size={13} />
              </span>
              <span className="adm-health-name">
                {i.name}
                {!i.ok && <span className="text-xs text-muted"> — {i.impact}</span>}
              </span>
              <span className={`adm-health-state ${i.ok ? "ok" : "off"}`}>{i.ok ? "Configured" : "Not configured"}</span>
            </li>
          ))}
        </ul>
      </div>

      <div className="adm-list-head adm-section-gap">
        <div>
          <h3>Related settings</h3>
          <p>Other configuration lives next to the feature it controls.</p>
        </div>
      </div>
      <div className="adm-summary-grid">
        {related.map((r) => (
          <Link href={r.href} className="adm-summary adm-summary-link" key={r.href}>
            <div className="adm-summary-top">
              <span className="adm-summary-icon">
                <Icon name={r.icon} size={16} />
              </span>
              <div className="adm-summary-title">
                <h4>{r.label}</h4>
                <p>{r.desc}</p>
              </div>
              <Icon name="chevronRight" size={14} />
            </div>
          </Link>
        ))}
      </div>
    </div>
  );
}
