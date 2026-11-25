"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/icons/Icon";
import { COUNTRY_OPTIONS, MIN_CHARGE_INR, chargeCurrencyFor, currencyForCountry, type CurrencyInfo } from "@/lib/currency";
import type { CountryPriceRow, PriceItemType } from "@/lib/country-pricing";
import { saveCountryPrices, type BasePriceChange, type CountryPriceChange } from "@/app/admin/pricing/countries/actions";

export type PriceAudience = "creator" | "brand" | "agency" | "all";

export interface PriceItem {
  id: string;
  name: string;
  sub: string;
  /** The base (UAE) price, stored in INR. */
  inr: number;
  /** Who can buy it. "all" shows under every account type. */
  audience: PriceAudience;
  /** A plan for a mix of accounts (e.g. Brand + Agency): the kinds it covers, and how to name them. */
  kinds?: PriceAudience[];
  who?: string;
}

const BASE_COUNTRY = "AE";
const AUDIENCES: { key: PriceAudience; label: string; icon?: "users" | "building" | "collab" }[] = [
  { key: "all", label: "All" },
  { key: "creator", label: "Creators", icon: "users" },
  { key: "brand", label: "Brands", icon: "building" },
  { key: "agency", label: "Agencies", icon: "collab" },
];
const WHO: Record<PriceAudience, string> = { creator: "Creators", brand: "Brands", agency: "Agencies", all: "Everyone" };

type Draft = Record<string, { amount: string; hidden: boolean }>;
const keyOf = (type: PriceItemType, id: string, country: string) => `${type}|${id}|${country}`;

const round = (n: number, c: CurrencyInfo) => {
  const f = 10 ** c.decimals;
  return Math.round(n * f) / f;
};
const fmt = (n: number, c: CurrencyInfo) => `${c.symbol}${n.toLocaleString(c.locale, { minimumFractionDigits: c.decimals, maximumFractionDigits: c.decimals })}`;
const countryName = (code: string) => COUNTRY_OPTIONS.find((c) => c.code === code)?.label ?? code;
const byName = (a: string, b: string) => countryName(a).localeCompare(countryName(b));

