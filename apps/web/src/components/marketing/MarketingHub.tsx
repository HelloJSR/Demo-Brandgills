"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { Icon } from "@/components/icons/Icon";
import { sendMarketingCampaign } from "@/lib/actions/marketing";
import type { ActivityItem, AudienceOptions, ChannelView, HubChannel } from "@/lib/marketing-data";
import { InboxPreview, PhonePreview, Sparkline, StatusPill } from "./MarketingParts";
import { MarketingWizard } from "./MarketingWizard";
import { BEST_TIME, DAYS, TEMPLATES } from "./marketing-templates";

// Brand → Marketing Automation: a hero banner, a WhatsApp and an Email
// campaign card (stats, latest campaign, quick start, actions), recent
// activity and a best-time-to-send guide.

const CHANNELS: HubChannel[] = ["wa", "email"];
const creators = (n: number) => `${n.toLocaleString("en-US")} creator${n === 1 ? "" : "s"}`;
const META: Record<HubChannel, { title: string; tag: string; icon: "chat" | "mail" }> = {
  wa: { title: "WhatsApp Campaigns", tag: "Message the creators in your network directly, with delivery and reply reports.", icon: "chat" },
  email: { title: "Email Campaigns", tag: "Newsletters and announcements to your creators, with open and click tracking.", icon: "mail" },
};

