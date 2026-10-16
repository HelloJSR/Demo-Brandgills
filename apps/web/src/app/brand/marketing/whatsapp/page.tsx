import Link from "next/link";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { getWaCampaigns, getWaOverview } from "@/lib/whatsapp/data";
import { Icon, type IconName } from "@/components/icons/Icon";
import { fmtNumber } from "@/lib/format";
import { CAMPAIGN_STATUS, fmtWhen, rate } from "@/components/whatsapp/status";

const BASE = "/brand/marketing/whatsapp";

export default async function WhatsAppDashboardPage() {
  const profile = await getCurrentProfile();
  const [o, campaigns] = await Promise.all([getWaOverview(profile.id), getWaCampaigns(profile.id)]);

  // Campaign totals come from the recipient lists; replies and the daily chart cover the whole inbox.
  const sent = campaigns.reduce((n, c) => n + c.stats.sent, 0);
  const delivered = campaigns.reduce((n, c) => n + c.stats.delivered, 0);
  const read = campaigns.reduce((n, c) => n + c.stats.read, 0);
  const replied = campaigns.reduce((n, c) => n + c.stats.replied, 0);
  const clicked = campaigns.reduce((n, c) => n + c.stats.clickers, 0);

  const kpis: { label: string; value: string; note: string; icon: IconName }[] = [
    { label: "Campaigns", value: fmtNumber(campaigns.length), note: `${campaigns.filter((c) => c.status === "sending" || c.status === "scheduled").length} running or scheduled`, icon: "send" },
    { label: "Templates Approved", value: `${o.templatesApproved}/${o.templates}`, note: o.templatesPending ? `${o.templatesPending} in review` : "ready to use", icon: "agreement" },
    { label: "Contacts", value: fmtNumber(o.contacts), note: `${fmtNumber(o.optedIn)} can be messaged`, icon: "users" },
    { label: "Messages Sent", value: fmtNumber(sent), note: `${fmtNumber(delivered)} delivered`, icon: "checkCircle" },
    { label: "Delivery Rate", value: rate(delivered, sent), note: `${rate(read, delivered)} read`, icon: "eye" },
    { label: "Replies", value: fmtNumber(replied), note: `${fmtNumber(clicked)} clicked a button`, icon: "reply" },
    { label: "Open Chats", value: fmtNumber(o.openChats), note: o.unread ? `${o.unread} unread` : "all caught up", icon: "chat" },
  ];

  const funnel = [
    { label: "Sent", value: sent, of: campaigns.reduce((n, c) => n + c.stats.total, 0) },
    { label: "Delivered", value: delivered, of: sent },
    { label: "Read", value: read, of: delivered },
    { label: "Replied", value: replied, of: delivered },
  ];
  const peak = Math.max(1, ...o.daily.map((d) => d.sent + d.received));

  const steps = [
    { done: o.contacts > 0, label: "Add your contacts", sub: "Add people one by one, or paste / upload a whole list.", href: `${BASE}/contacts`, cta: "Add contacts" },
    { done: o.templates > 0, label: "Create a message template", sub: "WhatsApp reviews it once; reuse it for every campaign.", href: `${BASE}/templates`, cta: "Create template" },
    { done: campaigns.length > 0, label: "Send your first campaign", sub: "Pick an audience and a template, then send or schedule.", href: `${BASE}/campaigns/new`, cta: "New campaign" },
  ];
  const setupLeft = steps.filter((s) => !s.done).length;

  return (
    <div className="wa-page">
      {setupLeft > 0 && (
        <section className="wa-card wa-setup">
          <div className="wa-card-head">
            <h3>Get started</h3>
            <span className="wa-muted">
              {steps.length - setupLeft} of {steps.length} done
            </span>
          </div>
          <ol>
            {steps.map((s) => (
              <li key={s.label} className={s.done ? "done" : ""}>
                <span className="wa-setup-dot">{s.done ? <Icon name="check" size={12} /> : null}</span>
                <div>
                  <b>{s.label}</b>
                  <small>{s.sub}</small>
                </div>
                {!s.done && (
                  <Link href={s.href} className="btn btn-secondary btn-sm">
                    {s.cta} <Icon name="arrowRight" size={12} />
                  </Link>
                )}
              </li>
            ))}
          </ol>
        </section>
      )}

      <div className="wa-kpis">
        {kpis.map((k) => (
          <div className="wa-kpi" key={k.label}>
            <span className="wa-kpi-ic">
              <Icon name={k.icon} size={15} />
            </span>
            <small>{k.label}</small>
            <b>{k.value}</b>
            <em>{k.note}</em>
          </div>
        ))}
      </div>

      <div className="wa-grid-side">
        <section className="wa-card">
          <div className="wa-card-head">
            <h3>Recent Campaigns</h3>
            <Link href={`${BASE}/campaigns`} className="btn btn-secondary btn-sm">
              View All <Icon name="arrowRight" size={12} />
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

        <section className="wa-card wa-quick-actions">
          <h3>Quick actions</h3>
          <Link href={`${BASE}/campaigns/new`} className="btn btn-gold">
            <Icon name="plus" size={13} /> New Campaign
          </Link>
          <Link href={`${BASE}/contacts`} className="btn btn-secondary">
            <Icon name="upload" size={13} /> Manage Contacts
          </Link>
          <Link href={`${BASE}/templates`} className="btn btn-secondary">
            <Icon name="agreement" size={13} /> Manage Templates
          </Link>
          <Link href={`${BASE}/inbox`} className="btn btn-secondary">
            <Icon name="chat" size={13} /> Open Chat Inbox
          </Link>
        </section>
      </div>

      <div className="wa-grid-2">
        <section className="wa-card">
          <div className="wa-card-head">
            <h3>Delivery funnel</h3>
            <span className="wa-muted">All campaigns</span>
          </div>
          {sent === 0 ? (
            <p className="wa-empty-line">Send a campaign to see how many messages are delivered, read and replied to.</p>
          ) : (
            <ul className="wa-funnel">
              {funnel.map((f) => (
                <li key={f.label}>
                  <span>{f.label}</span>
                  <div className="wa-bar">
                    <i style={{ width: `${f.of ? Math.max(2, (f.value / f.of) * 100) : 0}%` }} />
                  </div>
                  <b>{fmtNumber(f.value)}</b>
                  <em>{rate(f.value, f.of)}</em>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="wa-card">
          <div className="wa-card-head">
            <h3>Last 14 days</h3>
            <span className="wa-legend">
              <span>
                <i className="sent" /> Sent
              </span>
              <span>
                <i className="recv" /> Received
              </span>
            </span>
          </div>
          <div className="wa-days" role="img" aria-label="Messages sent and received per day for the last 14 days">
            {o.daily.map((d) => (
              <div key={d.day} title={`${d.label}: ${d.sent} sent, ${d.received} received`}>
                <span className="wa-days-bars">
                  <i className="sent" style={{ height: `${(d.sent / peak) * 100}%` }} />
                  <i className="recv" style={{ height: `${(d.received / peak) * 100}%` }} />
                </span>
                <small>{d.label.split(" ")[0]}</small>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