export function CountryPricing({
  plans,
  packs,
  rows,
  countries,
  customerCountries = [],
}: {
  plans: PriceItem[];
  packs: PriceItem[];
  rows: CountryPriceRow[];
  /** Countries that already have prices of their own. */
  countries: string[];
  /** Where customers are: offered first in "Add a country". */
  customerCountries?: string[];
}) {
  const router = useRouter();
  const [kind, setKind] = useState<PriceItemType>("membership");
  const [audience, setAudience] = useState<PriceAudience>("all");
  const [initialAdded] = useState<string[]>(() => [BASE_COUNTRY, ...Array.from(new Set(countries)).filter((c) => c !== BASE_COUNTRY && COUNTRY_OPTIONS.some((o) => o.code === c)).sort(byName)]);
  const [added, setAdded] = useState<string[]>(initialAdded);
  const [country, setCountry] = useState(() => initialAdded[1] ?? BASE_COUNTRY);
  const [msg, setMsg] = useState<{ tone: "ok" | "err"; text: string } | null>(null);
  const [pending, start] = useTransition();
  // "Add a country" dropdown and the "Remove …?" check.
  const [ddOpen, setDdOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [hl, setHl] = useState(0);
  const [confirmFor, setConfirmFor] = useState<string | null>(null);
  const ddRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!ddOpen && !confirmFor) return;
    const onDown = (e: MouseEvent) => {
      const t = e.target as HTMLElement;
      if (ddOpen && ddRef.current && !ddRef.current.contains(t)) setDdOpen(false);
      if (confirmFor && !t.closest(".cp-confirm") && !t.closest(".cp-rm")) setConfirmFor(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setDdOpen(false);
      setConfirmFor(null);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [ddOpen, confirmFor]);
  useEffect(() => {
    if (ddOpen) searchRef.current?.focus();
  }, [ddOpen]);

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
  const kindItems = kind === "membership" ? plans : packs;
  const covers = (it: PriceItem, key: PriceAudience) => it.audience === key || (it.kinds ? it.kinds.includes(key) : it.audience === "all");
  const fits = (it: PriceItem) => audience === "all" || covers(it, audience);
  const items = kindItems.filter(fits);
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

  const customCount = (code: string) => allItems.filter((it) => cell(it.type, it.id, code).amount !== "").length;
  const ownCount = (code: string) => allItems.filter((it) => cell(it.type, it.id, code).amount !== "" || cell(it.type, it.id, code).hidden).length;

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

  function addCountry(code: string) {
    setAdded((a) => (a.includes(code) ? a : [...a, code]));
    setCountry(code);
    setDdOpen(false);
    setQuery("");
    setHl(0);
  }

  /** Takes a country off the list: its own prices and hidden plans go when the admin saves. */
  function removeCountry(code: string) {
    setMsg(null);
    setDraft((d) => {
      const next = { ...d };
      for (const it of allItems) {
        const k = keyOf(it.type, it.id, code);
        if (next[k]) next[k] = { amount: "", hidden: false };
      }
      return next;
    });
    setAdded((a) => a.filter((c) => c !== code));
    if (country === code) setCountry(BASE_COUNTRY);
    setConfirmFor(null);
  }

  // "Add a country": search, customers' countries first, already listed ones at the end.
  const q = query.trim().toLowerCase();
  const matches = COUNTRY_OPTIONS.filter((c) => !q || c.label.toLowerCase().includes(q) || c.code.toLowerCase() === q || chargeCurrencyFor(c.code).code.toLowerCase().includes(q) || currencyForCountry(c.code).code.toLowerCase().includes(q));
  const customerSet = new Set(customerCountries);
  const freeCustomers = matches.filter((c) => !added.includes(c.code) && customerSet.has(c.code));
  const freeOthers = matches.filter((c) => !added.includes(c.code) && !customerSet.has(c.code));
  const free = [...freeCustomers, ...freeOthers];
  const listed = matches.filter((c) => added.includes(c.code));
  const hlCode = free[Math.min(hl, free.length - 1)]?.code;

  const counts = (key: PriceAudience) => (key === "all" ? kindItems.length : kindItems.filter((it) => covers(it, key)).length);
  const onSale = items.filter((it) => isBase || !cell(kind, it.id, country).hidden);
  const firstPaid = onSale.find((it) => priceOf(it) > 0);
  const whoLabel = audience === "all" ? "" : ` · ${WHO[audience]}`;

  const option = (c: { code: string; label: string }, disabled = false) => (
    <button
      type="button"
      key={c.code}
      role="option"
      aria-selected={c.code === hlCode}
      className={`cp-dd-opt${!disabled && c.code === hlCode ? " hl" : ""}`}
      disabled={disabled}
      onClick={() => addCountry(c.code)}
      onMouseEnter={() => !disabled && setHl(free.findIndex((f) => f.code === c.code))}
    >
      <span className="cp-dd-cc">{c.code}</span>
      <b>{c.label}</b>
      <span className="cp-dd-cur">{disabled ? "Added" : chargeCurrencyFor(c.code).code}</span>
    </button>
  );

  return (
    <div className="cp">
      <header className="cp-top">
        <h1>Country Pricing</h1>
        <p>Set a different price for each country. A country without its own price uses the UAE price, converted to its currency.</p>
      </header>

      <div className="cp-bars">
        <div className="cp-seg" role="group" aria-label="What to price">
          <button type="button" className={kind === "membership" ? "on" : ""} onClick={() => setKind("membership")}>Membership Plans</button>
          <button type="button" className={kind === "credits" ? "on" : ""} onClick={() => setKind("credits")}>Credit Packs</button>
        </div>
        <div className="cp-seg" role="group" aria-label="Account type">
          {AUDIENCES.map((a) => (
            <button type="button" key={a.key} className={audience === a.key ? "on" : ""} onClick={() => setAudience(a.key)}>
              {a.icon && <Icon name={a.icon} size={14} />}
              {a.label}
              <em>{counts(a.key)}</em>
            </button>
          ))}
        </div>
      </div>

      <div className="cp-countries">
        {added.map((code) => {
          const isB = code === BASE_COUNTRY;
          const n = ownCount(code);
          return (
            <div key={code} className="cp-cty-wrap">
              <button type="button" className={`cp-cty${code === country ? " on" : ""}${isB ? " base" : ""}`} onClick={() => setCountry(code)}>
                <b>{countryName(code)}</b>
                <small>
                  {chargeCurrencyFor(code).code} · {isB ? "Base price" : `${customCount(code)} of ${allItems.length} custom`}
                </small>
              </button>
              {!isB && (
                <button
                  type="button"
                  className={`cp-rm${code === country ? " on" : ""}`}
                  aria-label={`Remove ${countryName(code)}`}
                  title="Remove country"
                  onClick={() => setConfirmFor((c) => (c === code ? null : code))}
                >
                  <Icon name="close" size={12} />
                </button>
              )}
              {confirmFor === code && (
                <div className="cp-confirm" role="dialog" aria-label={`Remove ${countryName(code)}?`}>
                  <b>Remove {countryName(code)}?</b>
                  <p>
                    {n ? `Its ${n} saved price setting${n === 1 ? "" : "s"} will be cleared. ` : ""}
                    Customers in {countryName(code)} go back to the UAE price, converted to {currencyForCountry(code).code}. {n ? "Press Save prices to finish. " : ""}You can add it again any time.
                  </p>
                  <div className="cp-confirm-acts">
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => setConfirmFor(null)}>Cancel</button>
                    <button type="button" className="btn btn-sm cp-danger" onClick={() => removeCountry(code)}>Remove</button>
                  </div>
                </div>
              )}
            </div>
          );
        })}

        <div className={`cp-dd${ddOpen ? " open" : ""}`} ref={ddRef}>
          <button type="button" className="cp-dd-btn" aria-haspopup="listbox" aria-expanded={ddOpen} onClick={() => { setDdOpen((o) => !o); setQuery(""); setHl(0); }}>
            <span className="cp-dd-plus"><Icon name="plus" size={14} /></span>
            <span>
              <b>Add a country</b>
              <small>Set its own prices</small>
            </span>
            <Icon name="chevronDown" size={14} className="cp-dd-chev" />
          </button>
          {ddOpen && (
            <div className="cp-dd-pop">
              <div className="cp-dd-search">
                <Icon name="search" size={14} />
                <input
                  ref={searchRef}
                  value={query}
                  placeholder="Search country or currency"
                  autoComplete="off"
                  aria-label="Search country or currency"
                  onChange={(e) => { setQuery(e.target.value); setHl(0); }}
                  onKeyDown={(e) => {
                    if (e.key === "ArrowDown") { e.preventDefault(); setHl((h) => Math.min(h + 1, free.length - 1)); }
                    else if (e.key === "ArrowUp") { e.preventDefault(); setHl((h) => Math.max(h - 1, 0)); }
                    else if (e.key === "Enter" && hlCode) { e.preventDefault(); addCountry(hlCode); }
                  }}
                />
              </div>
              <div className="cp-dd-list" role="listbox" aria-label="Countries">
                {!free.length && <div className="cp-dd-empty">No country matches “{query}”</div>}
                {!!freeCustomers.length && <div className="cp-dd-group">Where your customers are</div>}
                {freeCustomers.map((c) => option(c))}
                {!!freeOthers.length && <div className="cp-dd-group">{freeCustomers.length ? "All countries" : "Countries"}</div>}
                {freeOthers.map((c) => option(c))}
                {!!listed.length && <div className="cp-dd-group">Already added</div>}
                {listed.map((c) => option(c, true))}
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="cp-layout">
        <div className="cp-card">
          <div className="cp-head">
            <span className="cp-tile"><Icon name="globe" size={16} /></span>
            <div>
              <h2>{kind === "membership" ? "Membership prices" : "Credit pack prices"} in {countryName(country)}{whoLabel}</h2>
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
          {items.length === 0 && (
            <p className="cp-empty">
              {kindItems.length ? `No ${kind === "membership" ? "plans" : "credit packs"} for ${WHO[audience].toLowerCase()} yet.` : "Nothing is on sale yet."}
            </p>
          )}
          {items.map((it) => {
            const c = cell(kind, it.id, country);
            const hint = hintFor(it);
            return (
              <div className={`cp-row${c.hidden ? " off" : ""}`} key={it.id}>
                <div className="cp-nm">
                  <b>
                    {it.name}
                    <span className="cp-aud">{it.who ?? WHO[it.audience]}</span>
                  </b>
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
          <p>
            {kind === "membership" ? "Membership page" : "Wallet, credit packs"}
            {whoLabel}
          </p>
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
        <button
          type="button"
          className="btn btn-secondary"
          disabled={!changeCount || pending}
          onClick={() => {
            setDraft(saved);
            setAdded(initialAdded);
            if (!initialAdded.includes(country)) setCountry(initialAdded[1] ?? BASE_COUNTRY);
            setMsg(null);
          }}
        >
          Discard
        </button>
        <button type="button" className="btn btn-gold" disabled={!changeCount || pending} onClick={save}>{pending ? "Saving…" : "Save prices"}</button>
      </div>
    </div>
  );
}
