"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Icon, type IconName } from "@/components/icons/Icon";
import { Modal } from "@/components/ui/Modal";
import { EmptyState } from "@/components/ui/EmptyState";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { couponCodes, createCoupon, deleteCoupon, giveCodesToMore, setCouponStatus, type CouponInput } from "@/lib/actions/loyalty";
import { COUPON_TARGETS, COUPON_TYPES, TAG_TARGET, aed, codePrefix, couponDesc, couponState, randomCode, targetLabel, type Coupon, type CouponType } from "@/lib/loyalty/types";
import type { CouponStats } from "@/lib/loyalty/data";
import { Ticket } from "@/components/loyalty/Parts";
import { ShareKit } from "@/components/loyalty/ShareKit";
import { useFlash } from "@/components/wifi/useFlash";

const TICON: Record<CouponType, IconName> = { percent: "coin", amount: "wallet", product: "loyalty", visit: "refresh" };
type Filter = "all" | "live" | "paused" | "expired";

export function CouponsBoard({
  coupons,
  stats,
  stores,
  targetCounts,
  tags = [],
  today,
  brandName,
  logoUrl,
  canEdit,
}: {
  coupons: Coupon[];
  stats: Record<string, CouponStats>;
  stores: { id: string; name: string }[];
  targetCounts: Record<string, number>;
  /** Tags on the brand's WiFi guests: a coupon can go to the members carrying one. */
  tags?: string[];
  today: string;
  brandName: string;
  logoUrl: string | null;
  canEdit: boolean;
}) {
  const router = useRouter();
  const [flash, flashEl] = useFlash();
  const [filter, setFilter] = useState<Filter>("all");
  const [wizard, setWizard] = useState(false);
  const [open, setOpen] = useState<Coupon | null>(null);
  const [kit, setKit] = useState<Coupon | null>(null);
  const st = (c: Coupon) => couponState(c, today);
  const list = coupons.filter((c) => filter === "all" || st(c).label.toLowerCase().startsWith(filter === "live" ? "live" : filter));
  const given = (c: Coupon) => (c.mode === "shared" ? c.total_limit : stats[c.id]?.codes ?? 0);
  const firstShared = coupons.find((c) => c.mode === "shared" && st(c).label === "Live");

  return (
    <div className="ly-stack">
      <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", flexWrap: "wrap" }}>
        {firstShared && (
          <button type="button" className="btn btn-secondary" onClick={() => setKit(firstShared)}>
            <Icon name="send" size={14} /> Share kit: {firstShared.shared_code}
          </button>
        )}
        {canEdit && (
          <button type="button" className="btn btn-primary" onClick={() => setWizard(true)}>
            <Icon name="plus" size={14} /> New coupon
          </button>
        )}
      </div>

      {coupons.length === 0 ? (
        <EmptyState icon="agreement" title="No coupons yet" desc="Make a welcome coupon for new members, or a weekend code to post on Instagram." />
      ) : (
        <>
          <div className="ly-tickets">
            {coupons.slice(0, 4).map((c) => (
              <button type="button" key={c.id} onClick={() => setOpen(c)} style={{ all: "unset", cursor: "pointer", display: "block" }} aria-label={`Open ${c.name}`}>
                <Ticket c={c} />
              </button>
            ))}
          </div>
          <div className="table-wrap">
            <div className="wf-toolbar">
              <div className="pill-tabs">
                {(
                  [
                    ["all", "All"],
                    ["live", "Live"],
                    ["paused", "Paused"],
                    ["expired", "Expired"],
                  ] as [Filter, string][]
                ).map(([k, l]) => (
                  <button type="button" key={k} className={`pill-tab${filter === k ? " active" : ""}`} onClick={() => setFilter(k)}>
                    {l}
                  </button>
                ))}
              </div>
            </div>
            <div className="wf-table">
              <div className="wf-tr head t-coupons">
                <span>Coupon</span>
                <span>Code</span>
                <span>For</span>
                <span>Used</span>
                <span>Valid until</span>
                <span>Status</span>
              </div>
              {list.map((c) => {
                const s = st(c);
                return (
                  <button type="button" className="wf-tr t-coupons" key={c.id} onClick={() => setOpen(c)}>
                    <span className="wf-who">
                      <span className="wf-tile">
                        <Icon name={TICON[c.type]} size={15} />
                      </span>
                      <span>
                        <b>{c.name}</b>
                        <small>
                          {couponDesc(c)}
                          {c.min_spend ? ` · min. AED ${c.min_spend}` : ""}
                        </small>
                      </span>
                    </span>
                    <span className="ly-mono" style={{ fontSize: 12 }}>
                      {c.mode === "shared" ? c.shared_code : "Own code each"}
                    </span>
                    <span>{c.mode === "shared" ? "Everyone" : targetLabel(c.target)}</span>
                    <span className="num">
                      {stats[c.id]?.used ?? 0} / {given(c)}
                    </span>
                    <span>{new Date(`${c.ends_on}T00:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}</span>
                    <span>
                      <span className={`badge ${s.tone === "ok" ? "badge-success" : s.tone === "bad" ? "badge-danger" : s.tone === "warn" ? "badge-warning" : "badge-neutral"}`}>{s.label}</span>
                    </span>
                  </button>
                );
              })}
              {list.length === 0 && <div className="wf-empty">No coupons here.</div>}
            </div>
          </div>
        </>
      )}

      {wizard && (
        <CouponWizard
          stores={stores}
          targetCounts={targetCounts}
          tags={tags}
          today={today}
          onClose={() => setWizard(false)}
          onDone={(m) => {
            setWizard(false);
            flash(m);
            router.refresh();
          }}
        />
      )}
      {open && (
        <CouponDetail
          c={open}
          s={stats[open.id]}
          state={st(open)}
          stores={stores}
          canEdit={canEdit}
          onClose={() => setOpen(null)}
          onKit={() => {
            setKit(open);
            setOpen(null);
          }}
          onChanged={(m, close) => {
            flash(m);
            if (close) setOpen(null);
            router.refresh();
          }}
          onError={(e) => flash(e, "bad")}
        />
      )}
      {kit && <ShareKit c={kit} brandName={brandName} logoUrl={logoUrl} stores={stores} onClose={() => setKit(null)} />}
      {flashEl}
    </div>
  );
}

function CouponWizard({ stores, targetCounts, tags, today, onClose, onDone }: { stores: { id: string; name: string }[]; targetCounts: Record<string, number>; tags: string[]; today: string; onClose: () => void; onDone: (m: string) => void }) {
  const plus = (d: number) => {
    const t = new Date(`${today}T00:00:00`);
    t.setDate(t.getDate() + d);
    return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}-${String(t.getDate()).padStart(2, "0")}`;
  };
  const [step, setStep] = useState(0);
  const [c, setC] = useState<CouponInput>({ name: "", type: "percent", value: 10, product: "", product_cost: 0, min_spend: 0, starts_on: today, ends_on: plus(30), per_customer: 1, total_limit: 200, outlet_ids: stores.map((s) => s.id), mode: "unique", shared_code: "", target: "everyone" });
  const [error, setError] = useState("");
  const [busy, start] = useTransition();
  const set = <K extends keyof CouponInput>(k: K, v: CouponInput[K]) => setC((x) => ({ ...x, [k]: v }));
  const sample = useMemo(() => Array.from({ length: 6 }, () => randomCode(codePrefix(c.name))), [c.name]);
  const preview = { ...c, product: c.product || null, shared_code: c.shared_code || null, value: Number(c.value) || 0, min_spend: Number(c.min_spend) || 0 };

  const check = (): string => {
    if (step === 1) {
      if (!c.name.trim()) return "Give the coupon a name.";
      if (c.type === "percent" && (c.value < 1 || c.value > 100)) return "The discount must be between 1 and 100%.";
      if (c.type === "amount" && c.value < 1) return "Enter the discount amount.";
      if ((c.type === "product" || c.type === "visit") && !c.product.trim()) return "Write the free item.";
      if (c.type === "visit" && c.value < 2) return "Pick the 2nd visit or later.";
    }
    if (step === 2) {
      if (!c.starts_on || !c.ends_on) return "Pick both dates.";
      if (c.ends_on < c.starts_on) return "The end date must be after the start date.";
      if (stores.length && !c.outlet_ids.length) return "Pick at least one store.";
      if (c.per_customer > c.total_limit) return "Uses per guest can't be more than the total.";
    }
    if (step === 3 && c.mode === "shared" && c.shared_code.replace(/[^A-Z0-9]/gi, "").length < 4) return "The code needs at least 4 letters or numbers.";
    return "";
  };
  const next = () => {
    const e = check();
    if (e) return setError(e);
    setError("");
    if (step < 3) return setStep(step + 1);
    start(async () => {
      const r = await createCoupon(c);
      if (r.ok) onDone(r.message ?? "Coupon created");
      else setError(r.error);
    });
  };

  return (
    <Modal open onClose={onClose} title="New coupon" wide>
      <div className="ly-steps">
        {["Type", "Details", "Rules", "Codes"].map((t, i) => (
          <div key={t} className={`ly-step${i === step ? " on" : ""}${i < step ? " done" : ""}`}>
            <span className="n">{i < step ? "✓" : i + 1}</span>
            <span>{t}</span>
          </div>
        ))}
      </div>
      <div className="ly-wiz">
        <div>
          {step === 0 && (
            <div className="ly-choice four">
              {COUPON_TYPES.map((t) => (
                <button type="button" key={t.value} className={`ly-opt${c.type === t.value ? " on" : ""}`} onClick={() => setC((x) => ({ ...x, type: t.value, value: t.value === "visit" ? 5 : t.value === "amount" ? 20 : t.value === "percent" ? 10 : 0 }))}>
                  <span className="wf-tile">
                    <Icon name={TICON[t.value]} size={16} />
                  </span>
                  <b>{t.label}</b>
                  <small>{t.sub}</small>
                </button>
              ))}
            </div>
          )}
          {step === 1 && (
            <>
              <div className="field">
                <label htmlFor="cw_name">Coupon name</label>
                <input id="cw_name" type="text" value={c.name} onChange={(e) => set("name", e.target.value)} maxLength={60} placeholder="e.g. Ramadan 20% off" autoFocus />
              </div>
              {(c.type === "percent" || c.type === "amount") && (
                <div className="field">
                  <label htmlFor="cw_val">{c.type === "percent" ? "Discount (%)" : "Discount (AED)"}</label>
                  <input id="cw_val" type="number" min={1} max={c.type === "percent" ? 100 : undefined} value={c.value} onChange={(e) => set("value", Number(e.target.value))} />
                </div>
              )}
              {(c.type === "product" || c.type === "visit") && (
                <div className="wf-two">
                  {c.type === "visit" && (
                    <div className="field">
                      <label htmlFor="cw_val">Every which visit</label>
                      <input id="cw_val" type="number" min={2} value={c.value} onChange={(e) => set("value", Number(e.target.value))} />
                    </div>
                  )}
                  <div className="field">
                    <label htmlFor="cw_prod">Free item</label>
                    <input id="cw_prod" type="text" value={c.product} onChange={(e) => set("product", e.target.value)} maxLength={60} placeholder="e.g. Croissant" />
                  </div>
                  <div className="field">
                    <label htmlFor="cw_cost">What it costs you (AED)</label>
                    <input id="cw_cost" type="number" min={0} step="0.5" value={c.product_cost} onChange={(e) => set("product_cost", Number(e.target.value))} />
                    <div className="hint">For the &quot;is it paying off&quot; numbers.</div>
                  </div>
                </div>
              )}
              <div className="field">
                <label htmlFor="cw_min">Minimum bill (AED, 0 = none)</label>
                <input id="cw_min" type="number" min={0} value={c.min_spend} onChange={(e) => set("min_spend", Number(e.target.value))} />
              </div>
            </>
          )}
          {step === 2 && (
            <>
              <div className="wf-two">
                <div className="field">
                  <label htmlFor="cw_s">Starts</label>
                  <input id="cw_s" type="date" value={c.starts_on} onChange={(e) => set("starts_on", e.target.value)} />
                </div>
                <div className="field">
                  <label htmlFor="cw_e">Ends</label>
                  <input id="cw_e" type="date" value={c.ends_on} onChange={(e) => set("ends_on", e.target.value)} />
                </div>
              </div>
              <div className="wf-two">
                <div className="field">
                  <label htmlFor="cw_per">Uses per guest</label>
                  <input id="cw_per" type="number" min={1} value={c.per_customer} onChange={(e) => set("per_customer", Number(e.target.value))} />
                </div>
                <div className="field">
                  <label htmlFor="cw_tot">Total uses (all guests)</label>
                  <input id="cw_tot" type="number" min={1} value={c.total_limit} onChange={(e) => set("total_limit", Number(e.target.value))} />
                </div>
              </div>
              {stores.length > 0 && (
                <div className="field">
                  <label>Works at</label>
                  <div className="ly-chips">
                    {stores.map((s) => {
                      const on = c.outlet_ids.includes(s.id);
                      return (
                        <button type="button" key={s.id} className={`ly-chip${on ? " on" : ""}`} aria-pressed={on} onClick={() => set("outlet_ids", on ? c.outlet_ids.filter((x) => x !== s.id) : [...c.outlet_ids, s.id])}>
                          {on && <Icon name="check" size={12} />}
                          {s.name}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </>
          )}
          {step === 3 && (
            <>
              <div className="field">
                <label>How guests get it</label>
                <div className="pill-tabs">
                  <button type="button" className={`pill-tab${c.mode === "unique" ? " active" : ""}`} onClick={() => set("mode", "unique")}>
                    Own code per member
                  </button>
                  <button
                    type="button"
                    className={`pill-tab${c.mode === "shared" ? " active" : ""}`}
                    onClick={() => setC((x) => ({ ...x, mode: "shared", shared_code: x.shared_code || (x.name.replace(/[^A-Z0-9]/gi, "").slice(0, 8).toUpperCase() || "CODE") + ((x.type === "percent" || x.type === "amount") && !/[0-9]/.test(x.name) ? x.value : "") }))}
                  >
                    One code for everyone
                  </button>
                </div>
                <div className="hint">{c.mode === "unique" ? "Safest: each code works once, so it can't be shared or copied." : "Easy to print on a poster or post on Instagram."}</div>
              </div>
              {c.mode === "shared" ? (
                <div className="field">
                  <label htmlFor="cw_code">Code</label>
                  <input id="cw_code" type="text" className="ly-mono" value={c.shared_code} maxLength={14} onChange={(e) => set("shared_code", e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""))} placeholder="e.g. RAMADAN20" />
                </div>
              ) : (
                <>
                  <div className="field">
                    <label>Give codes to</label>
                    <div className="ly-chips">
                      {COUPON_TARGETS.map((t) => (
                        <button type="button" key={t.value} className={`ly-chip${c.target === t.value ? " on" : ""}`} onClick={() => set("target", t.value)}>
                          {t.label} · {targetCounts[t.value] ?? 0}
                        </button>
                      ))}
                    </div>
                    {tags.length > 0 && (
                      <>
                        <label className="mt-8">Or guests you tagged</label>
                        <div className="ly-chips">
                          {tags.map((t) => (
                            <button type="button" key={t} className={`ly-chip${c.target === TAG_TARGET + t ? " on" : ""}`} onClick={() => set("target", TAG_TARGET + t)}>
                              <Icon name="tag" size={12} /> {t} · {targetCounts[TAG_TARGET + t] ?? 0}
                            </button>
                          ))}
                        </div>
                      </>
                    )}
                    <div className="hint">
                      {c.target.startsWith(TAG_TARGET) ? `Members whose WiFi profile carries the "${c.target.slice(TAG_TARGET.length)}" tag (WiFi Marketing → Customers)` : COUPON_TARGETS.find((t) => t.value === c.target)?.sub}. New members can get codes later with &quot;Give to more members&quot;.
                    </div>
                  </div>
                  <div className="field">
                    <label>{targetCounts[c.target] ?? 0} codes will be made, like these</label>
                    <div className="ly-codes ly-mono">
                      {sample.map((s) => (
                        <span key={s}>{s}</span>
                      ))}
                    </div>
                  </div>
                </>
              )}
            </>
          )}
          {error && <div className="form-err mb-12">{error}</div>}
        </div>
        <div className="ly-stack" style={{ gap: 8 }}>
          <small className="text-muted">Preview</small>
          <Ticket c={preview} />
          <small className="text-muted">
            {c.outlet_ids.length === stores.length ? "All stores" : stores.filter((s) => c.outlet_ids.includes(s.id)).map((s) => s.name).join(", ")} · {c.per_customer} use{c.per_customer > 1 ? "s" : ""} per guest
          </small>
        </div>
      </div>
      <div className="wf-modal-acts">
        {step > 0 && (
          <button type="button" className="btn btn-secondary wf-left" onClick={() => (setError(""), setStep(step - 1))}>
            Back
          </button>
        )}
        <button type="button" className="btn btn-primary" disabled={busy} onClick={next}>
          {busy ? "Creating…" : step === 3 ? "Create coupon" : "Next"}
        </button>
      </div>
    </Modal>
  );
}

function CouponDetail({
  c,
  s,
  state,
  stores,
  canEdit,
  onClose,
  onKit,
  onChanged,
  onError,
}: {
  c: Coupon;
  s?: CouponStats;
  state: { tone: string; label: string };
  stores: { id: string; name: string }[];
  canEdit: boolean;
  onClose: () => void;
  onKit: () => void;
  onChanged: (m: string, close?: boolean) => void;
  onError: (e: string) => void;
}) {
  const [confirm, confirmEl] = useConfirm();
  const [codes, setCodes] = useState<{ code: string; member: string | null; used: boolean }[] | null>(null);
  const [busy, start] = useTransition();
  useEffect(() => {
    if (c.mode === "unique") couponCodes(c.id).then(setCodes, () => setCodes([]));
  }, [c.id, c.mode]);
  const run = (fn: () => Promise<{ ok: boolean; message?: string; error?: string }>, close = false) =>
    start(async () => {
      const r = await fn();
      if (r.ok) {
        onChanged(r.message ?? "Done", close);
        if (c.mode === "unique" && !close) couponCodes(c.id).then(setCodes);
      } else onError(r.error ?? "Something went wrong.");
    });
  const csv = () => {
    if (!codes) return;
    const rows = [["Code", "Member", "Used"], ...codes.map((x) => [x.code, x.member ?? "", x.used ? "Yes" : "No"])];
    const blob = new Blob([`﻿${rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(",")).join("\r\n")}`], { type: "text/csv;charset=utf-8;" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${c.name.toLowerCase().replace(/\W+/g, "-")}-codes.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  const where = c.outlet_ids.length ? stores.filter((x) => c.outlet_ids.includes(x.id)).map((x) => x.name).join(", ") || "Selected stores" : "All stores";

  return (
    <Modal open onClose={onClose} title={c.name} wide>
      <div className="ly-grid2 even">
        <div>
          <Ticket c={c} code={c.mode === "shared" ? c.shared_code : codes?.find((x) => !x.used)?.code} />
          <p className="wf-note" style={{ marginTop: 8 }}>
            Status: <b>{state.label}</b>
          </p>
        </div>
        <dl className="ly-sum">
          <dt>Gives</dt>
          <dd>{couponDesc(c)}</dd>
          <dt>Minimum bill</dt>
          <dd>{c.min_spend ? aed(c.min_spend) : "None"}</dd>
          <dt>Valid</dt>
          <dd>
            {c.starts_on} → {c.ends_on}
          </dd>
          <dt>Uses per guest</dt>
          <dd>{c.per_customer}</dd>
          <dt>Total limit</dt>
          <dd>{c.total_limit}</dd>
          <dt>Stores</dt>
          <dd>{where}</dd>
          <dt>For</dt>
          <dd>{c.mode === "shared" ? "Everyone with the code" : targetLabel(c.target)}</dd>
          <dt>Used</dt>
          <dd>
            {s?.used ?? 0} times{s?.discount ? ` · ${aed(Math.round(s.discount))} discount` : ""}
          </dd>
        </dl>
      </div>
      {c.mode === "unique" && (
        <div className="field">
          <label>Codes given ({codes?.length ?? "…"}) · crossed out = used</label>
          <div className="ly-codes ly-mono">
            {codes === null ? <span>Loading…</span> : codes.length === 0 ? <span>None yet</span> : codes.slice(0, 600).map((x) => <span key={x.code} className={x.used ? "used" : ""} title={x.member ?? ""}>{x.code}</span>)}
          </div>
        </div>
      )}
      <div className="wf-modal-acts">
        {canEdit && (
          <button
            type="button"
            className="btn btn-outline-danger wf-left"
            disabled={busy}
            onClick={async () => {
              if (await confirm({ title: `Delete "${c.name}"?`, message: "All its codes stop working and its history is removed.", confirmLabel: "Delete", tone: "danger", icon: "trash" })) run(() => deleteCoupon(c.id), true);
            }}
          >
            <Icon name="trash" size={14} /> Delete
          </button>
        )}
        {c.mode === "shared" && (
          <button type="button" className="btn btn-secondary" onClick={onKit}>
            <Icon name="send" size={14} /> Share kit
          </button>
        )}
        {c.mode === "unique" && (
          <button type="button" className="btn btn-secondary" onClick={csv} disabled={!codes?.length}>
            <Icon name="download" size={14} /> Codes CSV
          </button>
        )}
        {canEdit && (
          <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => run(() => setCouponStatus(c.id, c.status === "paused" ? "on" : "paused"), true)}>
            <Icon name={c.status === "paused" ? "play" : "pause"} size={14} /> {c.status === "paused" ? "Turn on" : "Pause"}
          </button>
        )}
        {canEdit && c.mode === "unique" && (
          <button type="button" className="btn btn-primary" disabled={busy} onClick={() => run(() => giveCodesToMore(c.id))}>
            <Icon name="plus" size={14} /> Give to more members
          </button>
        )}
      </div>
      {confirmEl}
    </Modal>
  );
}
