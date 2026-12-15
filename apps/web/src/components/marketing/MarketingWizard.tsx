"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { Icon } from "@/components/icons/Icon";
import { createMarketingCampaign, previewAudience, type CampaignResult } from "@/lib/actions/marketing";
import type { AudienceOptions } from "@/lib/marketing-data";
import { InboxPreview, PhonePreview, Warn } from "./MarketingParts";
import { TEMPLATES, type Channel } from "./marketing-templates";
import { FieldSuggest } from "@/components/ui/FieldSuggest";

// Create campaign: audience, message, review & send. The audience is the
// creators in the brand's network; the live count comes from the server.

const STEPS = ["Audience", "Message", "Review & send"];
const TITLE: Record<Channel, string> = { wa: "WhatsApp Campaigns", email: "Email Campaigns" };

export function MarketingWizard({
  ch,
  preset,
  startStep = 0,
  audience,
  brandName,
  emailConnected,
  onClose,
}: {
  ch: Channel;
  preset?: string;
  startStep?: 0 | 1;
  audience: AudienceOptions;
  brandName: string;
  emailConnected: boolean;
  onClose: () => void;
}) {
  const tpl = TEMPLATES[ch].find((t) => t.id === preset);
  const [step, setStep] = useState<number>(tpl ? 1 : startStep);
  const [cats, setCats] = useState<string[]>([]);
  const [tiers, setTiers] = useState<string[]>([]);
  const [count, setCount] = useState<number | null>(audience.network);
  const [tplId, setTplId] = useState(tpl?.id ?? "");
  const [subject, setSubject] = useState(tpl?.subject ?? "");
  const [body, setBody] = useState(tpl?.body ?? "");
  const [sendNow, setSendNow] = useState(true);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [result, setResult] = useState<Extract<CampaignResult, { ok: true }> | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !pending && onClose();
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      if (timer.current) clearTimeout(timer.current);
    };
  }, [onClose, pending]);

  // The count updates a moment after the last click, from the server.
  const refreshCount = (c: string[], t: string[]) => {
    if (timer.current) clearTimeout(timer.current);
    if (!c.length && !t.length) return setCount(audience.network);
    setCount(null);
    timer.current = setTimeout(async () => setCount(await previewAudience(c, t).catch(() => 0)), 350);
  };
  const toggle = (kind: "cat" | "tier", v: string) => {
    const list = kind === "cat" ? cats : tiers;
    const next = list.includes(v) ? list.filter((x) => x !== v) : [...list, v];
    if (kind === "cat") {
      setCats(next);
      refreshCount(next, tiers);
    } else {
      setTiers(next);
      refreshCount(cats, next);
    }
    setErrors((e) => ({ ...e, audience: "" }));
  };
  const clearFilters = () => {
    setCats([]);
    setTiers([]);
    setCount(audience.network);
    setErrors((e) => ({ ...e, audience: "" }));
    if (timer.current) clearTimeout(timer.current);
  };
  const pickTemplate = (id: string) => {
    const t = TEMPLATES[ch].find((x) => x.id === id);
    if (!t) return;
    setTplId(id);
    setBody(t.body);
    setSubject(t.subject ?? "");
    setErrors((e) => ({ ...e, body: "", subject: "" }));
  };

  const email = ch === "email";
  const delivers = email && emailConnected;
  const audienceText = [tiers.length ? `${tiers.length} follower tier${tiers.length === 1 ? "" : "s"}` : "", cats.length ? `${cats.length} categor${cats.length === 1 ? "y" : "ies"}` : ""].filter(Boolean).join(" · ") || "Everyone in your network";

  const next = () => {
    const err: Record<string, string> = {};
    if (step === 0 && count === 0) err.audience = "No creators match these filters. Widen the audience.";
    if (step === 0 && audience.network === 0) err.audience = "Your network is empty. Unlock creators in Find Creators first.";
    if (step === 1) {
      if (email && !subject.trim()) err.subject = "Add a subject line.";
      if (!body.trim()) err.body = "Write the message.";
    }
    setErrors(err);
    if (Object.keys(err).length) return;
    if (step < 2) return setStep(step + 1);
    setFormError(null);
    start(async () => {
      const r = await createMarketingCampaign({ channel: email ? "email" : "whatsapp", templateId: tplId || null, subject, body, categories: cats, tiers, sendNow: sendNow && delivers });
      if (r.ok) setResult(r);
      else setFormError(r.error);
    });
  };

  return (
    <div className="mca-wrap" role="dialog" aria-modal="true" aria-label={`Create ${TITLE[ch]} campaign`}>
      <div className={`mca-wiz ch-${ch}`}>
        <header className="mca-wiz-head">
          <span className="mca-badge sm">
            <Icon name={email ? "mail" : "chat"} size={16} />
          </span>
          <div>
            <small>{TITLE[ch]}</small>
            <h3>{result ? (result.status === "sent" ? "Campaign sent" : result.status === "failed" ? "Sending failed" : "Campaign queued") : "Create campaign"}</h3>
          </div>
          <button type="button" className="icon-btn" aria-label="Close" onClick={onClose} disabled={pending}>
            <Icon name="close" size={16} />
          </button>
        </header>

        {result ? (
          <div className="mca-done">
            <span className={`mca-done-ok${result.status === "failed" ? " bad" : ""}`}>
              <Icon name={result.status === "failed" ? "warning" : "check"} size={26} />
            </span>
            <h4>{email ? subject : "Your message"}</h4>
            <p>{result.message}</p>
            <div className="mca-done-actions">
              <button type="button" className="btn btn-gold" onClick={onClose}>
                Done
              </button>
            </div>
          </div>
        ) : (
          <>
            <ol className="mca-steps">
              {STEPS.map((s, i) => (
                <li key={s} className={i === step ? "is-now" : i < step ? "is-done" : ""}>
                  <span>{i < step ? <Icon name="check" size={11} /> : i + 1}</span> {s}
                </li>
              ))}
            </ol>

            <div className="mca-wiz-body">
              {step === 0 && (
                <>
                  <div className="mca-reach">
                    <span className="mca-reach-ic">
                      <Icon name="users" size={18} />
                    </span>
                    <div>
                      <b>{count === null ? "Counting…" : `${count.toLocaleString("en-US")} creator${count === 1 ? "" : "s"}`}</b>
                      <small>{cats.length || tiers.length ? "match your filters" : "in your network. Pick filters to narrow it down."}</small>
                    </div>
                  </div>
                  <div className="field">
                    <label>Who should get it?</label>
                    <div className="mca-segs">
                      <button type="button" className={!tiers.length && !cats.length ? "on" : ""} aria-pressed={!tiers.length && !cats.length} onClick={clearFilters}>
                        <span className="mca-check">{!tiers.length && !cats.length && <Icon name="check" size={11} />}</span>
                        <span>
                          <b>Everyone in your network</b>
                          <small>All the creators you have unlocked</small>
                        </span>
                        <em>{audience.network.toLocaleString("en-US")}</em>
                      </button>
                    </div>
                  </div>
                  {audience.tiers.length > 0 && (
                    <div className="field">
                      <label>By follower tier</label>
                      <div className="mca-segs two">
                        {audience.tiers.map((t) => {
                          const m = t.label.match(/^(.*?) \((.*)\)$/);
                          const on = tiers.includes(t.value);
                          return (
                            <button type="button" key={t.value} className={on ? "on" : ""} aria-pressed={on} onClick={() => toggle("tier", t.value)}>
                              <span className="mca-check">{on && <Icon name="check" size={11} />}</span>
                              <span>
                                <b>{m ? m[1] : t.label}</b>
                                <small>{m ? `${m[2]} followers` : "Followers"}</small>
                              </span>
                              <em>{t.count}</em>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                  {audience.categories.length > 0 && (
                    <div className="field">
                      <label>By category</label>
                      <div className="mca-segs two">
                        {audience.categories.map((c) => {
                          const on = cats.includes(c.value);
                          return (
                            <button type="button" key={c.value} className={on ? "on" : ""} aria-pressed={on} onClick={() => toggle("cat", c.value)}>
                              <span className="mca-check">{on && <Icon name="check" size={11} />}</span>
                              <span>
                                <b>{c.value}</b>
                                <small>Creators in this category</small>
                              </span>
                              <em>{c.count}</em>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                  {audience.network === 0 && <Warn>Your network is empty. Unlock creators in Find Creators, then come back to message them.</Warn>}
                  {errors.audience && <div className="mca-err">{errors.audience}</div>}
                </>
              )}

              {step === 1 && (
                <div className="mca-msg">
                  <div className="mca-msg-form">
                    <div className="field">
                      <label>Start from a template</label>
                      <div className="mca-tpl-row">
                        {TEMPLATES[ch].map((t) => (
                          <button type="button" key={t.id} className={tplId === t.id ? "on" : ""} onClick={() => pickTemplate(t.id)}>
                            <Icon name={t.icon} size={13} /> {t.name}
                          </button>
                        ))}
                      </div>
                    </div>
                    {email && (
                      <div className="field">
                        <label htmlFor="mca_subject">Subject line</label>
                        <input id="mca_subject" value={subject} maxLength={200} onChange={(e) => (setSubject(e.target.value), setErrors((x) => ({ ...x, subject: "" })))} placeholder="A new campaign that is a great fit for you" aria-invalid={errors.subject ? true : undefined} />
                        {errors.subject && <div className="mca-err">{errors.subject}</div>}
                      </div>
                    )}
                    <div className="field">
                      <label htmlFor="mca_body">Message</label>
                      <textarea id="mca_body" rows={6} value={body} maxLength={email ? 5000 : 1024} onChange={(e) => (setBody(e.target.value), setErrors((x) => ({ ...x, body: "" })))} placeholder="Hi {{creator_name}}, …" aria-invalid={errors.body ? true : undefined} />
                      <FieldSuggest kind="creator_outreach" />
                      <div className="mca-hint">
                        <span>
                          Use <code>{"{{creator_name}}"}</code> and <code>{"{{brand_name}}"}</code> to personalise.
                        </span>
                        <span>
                          {body.length}/{email ? 5000 : 1024}
                        </span>
                      </div>
                      {errors.body && <div className="mca-err">{errors.body}</div>}
                    </div>
                  </div>
                  <div className="mca-msg-preview">
                    <small>Live preview</small>
                    {email ? <InboxPreview subject={subject || "Your subject line"} preview={body.split("\n").filter(Boolean)[0] || "Your message appears here."} brandName={brandName} /> : <PhonePreview text={body || "Your message appears here."} brandName={brandName} />}
                  </div>
                </div>
              )}

              {step === 2 && (
                <div className="mca-review">
                  <dl>
                    <dt>Channel</dt>
                    <dd>{TITLE[ch]}</dd>
                    {email && (
                      <>
                        <dt>Subject</dt>
                        <dd>{subject}</dd>
                      </>
                    )}
                    <dt>Audience</dt>
                    <dd>{audienceText}</dd>
                    <dt>Reach</dt>
                    <dd>{count === null ? "…" : `${count.toLocaleString("en-US")} creator${count === 1 ? "" : "s"}`}</dd>
                  </dl>
                  {email ? (
                    delivers ? (
                      <div className="field">
                        <label>When to send</label>
                        <div className="mca-seg2" role="radiogroup" aria-label="When to send">
                          <button type="button" role="radio" aria-checked={sendNow} className={sendNow ? "on" : ""} onClick={() => setSendNow(true)}>
                            <Icon name="send" size={13} /> Send now
                          </button>
                          <button type="button" role="radio" aria-checked={!sendNow} className={!sendNow ? "on" : ""} onClick={() => setSendNow(false)}>
                            <Icon name="clock" size={13} /> Save as queued
                          </button>
                        </div>
                        {!sendNow && <div className="mca-hint">You can send it from the card whenever you are ready.</div>}
                      </div>
                    ) : (
                      <Warn>No e-mail provider is connected yet, so this campaign will be queued and sent once one is.</Warn>
                    )
                  ) : (
                    <Warn>WhatsApp Business isn&apos;t connected yet, so this campaign will be queued and go out once it is.</Warn>
                  )}
                  {formError && (
                    <div className="auth-error" role="alert">
                      {formError}
                    </div>
                  )}
                </div>
              )}
            </div>

            <footer className="mca-wiz-foot">
              <span>{step === 0 && count !== null && count > 0 ? `${count.toLocaleString("en-US")} creators selected` : ""}</span>
              <div>
                {step > 0 ? (
                  <button type="button" className="btn btn-secondary" onClick={() => setStep(step - 1)} disabled={pending}>
                    Back
                  </button>
                ) : (
                  <button type="button" className="btn btn-secondary" onClick={onClose}>
                    Cancel
                  </button>
                )}
                <button type="button" className="btn btn-gold" onClick={next} disabled={pending || (step === 0 && count === null)}>
                  {step < 2 ? (
                    <>
                      Continue <Icon name="arrowRight" size={14} />
                    </>
                  ) : pending ? (
                    "Working…"
                  ) : delivers && sendNow ? (
                    <>
                      <Icon name="send" size={14} /> Send campaign
                    </>
                  ) : (
                    <>
                      <Icon name="clock" size={14} /> Queue campaign
                    </>
                  )}
                </button>
              </div>
            </footer>
          </>
        )}
      </div>
    </div>
  );
}
