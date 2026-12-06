"use client";

import { useActionState, useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { Icon, type IconName } from "@/components/icons/Icon";
import type { AdminActionState } from "@/components/admin/ActionForm";
import { MAX_OVERRIDE_LEVELS } from "@brandgills/shared";

// Admin → Sales Team → Commission rules: direct %, team levels, client
// discount, renewals, the stay-active rule and the referral cookie, with a
// summary on top and a live "who gets what" panel that follows every change.

const NAMES = ["D", "C", "B", "A", "Z", "Y", "X"];
const SHADES = ["var(--crx-s1)", "var(--crx-s2)", "var(--crx-s3)", "var(--crx-s4)", "var(--crx-s5)", "var(--crx-s6)", "var(--crx-s6)"];
const ACTIVE_DAYS = [0, 30, 60, 90];
const SECTIONS = [
  { id: "crx-direct", label: "Direct" },
  { id: "crx-team", label: "Team" },
  { id: "crx-discount", label: "Discount" },
  { id: "crx-recurring", label: "Renewals" },
  { id: "crx-active", label: "Staying active" },
  { id: "crx-link", label: "Referral link" },
] as const;

interface Values {
  direct: string;
  levels: string[];
  discType: "percent" | "fixed";
  discPct: string;
  discFixed: string;
  recurring: string;
  inactive: number;
  minSale: string;
  cookie: string;
}

const n = (v: string) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const round1 = (v: number) => Math.round(v * 10) / 10;
const pct = (v: number) => `${round1(v)}%`;
const day = (d: Date) => d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

export function SalesCommissionForm({
  action,
  directPct,
  overridePcts,
  referralDiscountPct,
  more,
  currency,
  ownRateCount = 0,
  ownDiscountCount = 0,
  membersHref,
  cancelHref,
}: {
  action: (prev: AdminActionState, formData: FormData) => Promise<AdminActionState>;
  directPct: number;
  overridePcts: number[];
  referralDiscountPct: number;
  /** Discount type and fixed amount, referral cookie, recurring commission and the stay-active rule (amounts in the admin currency). */
  more: { discountType: "percent" | "fixed"; discountFixed: number; cookieDays: number; recurringPct: number; inactiveDays: number; inactiveMinSale: number };
  currency: string;
  /** Members whose own commission rate replaces the default. */
  ownRateCount?: number;
  /** Members whose clients get their own discount. */
  ownDiscountCount?: number;
  membersHref?: string;
  cancelHref?: string;
}) {
  const initial: Values = {
    direct: String(directPct),
    levels: overridePcts.map(String),
    discType: more.discountType,
    discPct: String(referralDiscountPct),
    discFixed: String(more.discountFixed),
    recurring: String(more.recurringPct),
    inactive: ACTIVE_DAYS.includes(Number(more.inactiveDays)) ? Number(more.inactiveDays) : 0,
    minSale: String(more.inactiveMinSale),
    cookie: String(more.cookieDays),
  };
  const [state, formAction, pending] = useActionState<AdminActionState, FormData>(action, undefined);
  const [v, setV] = useState<Values>(initial);
  const [saved, setSaved] = useState<Values>(initial);
  const [price, setPrice] = useState("1000");
  const [useCode, setUseCode] = useState(true);
  const [tab, setTab] = useState<string>(SECTIONS[0].id);
  const submitted = useRef<Values>(initial);

  const set = <K extends keyof Values>(k: K, val: Values[K]) => setV((p) => ({ ...p, [k]: val }));

  // After a successful save, what was sent becomes the saved state.
  useEffect(() => {
    if (state?.success) setSaved(submitted.current);
  }, [state]);

  // Highlight the tab of the section on screen.
  useEffect(() => {
    const io = new IntersectionObserver(
      (entries) => entries.forEach((e) => e.isIntersecting && setTab(e.target.id)),
      { rootMargin: "-25% 0px -65% 0px" },
    );
    SECTIONS.forEach((s) => {
      const el = document.getElementById(s.id);
      if (el) io.observe(el);
    });
    return () => io.disconnect();
  }, []);

  const direct = n(v.direct);
  const levels = v.levels.map(n);
  const team = levels.reduce((a, b) => a + b, 0);
  const total = direct + team;
  const keep = Math.max(0, 100 - total);
  const recurring = n(v.recurring);
  const isPct = v.discType === "percent";
  const discValue = isPct ? n(v.discPct) : n(v.discFixed);
  const discLabel = isPct ? pct(discValue) : `${currency} ${fmt(discValue)}`;
  const plan = Math.max(0, n(price));
  const discountOn = (p: number) => (isPct ? (p * clamp(discValue, 0, 90)) / 100 : Math.min(p, Math.max(0, discValue)));
  const paidWithCode = plan - discountOn(plan);
  const paid = useCode ? paidWithCode : plan;
  const money = (x: number) => `${currency} ${fmt(x)}`;
  const tone = total > 100 ? "bad" : total > 40 ? "warn" : "ok";
  const changed = (Object.keys(initial) as (keyof Values)[]).filter((k) => JSON.stringify(v[k]) !== JSON.stringify(saved[k])).length;
  const parts = [{ name: "Seller", value: direct, color: SHADES[0] }, ...levels.map((x, i) => ({ name: `Level ${i + 1}`, value: x, color: SHADES[i + 1] }))];
  const today = new Date();
  const lastSale = today;
  const activeUntil = new Date(today.getTime() + v.inactive * 86_400_000);
  const cookieUntil = new Date(today.getTime() + clamp(n(v.cookie), 1, 365) * 86_400_000);

  const goTo = (id: string) => {
    setTab(id);
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  const tabValue: Record<string, string> = {
    "crx-direct": pct(direct),
    "crx-team": pct(team),
    "crx-discount": discValue ? discLabel : "Off",
    "crx-recurring": recurring ? pct(recurring) : "Off",
    "crx-active": v.inactive ? `${v.inactive}d` : "Off",
    "crx-link": `${n(v.cookie)}d`,
  };

  const firstMonth = (paidWithCode * direct) / 100;
  const renewal = (plan * recurring) / 100;
  const months = Array.from({ length: 12 }, (_, i) => (i === 0 ? firstMonth : renewal));
  const monthMax = Math.max(...months, 1);

  return (
    <form
      action={(fd) => {
        submitted.current = v;
        formAction(fd);
      }}
      className="crx-form"
    >
      {/* Summary */}
      <div className="crx-summary">
        <Kpi icon="target" label="Direct" value={pct(direct)} sub="of each first payment" />
        <Kpi icon="users" label="Team" value={pct(team)} sub={`${levels.length} level${levels.length === 1 ? "" : "s"} above the seller`} />
        <Kpi icon="coin" label="Client discount" value={discValue ? discLabel : "Off"} sub="on the first paid membership" />
        <Kpi icon="refresh" label="Renewals" value={recurring ? pct(recurring) : "Off"} sub={v.inactive ? `while active (${v.inactive}-day rule)` : "no activity rule"} />
        <div className="crx-kpi crx-budget">
          <div>
            <div className="crx-budget-top">
              <small>Payout per sale</small>
              <span className={`crx-pill ${tone}`}>{total > 100 ? "Over 100%" : total > 40 ? "High payout" : "Healthy"}</span>
            </div>
            <div className="crx-budget-top">
              <b className="num">{pct(total)}</b>
              <span>
                BrandGills keeps <b className="num">{pct(keep)}</b>
              </span>
            </div>
          </div>
          <div>
            <div className="crx-bar">
              {parts.map((p) => (
                <i key={p.name} style={{ width: `${clamp(p.value, 0, 100)}%`, background: p.color }} title={`${p.name} ${pct(p.value)}`} />
              ))}
            </div>
            <div className="crx-legend">
              {parts.map((p) => (
                <span key={p.name}>
                  <i style={{ background: p.color }} />
                  {p.name} {pct(p.value)}
                </span>
              ))}
              <span>
                <i className="keep" />
                Kept {pct(keep)}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Section tabs */}
      <nav className="crx-tabs" aria-label="Sections">
        {SECTIONS.map((s) => (
          <button key={s.id} type="button" className={`crx-tab${tab === s.id ? " on" : ""}`} onClick={() => goTo(s.id)}>
            {s.label}
            <em className="num">{tabValue[s.id]}</em>
          </button>
        ))}
      </nav>

      <div className="crx-layout">
        <div className="crx-stack">
          {/* 1. Direct */}
          <Card id="crx-direct" icon="target" title="Direct commission" hint="What the member who made the sale earns on the client's first payment.">
            <span className="crx-lab">Seller&apos;s commission</span>
            <div className="crx-row">
              <NumberBox name="default_commission_pct" value={v.direct} onChange={(x) => set("direct", x)} step={0.5} min={0} max={100} unit="%" label="Direct commission" />
              <div className="crx-range">
                <input
                  type="range"
                  min={0}
                  max={50}
                  step={0.5}
                  value={clamp(direct, 0, 50)}
                  onChange={(e) => set("direct", e.target.value)}
                  aria-label="Direct commission"
                  style={{ ["--p" as string]: `${(clamp(direct, 0, 50) / 50) * 100}%` }}
                />
                <div className="crx-scale">
                  <span>0%</span>
                  <span>25%</span>
                  <span>50%</span>
                </div>
              </div>
            </div>
            <Chips className="mt" values={[5, 10, 15, 20]} current={direct} label={(x) => `${x}%`} onPick={(x) => set("direct", String(x))} />
            <div className="crx-note">
              <Icon name="users" size={15} />
              <span>
                {ownRateCount ? (
                  <>
                    <b>
                      {ownRateCount} member{ownRateCount === 1 ? "" : "s"}
                    </b>{" "}
                    {ownRateCount === 1 ? "has" : "have"} their own rate, which replaces this default.
                  </>
                ) : (
                  "Everyone uses this default. A member's own rate can be set on their Edit page."
                )}
              </span>
              {membersHref && <Link href={membersHref}>Team Members</Link>}
            </div>
          </Card>

          {/* 2. Team */}
          <Card id="crx-team" icon="users" title="Team commission" hint="Each sponsor above the seller earns a % of the same sale." badge={<span className="crx-pill ok">Team total {pct(team)}</span>}>
            <div className="crx-ladder">
              <div className="crx-rung seller">
                <span className="crx-who">{NAMES[0]}</span>
                <div className="crx-rung-t">
                  <b>Seller</b>
                  <span>Made the sale · set above</span>
                </div>
                <span className="crx-share">
                  <i style={{ width: `${(direct / Math.max(1, total)) * 100}%` }} />
                </span>
                <span className="crx-rung-pct num">{pct(direct)}</span>
                <span />
              </div>
              {v.levels.map((lv, i) => (
                <div className="crx-rung" key={i}>
                  <span className="crx-who">{NAMES[i + 1]}</span>
                  <div className="crx-rung-t">
                    <b>Level {i + 1}</b>
                    <span>
                      {i === 0 ? "Seller's sponsor" : `Sponsor, ${i + 1} up`} · earns {money((plan * n(lv)) / 100)} on {money(plan)}
                    </span>
                  </div>
                  <span className="crx-share">
                    <i style={{ width: `${(n(lv) / Math.max(1, total)) * 100}%` }} />
                  </span>
                  <NumberBox
                    small
                    name={`override_${i + 1}`}
                    value={lv}
                    onChange={(x) => set("levels", v.levels.map((y, j) => (j === i ? x : y)))}
                    step={0.5}
                    min={0}
                    max={100}
                    unit="%"
                    label={`Level ${i + 1}`}
                    required
                  />
                  {i === v.levels.length - 1 ? (
                    <button type="button" className="crx-x" aria-label={`Remove level ${i + 1}`} onClick={() => set("levels", v.levels.slice(0, -1))}>
                      <Icon name="trash" size={14} />
                    </button>
                  ) : (
                    <span />
                  )}
                </div>
              ))}
            </div>
            {v.levels.length < MAX_OVERRIDE_LEVELS && (
              <button type="button" className="crx-add" onClick={() => set("levels", [...v.levels, "0"])}>
                <Icon name="plus" size={14} /> Add level
              </button>
            )}
            <div className="crx-hint">
              {v.levels.length ? "Levels count up from the seller. A sponsor beyond the last level earns nothing from that sale." : "No team levels: only the seller earns."}
            </div>
          </Card>

          {/* 3. Discount */}
          <Card id="crx-discount" icon="coin" title="Referral discount" hint="What a client saves on their first paid membership when they join with a member's code.">
            <input type="hidden" name="referral_discount_type" value={v.discType} />
            <div className="crx-grid2">
              <div>
                <span className="crx-lab">Discount type</span>
                <div className="crx-seg">
                  <button type="button" className={isPct ? "on" : ""} onClick={() => set("discType", "percent")}>
                    <Icon name="target" size={14} /> Percentage
                  </button>
                  <button type="button" className={!isPct ? "on" : ""} onClick={() => set("discType", "fixed")}>
                    <Icon name="dirham" size={14} /> Fixed amount
                  </button>
                </div>
                <span className="crx-lab" style={{ marginTop: 16 }}>
                  Discount on the first paid membership ({isPct ? "%" : currency})
                </span>
                {isPct ? (
                  <>
                    <NumberBox name="referral_discount_pct" value={v.discPct} onChange={(x) => set("discPct", x)} step={1} min={0} max={90} unit="%" label="Discount percentage" />
                    <input type="hidden" name="referral_discount_fixed" value={v.discFixed} />
                    <Chips className="mt" values={[0, 5, 10, 15, 20]} current={n(v.discPct)} label={(x) => (x ? `${x}%` : "Off")} onPick={(x) => set("discPct", String(x))} />
                  </>
                ) : (
                  <>
                    <NumberBox name="referral_discount_fixed" value={v.discFixed} onChange={(x) => set("discFixed", x)} step={10} min={0} unit={currency} label="Discount amount" wide />
                    <input type="hidden" name="referral_discount_pct" value={v.discPct} />
                    <Chips className="mt" values={[0, 25, 50, 100, 200]} current={n(v.discFixed)} label={(x) => (x ? `${currency} ${x}` : "Off")} onPick={(x) => set("discFixed", String(x))} />
                  </>
                )}
                <div className="crx-hint">
                  Applied once, at checkout, for creators, brands and agencies. <b>0 turns it off.</b>{" "}
                  {ownDiscountCount
                    ? `${ownDiscountCount} member${ownDiscountCount === 1 ? " gives" : "s give"} their clients their own discount (set on their Edit page).`
                    : "A member can have their own discount on their Edit page."}
                </div>
              </div>
              <div>
                <span className="crx-lab">What the client sees</span>
                <div className="crx-receipt">
                  <div>
                    <span>Plan price</span>
                    <span className="num">{money(plan)}</span>
                  </div>
                  <div className="minus">
                    <span>Referral discount ({discLabel})</span>
                    <span className="num">− {money(discountOn(plan))}</span>
                  </div>
                  <div className="tot">
                    <span>Client pays</span>
                    <span className="num">{money(paidWithCode)}</span>
                  </div>
                  <small>
                    The seller&apos;s {pct(direct)} is worked out on {money(paidWithCode)} = <b className="num">{money((paidWithCode * direct) / 100)}</b>.
                  </small>
                </div>
              </div>
            </div>
          </Card>

          {/* 4. Renewals */}
          <Card id="crx-recurring" icon="refresh" title="Recurring commission" hint="Monthly and yearly plans renew. On every renewal the member earns this %, while they stay active.">
            <div className="crx-grid2">
              <div>
                <span className="crx-lab">Commission on every renewal</span>
                <NumberBox name="recurring_commission_pct" value={v.recurring} onChange={(x) => set("recurring", x)} step={0.5} min={0} max={100} unit="%" label="Renewal commission" />
                <Chips className="mt" values={[0, 2, 5, 10]} current={recurring} label={(x) => (x ? `${x}%` : "Off")} onPick={(x) => set("recurring", String(x))} />
                <div className="crx-hint">
                  The first payment earns the direct commission; renewals earn this. Recurring on-site sales recorded by members use the same %. <b>0 turns it off.</b>
                </div>
              </div>
              <div>
                <div className="crx-sumline">
                  <span className="crx-lab" style={{ margin: 0 }}>
                    One monthly client, first 12 months
                  </span>
                  <b className="num" title="If the member stays active all year">
                    {money(months.reduce((a, b) => a + b, 0))}
                  </b>
                </div>
                <div className="crx-chart">
                  {months.map((m, i) => (
                    <div key={i} className={i === 0 ? "first" : ""} title={`Month ${i + 1}: ${money(m)}`}>
                      <i style={{ height: `${Math.max(3, (m / monthMax) * 100)}%` }} />
                    </div>
                  ))}
                </div>
                <div className="crx-months">
                  {months.map((_, i) => (
                    <span key={i}>M{i + 1}</span>
                  ))}
                </div>
                <div className="crx-chart-legend">
                  <span>
                    <i style={{ background: "var(--color-gold)" }} />
                    First payment (direct)
                  </span>
                  <span>
                    <i style={{ background: "var(--crx-s3)" }} />
                    Renewals
                  </span>
                  {v.inactive > 0 && <span>Renewals pause if they make no new sale for {v.inactive} days</span>}
                </div>
              </div>
            </div>
          </Card>

          {/* 5. Staying active */}
          <Card id="crx-active" icon="clock" title="Staying active" hint="A member keeps earning on renewals only while they keep bringing in new direct sales.">
            <input type="hidden" name="inactive_after_days" value={v.inactive} />
            <span className="crx-lab">A member must make a new direct sale every</span>
            <div className="crx-seg">
              {ACTIVE_DAYS.map((d) => (
                <button key={d} type="button" className={v.inactive === d ? "on" : ""} onClick={() => set("inactive", d)}>
                  {d ? `${d} days` : "Off"}
                </button>
              ))}
            </div>
            {v.inactive ? (
              <>
                <div className="crx-grid2" style={{ marginTop: 16 }}>
                  <div>
                    <span className="crx-lab">Minimum new sales in that time ({currency}, optional)</span>
                    <NumberBox name="inactive_min_sale" value={v.minSale} onChange={(x) => set("minSale", x)} step={100} min={0} unit={currency} label="Minimum new sales" wide />
                    <div className="crx-hint">
                      {n(v.minSale) ? (
                        <>
                          They need at least <b>{money(n(v.minSale))}</b> of new sales every {v.inactive} days.
                        </>
                      ) : (
                        <b>0 = any one new sale is enough.</b>
                      )}{" "}
                      Renewals don&apos;t count; only new clients and new on-site sales.
                    </div>
                  </div>
                  <div>
                    <span className="crx-lab">Example</span>
                    <div className="crx-tl">
                      <div>
                        <span className="crx-dot">
                          <Icon name="sales" size={14} />
                        </span>
                        <b>New sale</b>
                        <span>{day(lastSale)}</span>
                      </div>
                      <div>
                        <span className="crx-dot">
                          <Icon name="clock" size={14} />
                        </span>
                        <b>{v.inactive} days to sell again</b>
                        <span>Renewals keep paying</span>
                      </div>
                      <div>
                        <span className="crx-dot">
                          <Icon name="pause" size={14} />
                        </span>
                        <b>No sale by {day(activeUntil)}</b>
                        <span>Renewal commission paused</span>
                      </div>
                    </div>
                  </div>
                </div>
                <div className="crx-hint">An inactive member keeps every first-sale commission already earned. Their next new sale makes them active again.</div>
              </>
            ) : (
              <>
                <input type="hidden" name="inactive_min_sale" value={v.minSale} />
                <div className="crx-off">Off: every member keeps earning on renewals, even without new sales.</div>
              </>
            )}
            <div className="crx-hint" style={{ marginTop: 12 }}>
              This only pauses renewal commission. To switch a member&apos;s account off automatically when they stop selling, open{" "}
              <Link href="/admin/sales">Team Members</Link> → the member → <b>Deactivate automatically after no new sale for</b> (15–90 days).
            </div>
          </Card>

          {/* 6. Referral link */}
          <Card id="crx-link" icon="link" title="Referral link" hint="When someone opens a member's link or QR code, their device remembers the code, so the member still gets the client if they sign up later.">
            <span className="crx-lab">Remember the referral code for</span>
            <div className="crx-row">
              <Chips values={[7, 30, 60, 90, 180]} current={n(v.cookie)} label={(x) => `${x} days`} onPick={(x) => set("cookie", String(x))} />
              <NumberBox small name="referral_cookie_days" value={v.cookie} onChange={(x) => set("cookie", x)} step={1} min={1} max={365} unit="days" label="Days" integer required />
            </div>
            <div className="crx-flow">
              <div>
                <Icon name="qr" size={16} />
                <b>Opens the link or QR</b>
                <span>Today, {day(today)}</span>
              </div>
              <div>
                <Icon name="phone" size={16} />
                <b>Code saved on their device</b>
                <span>For {clamp(n(v.cookie), 1, 365)} days</span>
              </div>
              <div>
                <Icon name="check" size={16} />
                <b>Signs up by {day(cookieUntil)}</b>
                <span>The member gets the client</span>
              </div>
            </div>
          </Card>
        </div>

        {/* Live earnings */}
        <aside className="crx-sim">
          <div className="crx-sim-h">
            <b>
              <Icon name="wallet" size={16} /> Live earnings
            </b>
            <span>Who gets what from one sale. Updates as you type.</span>
          </div>
          <div className="crx-sim-b">
            <div>
              <span className="crx-lab">Plan price (example)</span>
              <div className="crx-nc full">
                <span className="unit">{currency}</span>
                <input className="num" type="number" min={0} step={50} value={price} onChange={(e) => setPrice(e.target.value)} aria-label="Plan price" />
                <button type="button" aria-label="Less" onClick={() => setPrice(String(Math.max(0, plan - 100)))}>
                  <Icon name="minus" size={14} />
                </button>
                <button type="button" aria-label="More" onClick={() => setPrice(String(plan + 100))}>
                  <Icon name="plus" size={14} />
                </button>
              </div>
            </div>
            <div className="crx-tog">
              <span>Client used a referral code (discount applies)</span>
              <button type="button" className={`crx-sw${useCode ? " on" : ""}`} aria-pressed={useCode} aria-label="Discount applies" onClick={() => setUseCode((x) => !x)} />
            </div>
            <div className="crx-pays">
              <span>Client pays</span>
              <b className="num">{money(paid)}</b>
            </div>
            <div>
              {parts.map((p, i) => (
                <div className="crx-payline" key={p.name}>
                  <span className="crx-who">{NAMES[i]}</span>
                  <div>
                    <b>
                      <i className="crx-swatch" style={{ background: p.color }} />
                      {p.name}
                    </b>
                    <span>{i === 0 ? `Direct ${pct(p.value)}` : i === 1 ? `Seller's sponsor, ${pct(p.value)}` : `Sponsor ${i} up, ${pct(p.value)}`}</span>
                  </div>
                  <strong className="num">{money((paid * p.value) / 100)}</strong>
                </div>
              ))}
              <div className="crx-payline keep">
                <span className="crx-who">BG</span>
                <div>
                  <b>BrandGills keeps</b>
                  <span>{pct(keep)} of what the client pays</span>
                </div>
                <strong className="num">{money(Math.max(0, (paid * keep) / 100))}</strong>
              </div>
              {recurring > 0 && (
                <div className="crx-payline">
                  <span className="crx-who">
                    <Icon name="refresh" size={13} />
                  </span>
                  <div>
                    <b>Every renewal after</b>
                    <span>
                      Seller, {pct(recurring)} of {money(plan)}
                    </span>
                  </div>
                  <strong className="num">{money(renewal)}</strong>
                </div>
              )}
            </div>
            {total > 100 ? (
              <div className="crx-alert bad">
                <Icon name="warning" size={14} />
                <span>Total payout is {pct(total)}. It can&apos;t be more than 100%. Lower a level or the direct commission.</span>
              </div>
            ) : total > 40 ? (
              <div className="crx-alert warn">
                <Icon name="info" size={14} />
                <span>More than 40% of each sale goes out as commission. You can still save.</span>
              </div>
            ) : null}
          </div>
        </aside>
      </div>

      {/* Save bar */}
      <div className={`crx-save${changed ? " dirty" : ""}`}>
        <div className="crx-save-msg" role="status">
          <i />
          {state?.error ? (
            <b className="err">{state.error}</b>
          ) : (
            <>
              <b>{changed ? "Unsaved changes" : state?.success ? "Saved" : "All changes saved"}</b>
              {changed > 0 && <span>· {changed} setting{changed === 1 ? "" : "s"} changed</span>}
            </>
          )}
        </div>
        {changed > 0 ? (
          <button type="button" className="btn btn-secondary" onClick={() => setV(saved)}>
            Reset
          </button>
        ) : (
          cancelHref && (
            <Link href={cancelHref} className="btn btn-secondary crx-back">
              Back
            </Link>
          )
        )}
        <button type="submit" className="btn btn-gold" disabled={pending || total > 100 || !changed}>
          <Icon name="check" size={14} /> {pending ? "Saving…" : "Save commission rules"}
        </button>
      </div>
    </form>
  );
}

function fmt(x: number) {
  return (Math.round(x * 100) / 100).toLocaleString("en-US", { maximumFractionDigits: 2 });
}

function Kpi({ icon, label, value, sub }: { icon: IconName; label: string; value: string; sub: string }) {
  return (
    <div className="crx-kpi">
      <small>
        <Icon name={icon} size={13} />
        {label}
      </small>
      <b className="num">{value}</b>
      <span>{sub}</span>
    </div>
  );
}

function Card({ id, icon, title, hint, badge, children }: { id: string; icon: IconName; title: string; hint: string; badge?: ReactNode; children: ReactNode }) {
  return (
    <section className="crx-card" id={id}>
      <div className="crx-card-h">
        <span className="crx-ic">
          <Icon name={icon} size={15} />
        </span>
        <div>
          <h3>{title}</h3>
          <p>{hint}</p>
        </div>
        {badge}
      </div>
      <div className="crx-card-b">{children}</div>
    </section>
  );
}

function Chips({ values, current, label, onPick, className }: { values: number[]; current: number; label: (x: number) => string; onPick: (x: number) => void; className?: string }) {
  return (
    <div className={`crx-chips${className ? ` ${className}` : ""}`}>
      {values.map((x) => (
        <button key={x} type="button" className={`crx-chip${current === x ? " on" : ""}`} onClick={() => onPick(x)} aria-pressed={current === x}>
          {label(x)}
        </button>
      ))}
    </div>
  );
}

function NumberBox({
  name,
  value,
  onChange,
  step,
  min,
  max,
  unit,
  label,
  small,
  wide,
  integer,
  required,
}: {
  name: string;
  value: string;
  onChange: (v: string) => void;
  step: number;
  min: number;
  max?: number;
  unit: string;
  label: string;
  small?: boolean;
  wide?: boolean;
  integer?: boolean;
  required?: boolean;
}) {
  const nudge = (dir: 1 | -1) => {
    const next = clamp((Number(value) || 0) + dir * step, min, max ?? Number.MAX_SAFE_INTEGER);
    onChange(String(integer ? Math.round(next) : round1(next)));
  };
  return (
    <div className={`crx-nc${small ? " sm" : ""}${wide ? " wide" : ""}`}>
      <button type="button" aria-label={`Less ${label}`} onClick={() => nudge(-1)}>
        <Icon name="minus" size={14} />
      </button>
      <input
        className="num"
        type="number"
        name={name}
        value={value}
        min={min}
        max={max}
        step={integer ? 1 : "any"}
        onChange={(e) => onChange(e.target.value)}
        aria-label={label}
        required={required}
      />
      <span className="unit">{unit}</span>
      <button type="button" aria-label={`More ${label}`} onClick={() => nudge(1)}>
        <Icon name="plus" size={14} />
      </button>
    </div>
  );
}