export function MarketingHub({
  brandName,
  network,
  emailConnected,
  audience,
  channels,
  activity,
  totals,
  discoveryHref,
  upgradeHref,
  whatsappHref,
  emailHref,
}: {
  brandName: string;
  network: number;
  emailConnected: boolean;
  audience: AudienceOptions;
  channels: Record<HubChannel, ChannelView>;
  activity: ActivityItem[];
  totals: { campaigns: number; reached: number };
  discoveryHref: string;
  upgradeHref: string;
  whatsappHref: string;
  emailHref: string;
}) {
  const [wizard, setWizard] = useState<{ ch: HubChannel; preset?: string; startStep?: 0 | 1 } | null>(null);
  const [tip, setTip] = useState<HubChannel>("wa");
  const [toast, setToast] = useState<{ text: string; bad?: boolean } | null>(null);
  const [sending, startSend] = useTransition();
  const flash = (text: string, bad = false) => {
    setToast({ text, bad });
    setTimeout(() => setToast(null), 4200);
  };
  const sendQueued = (id: string) =>
    startSend(async () => {
      const r = await sendMarketingCampaign(id);
      if (r.ok) flash(r.message);
      else flash(r.error, true);
    });

  const best = BEST_TIME[tip];
  const peak = Math.max(...best.days);

  return (
    <div className="mca">
      {/* Hero */}
      <section className="mca-hero">
        <span className="mca-hero-glow" aria-hidden />
        <div className="mca-hero-main">
          <span className="mca-eyebrow">
            <Icon name="marketing" size={12} /> Marketing Automation
          </span>
          <h1>Reach your creator network on WhatsApp and Email</h1>
          <p>Pick an audience from the creators you have unlocked, write a message and send it, all from one place.</p>
        </div>
        <div className="mca-hero-stats">
          <div>
            <small>Your network</small>
            <b>{network.toLocaleString("en-US")}</b>
            <span>creator{network === 1 ? "" : "s"}</span>
          </div>
          <div>
            <small>Campaigns</small>
            <b>{totals.campaigns.toLocaleString("en-US")}</b>
            <span>created</span>
          </div>
          <div>
            <small>Creators reached</small>
            <b>{totals.reached.toLocaleString("en-US")}</b>
            <span>by sent campaigns</span>
          </div>
        </div>
      </section>

      {/* Channel cards */}
      <section className="mca-cards">
        {CHANNELS.map((ch) => {
          const meta = META[ch];
          const v = channels[ch];
          const latest = v.latest;
          const sample = TEMPLATES[ch][0];
          const connected = ch === "email" && emailConnected;
          return (
            <article key={ch} className={`mca-card ch-${ch}`}>
              <span className="mca-glow" aria-hidden />
              <header className="mca-card-head">
                <span className="mca-badge">
                  <Icon name={meta.icon} size={22} />
                </span>
                <div>
                  <h2>{meta.title}</h2>
                  <p>{meta.tag}</p>
                </div>
                <span className={`mca-chip ${connected ? "is-ok" : "is-setup"}`}>
                  <i aria-hidden /> {connected ? "Connected" : ch === "wa" ? "Queue only" : "Setup needed"}
                </span>
              </header>

              <div className="mca-kpis">
                {v.kpis.map((k) => (
                  <div className="mca-kpi" key={k.label}>
                    <small>{k.label}</small>
                    <b>{k.value}</b>
                    <div className="mca-kpi-foot">
                      {k.delta ? (
                        <em className={k.up ? "up" : "down"}>
                          <Icon name={k.up ? "trendUp" : "trendDown"} size={11} /> {k.delta}
                        </em>
                      ) : (
                        <em className="muted">{k.trend.every((n) => n === 0) ? "No data yet" : ""}</em>
                      )}
                      <Sparkline values={k.trend} />
                    </div>
                  </div>
                ))}
              </div>
              <p className="mca-kpi-note">{v.kpiNote}</p>

              <div className="mca-recent">
                <div className="mca-recent-info">
                  <small>Latest campaign</small>
                  {latest ? (
                    <>
                      <div className="mca-recent-title">
                        <b>{latest.title}</b>
                        <StatusPill status={latest.status} />
                      </div>
                      <div className="mca-bar" role="progressbar" aria-valuenow={latest.status === "sent" ? 100 : 0} aria-valuemin={0} aria-valuemax={100} aria-label="Delivery progress">
                        <i style={{ width: latest.status === "sent" ? "100%" : "0%" }} />
                      </div>
                      <div className="mca-recent-meta">
                        {latest.status === "sent" ? `Sent to ${creators(latest.recipients)} · ${latest.sentLabel ?? latest.createdLabel}` : latest.status === "queued" ? `Queued for ${creators(latest.recipients)} · ${latest.createdLabel}` : `${latest.createdLabel}`}
                      </div>
                      {latest.status === "queued" && ch === "email" && emailConnected && !latest.suite && (
                        <button type="button" className="btn btn-gold btn-sm" disabled={sending} onClick={() => sendQueued(latest.id)}>
                          <Icon name="send" size={13} /> {sending ? "Sending…" : "Send now"}
                        </button>
                      )}
                    </>
                  ) : (
                    <>
                      <div className="mca-recent-title">
                        <b>No campaigns yet</b>
                      </div>
                      <div className="mca-bar" aria-hidden>
                        <i style={{ width: "0%" }} />
                      </div>
                      <div className="mca-recent-meta">{network ? "Your first campaign shows up here." : "Unlock creators first, then send your first campaign."}</div>
                      {ch === "email" ? (
                        <Link href={`${emailHref}/campaigns/new`} className="btn btn-gold btn-sm">
                          <Icon name="plus" size={13} /> Create your first campaign
                        </Link>
                      ) : network ? (
                        <button type="button" className="btn btn-gold btn-sm" onClick={() => setWizard({ ch })}>
                          <Icon name="plus" size={13} /> Create your first campaign
                        </button>
                      ) : (
                        <Link href={discoveryHref} className="btn btn-secondary btn-sm">
                          <Icon name="users" size={13} /> Open Creator Discovery
                        </Link>
                      )}
                    </>
                  )}
                </div>
                <div className="mca-recent-prev">
                  {latest ? (
                    ch === "wa" ? (
                      <PhonePreview text={latest.body} brandName={brandName} />
                    ) : (
                      <InboxPreview subject={latest.subject ?? latest.title} preview={latest.body.split("\n").filter(Boolean).slice(0, 2).join(" ")} brandName={brandName} time={latest.createdLabel} />
                    )
                  ) : (
                    <>
                      {ch === "wa" ? <PhonePreview text={sample.body} brandName={brandName} /> : <InboxPreview subject={sample.subject ?? sample.name} preview={sample.body.split("\n").filter(Boolean)[0] ?? ""} brandName={brandName} />}
                      <p className="mca-sample">Sample preview</p>
                    </>
                  )}
                </div>
              </div>

              <div className="mca-usage">
                <div>
                  <span>{ch === "wa" ? "Messages this period" : "Emails this period"}</span>
                  <b>
                    {v.usage.used.toLocaleString("en-US")}
                    {v.usage.limit ? <em> / {v.usage.limit.toLocaleString("en-US")}</em> : null}
                  </b>
                </div>
                {v.usage.limit ? (
                  <>
                    <div className={`mca-bar${v.usage.used / v.usage.limit >= 0.8 ? " warn" : ""}`} role="progressbar" aria-valuenow={Math.min(100, Math.round((v.usage.used / v.usage.limit) * 100))} aria-valuemin={0} aria-valuemax={100} aria-label="Plan usage">
                      <i style={{ width: `${Math.min(100, (v.usage.used / v.usage.limit) * 100)}%` }} />
                    </div>
                    <Link href={upgradeHref} className="mca-link">
                      Upgrade <Icon name="arrowRight" size={11} />
                    </Link>
                  </>
                ) : (
                  <>
                    <div className="mca-bar free" aria-hidden>
                      <i style={{ width: "0%" }} />
                    </div>
                    <span className="mca-usage-free">Unlimited</span>
                  </>
                )}
              </div>

              <div className="mca-qs">
                <small>Quick start</small>
                <div className="mca-qs-row">
                  {TEMPLATES[ch].map((t) => (
                    <button type="button" key={t.id} onClick={() => setWizard({ ch, preset: t.id })}>
                      <span>
                        <Icon name={t.icon} size={14} />
                      </span>
                      <b>{t.name}</b>
                      <small>{t.hint}</small>
                    </button>
                  ))}
                </div>
              </div>

              <footer className="mca-actions">
                <span className="mca-actions-note">
                  <Icon name="users" size={13} /> {network ? `${creators(network)} ready to message` : "Unlock creators to get started"}
                </span>
                {ch === "wa" ? (
                  <Link href={whatsappHref} className="mca-open" aria-label="Open WhatsApp campaigns">
                    Open
                    <span aria-hidden>
                      <Icon name="arrowRight" size={13} />
                    </span>
                  </Link>
                ) : (
                  <Link href={emailHref} className="mca-open" aria-label="Open email marketing">
                    Open
                    <span aria-hidden>
                      <Icon name="arrowRight" size={13} />
                    </span>
                  </Link>
                )}
              </footer>
            </article>
          );
        })}
      </section>

      {/* Activity + best time */}
      <section className="mca-lower">
        <div className="mca-panel">
          <h3>
            <Icon name="bell" size={14} /> Recent activity
          </h3>
          {activity.length ? (
            <ul className="mca-feed">
              {activity.map((a) => (
                <li key={a.key}>
                  <span className={`mca-feed-ic ch-${a.channel}`}>
                    <Icon name={a.channel === "wa" ? "chat" : "mail"} size={13} />
                  </span>
                  <span>{a.text}</span>
                  <time>{a.time}</time>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mca-empty">Activity from your campaigns shows up here once you create your first one.</p>
          )}
        </div>

        <div className="mca-panel mca-tip">
          <div className="mca-tip-head">
            <h3>
              <Icon name="clock" size={14} /> Best time to send
            </h3>
            <div className="mca-seg2 sm" role="tablist" aria-label="Channel">
              {CHANNELS.map((c) => (
                <button type="button" role="tab" aria-selected={tip === c} key={c} className={tip === c ? "on" : ""} onClick={() => setTip(c)}>
                  {c === "wa" ? "WhatsApp" : "Email"}
                </button>
              ))}
            </div>
          </div>
          <div className="mca-tip-best">
            <b>{best.best}</b>
            <span>{best.note}</span>
          </div>
          <div className="mca-days" aria-label="Typical engagement by day of week">
            {DAYS.map((d, i) => (
              <div key={d} className={best.days[i] === peak ? "is-best" : ""}>
                <span style={{ height: `${(best.days[i] / peak) * 100}%` }} title={d} />
                <small>{d}</small>
              </div>
            ))}
          </div>
          <p className="mca-tip-note">General guidance for creator outreach. It isn&apos;t based on your own campaigns.</p>
        </div>
      </section>

      {wizard && <MarketingWizard key={`${wizard.ch}-${wizard.preset ?? "new"}-${wizard.startStep ?? 0}`} ch={wizard.ch} preset={wizard.preset} startStep={wizard.startStep} audience={audience} brandName={brandName} emailConnected={emailConnected} onClose={() => setWizard(null)} />}

      {toast && (
        <div className={`mca-toast${toast.bad ? " bad" : ""}`} role="status">
          <Icon name={toast.bad ? "warning" : "check"} size={14} /> {toast.text}
        </div>
      )}
    </div>
  );
}
