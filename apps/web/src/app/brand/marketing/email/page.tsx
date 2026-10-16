import Link from "next/link";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { getEmailCampaigns, getEmailOverview } from "@/lib/email-suite/data";
import { CAMPAIGN_STATUS } from "@/lib/email-suite/types";
import { Icon } from "@/components/icons/Icon";
import { fmtNumber } from "@/lib/format";
import { fmtWhen } from "@/components/whatsapp/status";
import { isAgencyPortal } from "@/lib/portal";
import { toAgencyPath } from "@/lib/portal-path";

// Email Marketing → Dashboard: six numbers, the latest campaigns and the three
// things people do most.
export default async function EmailDashboardPage() {
  const profile = await getCurrentProfile();
  const [o, campaigns, agency] = await Promise.all([getEmailOverview(profile.id), getEmailCampaigns(profile.id), isAgencyPortal()]);
  // Agencies see /agency/… addresses; building them here keeps server and browser HTML identical.
  const BASE = agency ? toAgencyPath("/brand/marketing/email") : "/brand/marketing/email";

  const stats = [
    { label: "Campaigns", value: fmtNumber(o.campaigns) },
    { label: "Emails Sent", value: fmtNumber(o.sent) },
    { label: "Subscribers", value: fmtNumber(o.subscribed) },
    { label: "Unsubscribed", value: fmtNumber(o.unsubscribed) },
    { label: "Templates", value: fmtNumber(o.templates) },
    { label: "Automations On", value: `${o.automationsActive}/${o.automations}` },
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

      {o.queued > 0 && (
        <p className="wa-muted wa-small em-queued-note">
          <Icon name="clock" size={13} /> {fmtNumber(o.queued)} email{o.queued === 1 ? " is" : "s are"} queued and will go out once BrandGills&apos; email provider is connected.
        </p>
      )}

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
                          {c.total ? `${fmtNumber(c.total)} recipients` : "Not sent yet"} · {fmtWhen(c.created_at)}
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
          <Link href={`${BASE}/audience`} className="btn btn-secondary">
            <Icon name="upload" size={14} /> Manage Audience
          </Link>
          <Link href={`${BASE}/templates`} className="btn btn-secondary">
            <Icon name="agreement" size={14} /> Manage Templates
          </Link>
        </div>
      </div>
    </div>
  );
}
