"use client";

import { useActionState, useMemo, useState } from "react";
import Link from "next/link";
import type { InvoiceExtraField, InvoiceExtraPlace, InvoiceFormat } from "@brandgills/shared";
import { COUNTRY_OPTIONS, fmtCurrencyLocalized, currencyForCountry } from "@/lib/currency";
import type { AdminActionState } from "@/components/admin/ActionForm";

// Admin → Finance → Invoices → Invoice Settings. One default for all countries,
// then a country can change any setting. The sample invoice on the right shows
// exactly what buyers in the selected country get.

type Saved = { format: InvoiceFormat; countries: Record<string, Partial<InvoiceFormat>> };
type Key = keyof InvoiceFormat;

const PLACES: { value: InvoiceExtraPlace; label: string }[] = [
  { value: "company", label: "Under company details" },
  { value: "details", label: "With invoice details" },
  { value: "bottom", label: "Above the footer note" },
];
const NAME = Object.fromEntries(COUNTRY_OPTIONS.map((c) => [c.code, c.label]));
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

export function InvoiceSettingsForm({
  saved,
  fallback,
  action,
}: {
  saved: Saved;
  /** Admin → Settings → Billing, used when company / address / tax no. are empty. */
  fallback: { company: string; address: string; taxNo: string };
  action: (prev: AdminActionState, fd: FormData) => Promise<AdminActionState>;
}) {
  const [state, formAction, pending] = useActionState<AdminActionState, FormData>(action, undefined);
  const [format, setFormat] = useState<InvoiceFormat>(saved.format);
  const [countries, setCountries] = useState<Record<string, Partial<InvoiceFormat>>>(saved.countries);
  const [added, setAdded] = useState<string[]>(Object.keys(saved.countries));
  const [cty, setCty] = useState<string>("default");
  const [dirty, setDirty] = useState(false);

  const v: InvoiceFormat = cty === "default" ? format : { ...format, ...(countries[cty] ?? {}) };
  const ownCount = (c: string) => Object.keys(countries[c] ?? {}).length;

  function set<K extends Key>(k: K, value: InvoiceFormat[K]) {
    setDirty(true);
    if (cty === "default") {
      setFormat((f) => ({ ...f, [k]: value }));
      return;
    }
    setCountries((all) => {
      const own = { ...(all[cty] ?? {}) };
      if (same(value, format[k])) delete own[k];
      else own[k] = value;
      return { ...all, [cty]: own };
    });
  }
  const setExtras = (list: InvoiceExtraField[]) => set("extras", list);

  const payload = useMemo(() => {
    const clean: Record<string, Partial<InvoiceFormat>> = {};
    for (const c of added) if (Object.keys(countries[c] ?? {}).length) clean[c] = countries[c];
    return JSON.stringify({ format, countries: clean });
  }, [format, countries, added]);

  const rest = COUNTRY_OPTIONS.filter((c) => !added.includes(c.code));

  return (
    <form
      action={formAction}
      className="invset"
      onSubmit={() => setDirty(false)}
    >
      <input type="hidden" name="invoice_json" value={payload} />

      <div className="invset-countries" role="tablist" aria-label="Country">
        {["default", ...added].map((c) => (
          <button key={c} type="button" role="tab" aria-selected={c === cty} className={`invset-cty${c === cty ? " on" : ""}`} onClick={() => setCty(c)}>
            <b>{c === "default" ? "All countries" : NAME[c] ?? c}</b>
            <small>{c === "default" ? "Used unless a country changes it" : ownCount(c) ? `${ownCount(c)} change${ownCount(c) === 1 ? "" : "s"}` : "Same as all countries"}</small>
          </button>
        ))}
        {rest.length > 0 && (
          <div className="invset-addc">
            <label htmlFor="invset-add">Add a country</label>
            <select
              id="invset-add"
              value=""
              onChange={(e) => {
                const c = e.target.value;
                if (!c) return;
                setAdded((a) => [...a, c]);
                setCty(c);
              }}
            >
              <option value="">Choose…</option>
              {rest.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      <div className="invset-layout">
        <div className="invset-card">
          {cty !== "default" && (
            <div className="invset-same">
              <span>{ownCount(cty) ? `${ownCount(cty)} setting${ownCount(cty) === 1 ? "" : "s"} changed for ${NAME[cty] ?? cty}.` : `${NAME[cty] ?? cty} uses the same settings as all countries.`}</span>
              {ownCount(cty) > 0 ? (
                <button
                  type="button"
                  className="invset-link"
                  onClick={() => {
                    setDirty(true);
                    setCountries((all) => ({ ...all, [cty]: {} }));
                  }}
                >
                  Use default
                </button>
              ) : (
                <button
                  type="button"
                  className="invset-link danger"
                  onClick={() => {
                    setAdded((a) => a.filter((x) => x !== cty));
                    setCountries((all) => {
                      const next = { ...all };
                      delete next[cty];
                      return next;
                    });
                    setCty("default");
                  }}
                >
                  Remove country
                </button>
              )}
            </div>
          )}

          <section className="invset-sec">
            <h4>Your company</h4>
            <div className="field">
              <label htmlFor="inv-company">Registered company name</label>
              <input id="inv-company" value={v.company} placeholder={fallback.company} onChange={(e) => set("company", e.target.value)} />
              <small>Empty uses the name in Settings → Billing ({fallback.company}).</small>
            </div>
            <div className="field">
              <label htmlFor="inv-address">Registered address</label>
              <textarea id="inv-address" rows={3} value={v.address} placeholder={fallback.address || "Building, street, city, country"} onChange={(e) => set("address", e.target.value)} />
              {!v.address && !fallback.address && <small className="warn">Not added yet. Invoices should show the registered address.</small>}
            </div>
            <div className="field">
              <label htmlFor="inv-email">Invoice e-mail</label>
              <input id="inv-email" type="email" value={v.email} onChange={(e) => set("email", e.target.value)} />
            </div>
            <label className="adm-toggle-row">
              <input type="checkbox" checked={v.show_logo} onChange={(e) => set("show_logo", e.target.checked)} />
              <div>
                <b>Show our logo</b>
                <span>The BrandGills AI logo at the top of the invoice.</span>
              </div>
            </label>
          </section>

          <section className="invset-sec">
            <h4>Tax</h4>
            <label className="adm-toggle-row">
              <input type="checkbox" checked={v.tax_on} onChange={(e) => set("tax_on", e.target.checked)} />
              <div>
                <b>Charge tax</b>
                <span>Off: no tax lines, and the status line below is printed.</span>
              </div>
            </label>
            {v.tax_on ? (
              <>
                <div className="invset-two">
                  <div className="field">
                    <label htmlFor="inv-taxname">Tax name</label>
                    <input id="inv-taxname" value={v.tax_name} onChange={(e) => set("tax_name", e.target.value)} />
                  </div>
                  <div className="field">
                    <label htmlFor="inv-taxpct">Rate %</label>
                    <input id="inv-taxpct" type="number" min={0} max={50} step="0.01" value={v.tax_pct} onChange={(e) => set("tax_pct", Number(e.target.value) || 0)} />
                  </div>
                </div>
                <div className="field">
                  <label htmlFor="inv-taxno">Tax registration no.</label>
                  <input id="inv-taxno" value={v.tax_no} placeholder={fallback.taxNo} onChange={(e) => set("tax_no", e.target.value)} />
                </div>
                <small className="invset-hint">Prices already include this tax; the invoice shows the split.</small>
              </>
            ) : (
              <div className="field">
                <label htmlFor="inv-status">Status line on the invoice</label>
                <input id="inv-status" value={v.status_line} onChange={(e) => set("status_line", e.target.value)} />
              </div>
            )}
          </section>

          <section className="invset-sec">
            <h4>Invoice format</h4>
            <div className="field">
              <label htmlFor="inv-title">Document title</label>
              <input id="inv-title" value={v.title} onChange={(e) => set("title", e.target.value)} />
              <small>&ldquo;Tax Invoice&rdquo; should only be used where you are tax registered.</small>
            </div>
            <label className="adm-toggle-row">
              <input type="checkbox" checked={v.show_discount} onChange={(e) => set("show_discount", e.target.checked)} />
              <div>
                <b>Show discount lines</b>
                <span>Plan price, then the coupon or upgrade credit that came off it.</span>
              </div>
            </label>
            <label className="adm-toggle-row">
              <input type="checkbox" checked={v.show_fee} onChange={(e) => set("show_fee", e.target.checked)} />
              <div>
                <b>Show platform fee line</b>
                <span>On payment receipts that include a processing fee.</span>
              </div>
            </label>
            <div className="field">
              <label htmlFor="inv-footer">Footer note</label>
              <input id="inv-footer" value={v.footer} onChange={(e) => set("footer", e.target.value)} />
            </div>
          </section>

          <section className="invset-sec">
            <h4>Extra fields</h4>
            {v.extras.length === 0 && <p className="invset-none">Add anything else the invoice needs, like a trade licence number or a legal line for one country.</p>}
            {v.extras.map((x, n) => (
              <div className="invset-xf" key={n}>
                <div className="field">
                  <label htmlFor={`inv-xl-${n}`}>Field name</label>
                  <input id={`inv-xl-${n}`} value={x.label} placeholder="e.g. Trade licence no." onChange={(e) => setExtras(v.extras.map((y, i) => (i === n ? { ...y, label: e.target.value } : y)))} />
                </div>
                <div className="field">
                  <label htmlFor={`inv-xv-${n}`}>Value</label>
                  <input id={`inv-xv-${n}`} value={x.value} placeholder="What the invoice should say" onChange={(e) => setExtras(v.extras.map((y, i) => (i === n ? { ...y, value: e.target.value } : y)))} />
                </div>
                <div className="field">
                  <label htmlFor={`inv-xp-${n}`}>Show it</label>
                  <select id={`inv-xp-${n}`} value={x.place} onChange={(e) => setExtras(v.extras.map((y, i) => (i === n ? { ...y, place: e.target.value as InvoiceExtraPlace } : y)))}>
                    {PLACES.map((p) => (
                      <option key={p.value} value={p.value}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="invset-xf-foot">
                  <button type="button" className="invset-link danger" onClick={() => setExtras(v.extras.filter((_, i) => i !== n))}>
                    Remove field
                  </button>
                </div>
              </div>
            ))}
            {v.extras.length < 12 && (
              <button type="button" className="btn btn-secondary invset-add" onClick={() => setExtras([...v.extras, { label: "", value: "", place: "company" }])}>
                + Add a field
              </button>
            )}
          </section>
        </div>

        <div className="invset-paper-scroll">
          <Preview v={v} country={cty === "default" ? null : cty} fallback={fallback} />
        </div>
      </div>

      <div className="adm-form-actions">
        <div className="adm-form-status">
          {state?.error && <span className="admin-form-msg error">{state.error}</span>}
          {!state?.error && dirty && <span className="admin-form-msg">Unsaved changes</span>}
          {!dirty && state?.success && <span className="admin-form-msg success">{state.success}</span>}
        </div>
        <Link href="/admin/invoices" className="btn btn-secondary">
          Cancel
        </Link>
        <button type="submit" className="btn btn-gold" disabled={pending}>
          {pending ? "Saving…" : "Save settings"}
        </button>
      </div>
    </form>
  );
}

/** A sample membership invoice laid out like the real one. */
function Preview({ v, country, fallback }: { v: InvoiceFormat; country: string | null; fallback: { company: string; address: string; taxNo: string } }) {
  const where = country ?? "AE";
  const money = (inr: number) => fmtCurrencyLocalized(inr, where);
  const price = 2400;
  const coupon = 240;
  const total = price - coupon;
  const pct = v.tax_on ? Number(v.tax_pct) || 0 : 0;
  const tax = pct > 0 ? total - total / (1 + pct / 100) : 0;
  const xs = (p: InvoiceExtraPlace) => v.extras.filter((x) => x.place === p && (x.label.trim() || x.value.trim()));
  const company = v.company || fallback.company;
  const address = v.address || fallback.address;
  const taxNo = v.tax_no || fallback.taxNo;
  return (
    <article className="invset-paper" aria-label="Sample invoice">
      <div className="invset-band" />
      <div className="invset-top">
        <div className="invset-seller">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {v.show_logo && <img src="/brand/logo-dark-text.png" alt="BrandGills AI" />}
          <b>{company}</b>
          {address ? <div>{address}</div> : <div className="missing">Registered address needed</div>}
          {v.email && <div>{v.email}</div>}
          {v.tax_on && taxNo && (
            <div>
              {v.tax_name} no. {taxNo}
            </div>
          )}
          {xs("company").map((x, n) => (
            <div key={n}>
              {x.label ? `${x.label}: ` : ""}
              {x.value}
            </div>
          ))}
        </div>
        <div className="invset-ttl">
          <h3>{v.title || "Invoice"}</h3>
          <div># BG-MS-202611-SAMPLE</div>
          <span className="invset-paid">PAID</span>
        </div>
      </div>
      <div className="invset-meta">
        <div>
          <span className="lab">Invoice date</span>
          <b>11 Nov 2026</b>
        </div>
        <div>
          <span className="lab">Payment method</span>
          <b>Paid online</b>
        </div>
        <div>
          <span className="lab">Currency</span>
          <b>{currencyForCountry(where).code}</b>
        </div>
        {xs("details").map((x, n) => (
          <div key={n}>
            <span className="lab">{x.label}</span>
            <b>{x.value}</b>
          </div>
        ))}
      </div>
      <div className="invset-bill">
        <span className="lab">Billed to</span>
        <b>Sample Brand</b>
        {NAME[where] ?? where}
      </div>
      <table>
        <thead>
          <tr>
            <th>Item &amp; description</th>
            <th className="n">Amount</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>
              <b>Growth membership</b>
              <small>Valid for 1 month</small>
            </td>
            <td className="n">{money(v.show_discount ? price : total)}</td>
          </tr>
        </tbody>
      </table>
      <div className="invset-totals">
        {v.show_discount && (
          <>
            <div>
              <span>Plan price</span>
              <span>{money(price)}</span>
            </div>
            <div className="minus">
              <span>Coupon WELCOME10</span>
              <span>− {money(coupon)}</span>
            </div>
          </>
        )}
        {pct > 0 && (
          <div>
            <span>
              Includes {v.tax_name} ({pct}%)
            </span>
            <span>{money(tax)}</span>
          </div>
        )}
        <div className="grand">
          <span>Total paid</span>
          <span>{money(total)}</span>
        </div>
      </div>
      {!v.tax_on && v.status_line && <div className="invset-status">{v.status_line}</div>}
      {xs("bottom").map((x, n) => (
        <div className="invset-xbottom" key={n}>
          {x.label && <b>{x.label}: </b>}
          {x.value}
        </div>
      ))}
      {v.footer && <div className="invset-foot">{v.footer}</div>}
    </article>
  );
}
