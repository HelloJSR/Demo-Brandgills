import Link from "next/link";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { getWaCampaigns, getWaOverview } from "@/lib/whatsapp/data";
import { Icon } from "@/components/icons/Icon";
import { fmtNumber } from "@/lib/format";
import { CAMPAIGN_STATUS, fmtWhen, rate } from "@/components/whatsapp/status";

const BASE = "/brand/marketing/whatsapp";

// WhatsApp Campaign → Dashboard: six numbers, the latest campaigns and the
// three things people do most.
export default async function WhatsAppDashboardPage() {
  const profile = await getCurrentProfile();
  const [o, campaigns] = await Promise.all([getWaOverview(profile.id), getWaCampaigns(profile.id)]);

  // Campaign totals come from the recipient lists; replies cover the whole inbox.
  const sent = campaigns.reduce((n, c) => n + c.stats.sent, 0);
  const delivered = campaigns.reduce((n, c) => n + c.stats.delivered, 0);
  const replied = campaigns.reduce((n, c) => n + c.stats.replied, 0);

  const stats = [
    { label: "Campaigns", value: fmtNumber(campaigns.length) },
    { label: "Templates Approved", value: `${o.templatesApproved}/${o.templates}` },
    { label: "CRM Contacts", value: fmtNumber(o.contacts) },
    { label: "Messages Sent", value: fmtNumber(sent) },
    { label: "Delivery Rate", value: rate(delivered, sent) },
    { label: "Replies", value: fmtNumber(replied) },
  ];

  return (
    <div className="wa-page">
      <div className="wa-stats">
        {stats.map((s) => (
          <div className="wa-stat" key={s.label}>
            <small>{s.label}</small>
            <b>{s.value}</b>
          </div>
        ))}
      </div>

      <div className="wa-grid-side">
        <section className="wa-card">
          <div className="wa-card-head">
            <h3>Recent Campaigns</h3>
            <Link href={`${BASE}/campaigns`} className="wa-viewall">
              View All
            </Link>
          </div>
          {campaigns.length === 0 ? (
            <p className="wa-empty-line">No campaigns yet. Create your first one.</p>
          ) : (
            <ul className="wa-recent">
              {campaigns.slice(0, 6).map((c) => {
                const st = CAMPAIGN_STATUS[c.status];
                return (
                  <li key={c.id}>
                    <Link href={`${BASE}/campaigns/${c.id}`}>
                      <span>
                        <b>{c.name}</b>
                        <small>
                          {c.stats.total || c.total} recipients · {fmtWhen(c.created_at)}
                        </small>
                      </span>
                      <span className={`badge badge-${st.tone}`}>{st.label}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <div className="wa-quick-actions">
          <Link href={`${BASE}/campaigns/new`} className="btn btn-gold">
            <Icon name="plus" size={14} /> New Campaign
          </Link>
          <Link href={`${BASE}/contacts`} className="btn btn-secondary">
            <Icon name="upload" size={14} /> Manage Contacts
          </Link>
          <Link href={`${BASE}/templates`} className="btn btn-secondary">
            <Icon name="agreement" size={14} /> Manage Templates
          </Link>
        </div>
      </div>
    </div>
  );
}
