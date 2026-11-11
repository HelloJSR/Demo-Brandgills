import { formatIbanGroups } from "@/lib/bank-account";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Icon } from "@/components/icons/Icon";
import { PrintButton } from "@/components/wallet/PrintButton";
import { DownloadPdfButton, PreviewPdfButton } from "@/components/billing/DownloadPdfButton";
import { getBillingOverview } from "@/lib/billing";
import { taxSplit } from "@/lib/admin/invoices";
import { extrasAt, resolveInvoiceFormat } from "@/lib/invoice-format";
import { getPlatformSettings } from "@/lib/platform-settings";
import { currencyForCountry, fmtCurrencyLocalized, inrToLocal } from "@/lib/currency";
import { fmtDate } from "@/lib/format";
import type { Profile } from "@brandgills/shared";

// One document for any line of the billing history: a tax invoice for what
// BrandGills sells (memberships, credit packs), a receipt for money moving in
// the wallet (top-ups, secured funds, payouts, refunds). A4 paper in the
// website's light colours; downloads as a PDF of exactly this layout and can
// also be printed. Only ever reads the signed-in account's own rows.

const ONES = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];
const below100 = (n: number) => (n < 20 ? ONES[n] : `${TENS[Math.floor(n / 10)]}${n % 10 ? `-${ONES[n % 10]}` : ""}`);
const below1000 = (n: number) => [n >= 100 ? `${ONES[Math.floor(n / 100)]} Hundred` : "", below100(n % 100)].filter(Boolean).join(" ");
function integerWords(n: number): string {
  if (n === 0) return "Zero";
  const parts: string[] = [];
  for (const [size, name] of [
    [1e12, "Trillion"],
    [1e9, "Billion"],
    [1e6, "Million"],
    [1e3, "Thousand"],
  ] as const) {
    if (n >= size) {
      parts.push(`${below1000(Math.floor(n / size))} ${name}`);
      n %= size;
    }
  }
  if (n) parts.push(below1000(n));
  return parts.join(" ");
}
/** 1234.5 + "UAE Dirham" → "One Thousand Two Hundred Thirty-Four UAE Dirham and 50/100 Only" */
function amountInWords(amount: number, currencyName: string, decimals: number): string {
  const whole = Math.floor(amount);
  const frac = decimals > 0 ? Math.round((amount - whole) * 10 ** decimals) : 0;
  return `${integerWords(whole)} ${currencyName}${frac ? ` and ${frac}/${10 ** decimals}` : ""} Only`;
}

function displayName(type: "currency" | "region", code: string | null | undefined): string | null {
  if (!code) return null;
  try {
    return new Intl.DisplayNames(["en"], { type }).of(code) ?? code;
  } catch {
    return code;
  }
}

