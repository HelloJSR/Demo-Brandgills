"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/icons/Icon";
import { COUNTRY_OPTIONS, MIN_CHARGE_INR, chargeCurrencyFor, currencyForCountry, type CurrencyInfo } from "@/lib/currency";
import type { CountryPriceRow, PriceItemType } from "@/lib/country-pricing";
import { saveCountryPrices, type BasePriceChange, type CountryPriceChange } from "@/app/admin/pricing/countries/actions";

export interface PriceItem {
  id: string;
  name: string;
  sub: string;
  /** The base (UAE) price, stored in INR. */
  inr: number;
}

const BASE_COUNTRY = "AE";

type Draft = Record<string, { amount: string; hidden: boolean }>;
const keyOf = (type: PriceItemType, id: string, country: string) => `${type}|${id}|${country}`;

const round = (n: number, c: CurrencyInfo) => {
  const f = 10 ** c.decimals;
  return Math.round(n * f) / f;
};
const fmt = (n: number, c: CurrencyInfo) => `${c.symbol}${n.toLocaleString(c.locale, { minimumFractionDigits: c.decimals, maximumFractionDigits: c.decimals })}`;
const countryName = (code: string) => COUNTRY_OPTIONS.find((c) => c.code === code)?.label ?? code;

export function CountryPricing({ plans, packs, rows, countries }: { plans: PriceItem[]; packs: PriceItem[]; rows: CountryPriceRow[]; countries: string[] }) {
  const router = useRouter();
  const [kind, setKind] = useState<PriceItemType>("membership");
  const [added, setAdded] = useState<string[]>(() => [BASE_COUNTRY, ...Array.from(new Set(countries)).filter((c) => c !== BASE_COUNTRY && COUNTRY_OPTIONS.some((o) => o.code === c)).sort((a, b) => countryName(a).localeCompare(countryName(b)))]);
  const [country, setCountry] = useState(() => added[1] ?? BASE_COUNTRY);
  const [msg, setMsg] = useState<{ tone: "ok" | "err"; text: string } | null>(null);
  const [pending, start] = useTransition();

  const aed = chargeCurrencyFor(BASE_COUNTRY);
  const baseAmount = (it: PriceItem) => round(it.inr * aed.perInr, aed);
  const allItems = [...plans.map((p) => ({ type: "membership" as const, ...p })), ...packs.map((p) => ({ type: "credits" as const, ...p }))];

  const saved: Draft = {};
  for (const it of allItems) saved[keyOf(it.type, it.id, BASE_COUNTRY)] = { amount: String(round(it.inr * aed.perInr, aed)), hidden: false };
  for (const r of rows) {
    // A price saved in a currency this country is no longer charged in doesn't count.
    const own = r.amount !== null && r.currency === chargeCurrencyFor(r.country).code;
    if (r.country !== BASE_COUNTRY) saved[keyOf(r.item_type, r.item_id, r.country)] = { amount: own ? String(r.amount) : "", hidden: r.hidden };
  }
  const [draft, setDraft] = useState<Draft>(saved);

  const cell = (type: PriceItemType, id: string, code: string) => draft[keyOf(type, id, code)] ?? { amount: "", hidden: false };
  const setCell = (type: PriceItemType, id: string, code: string, next: Partial<{ amount: string; hidden: boolean }>) => {
    setMsg(null);
    setDraft((d) => ({ ...d, [keyOf(type, id, code)]: { ...(d[keyOf(type, id, code)] ?? { amount: "", hidden: false }), ...next } }));
  };

  /** The UAE price as typed so far, in INR: a changed base price moves every automatic price with it. */
  const baseInrNow = (type: PriceItemType, it: PriceItem) => {
    const typed = Number(cell(type, it.id, BASE_COUNTRY).amount);
    return Number.isFinite(typed) && cell(type, it.id, BASE_COUNTRY).amount !== "" ? typed / aed.perInr : it.inr;
  };

  const cur = chargeCurrencyFor(country);
  const own = currencyForCountry(country);
  const isBase = country === BASE_COUNTRY;
  const items = kind === "membership" ? plans : packs;
  const auto = (it: PriceItem) => round(baseInrNow(kind, it) * cur.perInr, cur);

  const priceOf = (it: PriceItem) => {
    const v = cell(kind, it.id, country).amount;
    return v === "" ? auto(it) : Number(v);
  };
  const hintFor = (it: PriceItem): { text: string; warn?: boolean } => {
    const c = cell(kind, it.id, country);
    if (isBase || c.hidden) return { text: "" };
    if (c.amount === "") return { text: `Automatic: ${fmt(auto(it), cur)}` };
    const v = Number(c.amount);
    if (!(v >= 0)) return { text: "Enter a valid price", warn: true };
    if (v === 0) return kind === "credits" ? { text: "A credit pack can't be free", warn: true } : { text: "Free for customers in this country", warn: true };
    if (v / cur.perInr < MIN_CHARGE_INR) return { text: `Too low for card payment: minimum ${fmt(Math.ceil(MIN_CHARGE_INR * cur.perInr * 100) / 100, cur)}`, warn: true };
    const a = auto(it);
    const pct = a > 0 ? Math.round(((v - a) / a) * 100) : 0;
    return { text: pct === 0 ? "Same as automatic" : `${Math.abs(pct)}% ${pct < 0 ? "below" : "above"} automatic` };
  };

  // What changed against the saved prices.
  const changes: CountryPriceChange[] = [];
  const base: BasePriceChange[] = [];
  for (const [key, d] of Object.entries(draft)) {
    const before = saved[key] ?? { amount: "", hidden: false };
    if (d.amount === before.amount && d.hidden === before.hidden) continue;
    const [type, id, code] = key.split("|") as [PriceItemType, string, string];
    if (code === BASE_COUNTRY) base.push({ type, id, amount: Number(d.amount) });
    else changes.push({ type, id, country: code, amount: d.amount === "" ? null : Number(d.amount), hidden: d.hidden });
  }
  const changeCount = changes.length + base.length;

  function customCount(code: string) {
    return allItems.filter((it) => cell(it.type, it.id, code).amount !== "").length;
  }

  function save() {
    setMsg(null);
    start(async () => {
      const res = await saveCountryPrices(changes, base);
      if ("error" in res) {
        setMsg({ tone: "err", text: res.error });
        return;
      }
      setMsg({ tone: "ok", text: res.success });
      router.refresh();
    });
  }

  const rest = COUNTRY_OPTIONS.filter((c) => !added.includes(c.code));
  const onSale = items.filter((it) => isBase || !cell(kind, it.id, country).hidden);
  const firstPaid = onSale.find((it) => priceOf(it) > 0);

  return (
    <div className="cp">
      <header className="cp-top">
        <h1>Country Pricing</h1>
        <p>Set a different price for each country. A country without its own price uses the UAE price, converted to its currency.</p>
      </header>

      <div className="cp-seg" role="group" aria-label="What to price">
        <button type="button" className={kind === "membership" ? "on" : ""} onClick={() => setKind("membership")}>Membership Plans</button>
        <button type="button" className={kind === "credits" ? "on" : ""} onClick={() => setKind("credits")}>Credit Packs</button>
      </div>

      <div className="cp-countries">
        {added.map((code) => (
          <button type="button" key={code} className={`cp-cty${code === country ? " on" : ""}`} onClick={() => setCountry(code)}>
            <b>{countryName(code)}</b>
            <small>
              {chargeCurrencyFor(code).code} · {code === BASE_COUNTRY ? "Base price" : `${customCount(code)} of ${allItems.length} custom`}
            </small>
          </button>
        ))}
        <div className="cp-add">
          <label htmlFor="cp-add-country">Add a country</label>
          <select
            id="cp-add-country"
            value=""
            onChange={(e) => {
              if (!e.target.value) return;
              setAdded((a) => [...a, e.target.value]);
              setCountry(e.target.value);
            }}
          >
            <option value="">Choose…</option>
            {rest.map((c) => (
              <option key={c.code} value={c.code}>{c.label}</option>
            ))}
          </select>
        </div>
      </div>

      <div className="cp-layout">
        <div className="cp-card">
          <div className="cp-head">
            <span className="cp-tile"><Icon name="globe" size={16} /></span>
            <div>
              <h2>{kind === "membership" ? "Membership prices" : "Credit pack prices"} in {countryName(country)}</h2>
              <p>{isBase ? "This is the base price. Countries with no price of their own use it, converted." : `Leave a price empty to use the UAE price, converted to ${cur.code}.`}</p>
            </div>
          </div>
          {!isBase && own.code !== cur.code && (
            <p className="cp-note">
              <Icon name="info" size={13} /> Cards can&apos;t be charged in {own.code}, so this country&apos;s price is set and charged in AED. Customers still see it converted to {own.code}.
            </p>
          )}
          <div className="cp-row cp-th">
            <span>{kind === "membership" ? "Plan" : "Credit pack"}</span>
            <span>UAE price</span>
            <span>Price in {cur.code}</span>
            <span>Status</span>
          </div>
          {items.length === 0 && <p className="cp-empty">Nothing is on sale yet.</p>}
          {items.map((it) => {
            const c = cell(kind, it.id, country);
            const hint = hintFor(it);
            return (
              <div className={`cp-row${c.hidden ? " off" : ""}`} key={it.id}>
                <div className="cp-nm">
                  <b>{it.name}</b>
                  <small>{it.sub}</small>
                </div>
                <div className="cp-base">
                  <span className="cp-lbl">UAE price</span>
                  {fmt(isBase ? baseAmount(it) : round(baseInrNow(kind, it) * aed.perInr, aed), aed)}
                </div>
                <div className="cp-fieldcell">
                  <label className="cp-lbl" htmlFor={`cp-in-${it.id}`}>Price in {cur.code}</label>
                  <div className="cp-field">
                    <span>{cur.code}</span>
                    <input
                      id={`cp-in-${it.id}`}
                      inputMode="decimal"
                      value={c.amount}
                      placeholder={String(auto(it))}
                      disabled={c.hidden}
                      aria-label={`${it.name} price in ${cur.code}`}
                      onChange={(e) => setCell(kind, it.id, country, { amount: e.target.value.replace(/[^0-9.]/g, "") })}
                    />
                  </div>
                  <div className={`cp-hint${hint.warn ? " warn" : ""}`}>{hint.text}</div>
                </div>
                <div className="cp-acts">
                  {c.hidden ? <span className="cp-pill hidden">Hidden</span> : isBase ? <span className="cp-pill own">Base price</span> : c.amount !== "" ? <span className="cp-pill own">Own price</span> : <span className="cp-pill auto">Automatic</span>}
                  {!isBase && c.amount !== "" && !c.hidden && (
                    <button type="button" className="cp-link" onClick={() => setCell(kind, it.id, country, { amount: "" })}>Use automatic</button>
                  )}
                  {!isBase && (
                    <button type="button" className="cp-link" onClick={() => setCell(kind, it.id, country, { hidden: !c.hidden })}>{c.hidden ? "Show here" : "Hide here"}</button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        <aside className="cp-card cp-preview">
          <h3>What a customer in {countryName(country)} sees</h3>
          <p>{kind === "membership" ? "Membership page" : "Wallet, credit packs"}</p>
          {onSale.length === 0 && <div className="cp-empty">Nothing is on sale in this country.</div>}
          {onSale.map((it) => (
            <div className="cp-pc" key={it.id}>
              <b>{it.name}</b>
              <div className="cp-p">{priceOf(it) === 0 ? "Free" : fmt(priceOf(it), cur)}</div>
              <small>{it.sub}</small>
            </div>
          ))}
          {firstPaid && (
            <div className="cp-charge">
              <span>Card charged for {firstPaid.name}</span>
              <b>{fmt(priceOf(firstPaid), cur)}</b>
            </div>
          )}
        </aside>
      </div>

      <div className="cp-save">
        <div className={`cp-msg${msg ? ` ${msg.tone}` : ""}`} role="status">
          {msg ? msg.text : changeCount ? `${changeCount} unsaved ${changeCount === 1 ? "change" : "changes"}` : "All prices saved"}
        </div>
        <button type="button" className="btn btn-secondary" disabled={!changeCount || pending} onClick={() => { setDraft(saved); setMsg(null); }}>Discard</button>
        <button type="button" className="btn btn-gold" disabled={!changeCount || pending} onClick={save}>{pending ? "Saving…" : "Save prices"}</button>
      </div>
    </div>
  );
}