export async function BillingDocument({ profile, portal, id, autoDownload }: { profile: Profile; portal: "brand" | "creator"; id: string; autoDownload?: boolean }) {
  const [overview, settings] = await Promise.all([getBillingOverview(profile.id), getPlatformSettings()]);
  const row = overview.rows.find((r) => r.id === id);
  if (!row || !row.doc) notFound();

  const { billing, general, branding } = settings;
  const currency = currencyForCountry(profile.country);
  const currencyName = displayName("currency", currency.code) ?? currency.code;
  const money = (inr: number) => fmtCurrencyLocalized(Math.abs(inr), profile.country);
  const numFmt = new Intl.NumberFormat("en-US", { minimumFractionDigits: currency.decimals, maximumFractionDigits: currency.decimals });
  const num = (inr: number) => numFmt.format(inrToLocal(Math.abs(inr), profile.country));

  const platformName = general.platform_name || "BrandGills";
  // Admin → Finance → Invoices → Invoice Settings, for this buyer's country.
  const f = resolveInvoiceFormat(settings, profile.country);
  const seller = f.company;
  const buyer = profile.business_name || profile.full_name || profile.username || "Account holder";
  const country = profile.country && profile.country.length === 2 ? displayName("region", profile.country) : profile.country;
  const accountId = `BG-${profile.id.replace(/-/g, "").slice(0, 8).toUpperCase()}`;
  const taxName = f.tax_name;

  const isInvoice = row.doc.type === "invoice";
  const incoming = row.amountInr >= 0;
  const gross = Math.abs(row.amountInr);
  const withTax = isInvoice && f.effectiveTaxPct > 0;
  const { net, tax } = taxSplit(gross, withTax ? f.effectiveTaxPct : 0);
  const fee = !isInvoice && incoming && row.feeInr ? row.feeInr : 0;
  // Plan price, then what came off it (coupon, upgrade credit), then the total paid.
  const breakdown = isInvoice && f.show_discount ? row.breakdown : undefined;
  const lineAmount = isInvoice ? (breakdown ? breakdown.priceInr : withTax ? net : gross) : gross + fee;
  // Stripe PaymentIntent (pi_…) or, for older payments, Razorpay (pay_…).
  const paymentRef = /\b(?:pi|pay)_[A-Za-z0-9]+/.exec(row.description)?.[0] ?? null;
  const gateway = /stripe/i.test(row.description) ? "Stripe" : /razorpay/i.test(row.description) ? "Razorpay" : null;
  const method = gateway ?? (isInvoice ? "Paid online" : "BrandGills wallet");
  const totalLabel = isInvoice ? "Total" : fee ? "Net received" : incoming ? "Amount received" : "Amount debited";
  const totalLocal = inrToLocal(gross, profile.country);

  return (
    <div className="bd-page">
      <div className="bd-toolbar no-print">
        <Link href={`/${portal}/billing`} className="btn btn-secondary btn-sm">
          <Icon name="chevronLeft" size={13} /> Billing
        </Link>
        <div className="bd-toolbar-actions">
          <PrintButton label="Print" />
          <PreviewPdfButton targetId="bd-doc" />
          <DownloadPdfButton targetId="bd-doc" filename={row.doc.number} auto={autoDownload} />
        </div>
      </div>

      <div className="bdx-scroll">
        <article className="bdx" id="bd-doc">
          <div className="bdx-band" />
          <span className="bdx-watermark" aria-hidden style={row.status.length > 5 ? { fontSize: 104 } : undefined}>
            {row.status}
          </span>

          <header className="bdx-head">
            <div className="bdx-from">
              {f.show_logo && (
              <div className="bdx-logo">
                {branding.logo_url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={branding.logo_url} alt="" crossOrigin="anonymous" style={{ height: 38, borderRadius: 10 }} />
                ) : (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src="/brand/logo-dark-text.png" alt="BrandGills AI" style={{ height: 30, width: "auto" }} />
                )}
                {/* The BrandGills logo already carries the name. */}
                {branding.logo_url && (
                  <span>
                    {platformName}
                    <i>.</i>
                  </span>
                )}
              </div>
              )}
              <b>{seller}</b>
              {f.address && <small style={{ whiteSpace: "pre-line" }}>{f.address}</small>}
              {f.tax_on && f.tax_no && (
                <small>
                  {taxName} no. {f.tax_no}
                </small>
              )}
              {(isInvoice ? f.email : general.support_email) && <small>{isInvoice ? f.email : general.support_email}</small>}
              {extrasAt(f, "company").map((x) => (
                <small key={x.label + x.value}>
                  {x.label ? `${x.label}: ` : ""}
                  {x.value}
                </small>
              ))}
            </div>
            <div className="bdx-title">
              <h1>{isInvoice ? f.title : "Payment Receipt"}</h1>
              <div className="bdx-no">
                <span># {row.doc.number}</span>
              </div>
              <span className="bdx-status">
                <Icon name="check" size={11} /> {row.status}
              </span>
            </div>
          </header>

          <section className="bdx-meta">
            <div>
              <span>{isInvoice ? "Invoice date" : "Receipt date"}</span>
              <b>{fmtDate(row.date)}</b>
            </div>
            <div>
              <span>{isInvoice ? "Paid on" : incoming ? "Credited on" : "Debited on"}</span>
              <b>{fmtDate(row.date)}</b>
            </div>
            <div>
              <span>Payment method</span>
              <b>{method}</b>
            </div>
            <div>
              <span>Currency</span>
              <b>
                {currency.code} · {currencyName}
              </b>
            </div>
            {extrasAt(f, "details").map((x) => (
              <div key={x.label + x.value}>
                <span>{x.label}</span>
                <b>{x.value}</b>
              </div>
            ))}
          </section>

          <section className="bdx-parties">
            <div>
              <span className="bdx-label">{isInvoice ? "Billed to" : incoming ? "Paid to" : "Paid by"}</span>
              <b>{buyer}</b>
              {profile.username && <small>@{profile.username.replace(/^@/, "")}</small>}
              <small>Account {accountId}</small>
              {country && <small>{country}</small>}
            </div>
            <div>
              <span className="bdx-label">Payment details</span>
              <dl>
                <dt>Status</dt>
                <dd className="ok">{row.status}</dd>
                <dt>Method</dt>
                <dd>{method}</dd>
                {paymentRef && (
                  <>
                    <dt>Transaction ID</dt>
                    <dd className="mono">{paymentRef}</dd>
                  </>
                )}
                {!isInvoice && row.invoice && (
                  <>
                    <dt>Fee invoice</dt>
                    <dd className="mono">{row.invoice}</dd>
                  </>
                )}
                <dt>{isInvoice ? "Amount paid" : totalLabel}</dt>
                <dd>{money(gross)}</dd>
              </dl>
            </div>
          </section>

          <table className="bdx-lines">
            <thead>
              <tr>
                <th className="c">#</th>
                <th>Item &amp; description</th>
                <th className="n">Qty</th>
                <th className="n">Rate</th>
                {withTax && <th className="n">{taxName}</th>}
                <th className="n">Amount</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className="c">1</td>
                <td>
                  <b>{row.title}</b>
                  <small>{row.description}</small>
                </td>
                <td className="n">1</td>
                <td className="n">{num(lineAmount)}</td>
                {withTax && <td className="n">{f.effectiveTaxPct}%</td>}
                <td className="n">
                  <b>{num(lineAmount)}</b>
                </td>
              </tr>
            </tbody>
          </table>

          <section className="bdx-sum">
            <div className="bdx-words">
              <span className="bdx-label">Amount in words</span>
              <p>{amountInWords(totalLocal, currencyName, currency.decimals)}</p>
              <span className="bdx-label">Notes</span>
              <p className="bdx-note">
                {isInvoice
                  ? `Paid in full at the time of purchase.${withTax ? ` Prices include ${taxName}.` : ""}`
                  : fee
                    ? `The ${platformName} platform fee was deducted before the amount reached your wallet. Keep this receipt for your records.`
                    : `Recorded in your ${platformName} account for your records.`}
              </p>
            </div>
            <div className="bdx-totals">
              {isInvoice ? (
                <>
                  {breakdown && (
                    <>
                      <div>
                        <span>Plan price</span>
                        <b>{num(breakdown.priceInr)}</b>
                      </div>
                      {breakdown.discounts.map((x) => (
                        <div key={x.label}>
                          <span>{x.label}</span>
                          <b>− {num(x.amountInr)}</b>
                        </div>
                      ))}
                    </>
                  )}
                  {withTax ? (
                    <>
                      <div>
                        <span>Subtotal (excl. {taxName})</span>
                        <b>{num(net)}</b>
                      </div>
                      <div>
                        <span>
                          {taxName} ({f.effectiveTaxPct}%)
                        </span>
                        <b>{num(tax)}</b>
                      </div>
                    </>
                  ) : (
                    !breakdown && (
                      <div>
                        <span>Subtotal</span>
                        <b>{num(gross)}</b>
                      </div>
                    )
                  )}
                </>
              ) : fee && f.show_fee ? (
                <>
                  <div>
                    <span>Gross amount</span>
                    <b>{num(gross + fee)}</b>
                  </div>
                  <div>
                    <span>Platform fee</span>
                    <b>− {num(fee)}</b>
                  </div>
                </>
              ) : null}
              <div className="bdx-total">
                <span>{totalLabel}</span>
                <b>{money(gross)}</b>
              </div>
              {isInvoice && (
                <>
                  <div>
                    <span>Amount paid</span>
                    <b>{num(gross)}</b>
                  </div>
                  <div className="bdx-due">
                    <span>Balance due</span>
                    <b>{money(0)}</b>
                  </div>
                </>
              )}
            </div>
          </section>

          {isInvoice && !f.tax_on && f.status_line && <p className="bdx-taxstatus">{f.status_line}</p>}
          {extrasAt(f, "bottom").length > 0 && (
            <section className="bdx-extras">
              {extrasAt(f, "bottom").map((x) => (
                <span key={x.label + x.value}>
                  {x.label && <b>{x.label}: </b>}
                  {x.value}
                </span>
              ))}
            </section>
          )}

          {isInvoice && billing.bank_iban && (
            <section className="bdx-bank">
              <b>Bank details</b>
              <span>{billing.bank_account_holder}</span>
              <span>
                IBAN {formatIbanGroups(billing.bank_iban)}
                {billing.bank_bic ? ` · BIC ${billing.bank_bic}` : ""}
              </span>
              {(billing.bank_name || billing.bank_address) && <span>{[billing.bank_name, billing.bank_address].filter(Boolean).join(", ")}</span>}
            </section>
          )}

          <footer className="bdx-foot">
            <div className="bdx-sign">
              <span className="bdx-seal">
                <Icon name="shield" size={18} />
              </span>
              <span>
                <b>Digitally issued by {seller}</b>
                <small>This is a computer-generated {isInvoice ? "invoice" : "receipt"} and does not require a signature.</small>
              </span>
            </div>
            <div className="bdx-bottom">
              <span>{isInvoice && f.footer ? f.footer : general.support_email ? `Questions? ${general.support_email}` : `Thank you for using ${platformName}.`}</span>
              <span>brandgills.ai · Account {accountId}</span>
              <span>Page 1 of 1</span>
            </div>
          </footer>
        </article>
      </div>
    </div>
  );
}
