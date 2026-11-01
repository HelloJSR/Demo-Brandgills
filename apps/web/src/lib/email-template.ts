import "server-only";
import { EMAIL_BADGE_CID, EMAIL_LOGO_CID, EMAIL_LOGO_DARK_CID } from "@/lib/email-logo";

// The one look every BrandGills e-mail shares: a dark header with the logo, a
// clear heading (or, for payments, the amount and a "Paid" badge), short
// paragraphs, an optional order summary and details table, one or two
// buttons, a "what next" box, and a dark footer with the company's details.
// Table layout and inline styles, plus a small <style> block that stacks the
// tables on phones — renders the same in Gmail, Outlook and Apple Mail.

export interface EmailContent {
  /** Short line mail apps show after the subject in the inbox. */
  preheader?: string;
  /** Small label above the heading, e.g. "Tax invoice". */
  eyebrow?: string;
  title: string;
  /** Payments: the big amount with a status line and badge, shown instead of the plain heading. */
  hero?: { status: string; amount: string; badge?: string };
  /** Paragraphs; blank lines in a string also start a new paragraph. */
  body: string[];
  /** Line items and totals, like the invoice. */
  summary?: { items: { label: string; sub?: string; value: string }[]; totals: { label: string; value: string; strong?: boolean }[] };
  /** Label / value rows in a light table (references, dates…). */
  details?: { label: string; value: string }[];
  cta?: { label: string; url: string };
  secondaryCta?: { label: string; url: string };
  /** "What next" box under the buttons. */
  next?: { title: string; text?: string; links?: { label: string; url: string }[] };
  footer: { company: string; address?: string; taxId?: string; supportEmail: string; preferencesUrl?: string; note?: string; finePrint?: string };
  /**
   * Payments: the invoice layout instead of the standard one — a white page with the
   * logo centred, a large greeting (body[0]) and short message (rest of body; **bold**
   * allowed), then a "Your Invoice" card with the details grid, line items and totals.
   */
  invoice?: InvoiceBlock;
  /** The blue Verified badge with a small label (and line) beside it, shown instead of the eyebrow. */
  badge?: { label: string; sub?: string };
  /** A short bulleted list under the message, with an optional small heading. */
  bullets?: { heading?: string; items: string[] };
}

export interface InvoiceBlock {
  heading: string;
  number: string;
  badge?: string;
  /** Label / value pairs, laid out two per row. */
  fields: { label: string; value: string; sub?: string }[];
  items: { label: string; sub?: string; value: string }[];
  totals: { label: string; value: string; strong?: boolean }[];
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const paragraphs = (body: string[]) =>
  body
    .flatMap((b) => b.split(/\n{2,}/))
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => `<p style="margin:0 0 16px;font-size:15px;line-height:24px;color:#3d3d3d;">${esc(p).replace(/\n/g, "<br>")}</p>`)
    .join("");

/**
 * The address e-mail links point to: EMAIL_LINK_BASE, else the app's public
 * address (NEXT_PUBLIC_SITE_URL / NEXT_PUBLIC_APP_URL), else the app itself at
 * https://app.brandgills.ai. Never localhost, plain http or a bare IP — mail apps
 * treat links like that as phishing — and never the marketing site
 * (brandgills.ai / www.brandgills.ai, WordPress), which has none of the app's
 * pages: a "View your profile" button there lands on its 404.
 */
export const APP_URL = "https://app.brandgills.ai";
export function siteUrl(): string {
  const candidates = [process.env.EMAIL_LINK_BASE, process.env.NEXT_PUBLIC_SITE_URL, process.env.NEXT_PUBLIC_APP_URL];
  const usable = candidates.find(
    (u) => !!u && /^https:\/\//.test(u) && !/localhost|127\.0\.0\.1|\/\/\d+\.\d+\.\d+\.\d+/.test(u) && !/^https:\/\/(www\.)?brandgills\.ai\/?$/i.test(u.trim()),
  );
  return (usable ?? APP_URL).replace(/\/$/, "");
}

const FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
const GOLD = "#c9a24b";

const button = (b: { label: string; url: string }, primary: boolean) =>
  `<td class="bg-btn" style="padding:0 10px 10px 0;"><table role="presentation" cellpadding="0" cellspacing="0"><tr><td style="border-radius:8px;${primary ? `background:${GOLD};` : "background:#ffffff;border:1px solid #d9d2c3;"}">
    <a href="${esc(b.url)}" style="display:inline-block;padding:${primary ? "13px 24px" : "12px 22px"};font-family:${FONT};font-size:14px;font-weight:600;color:#111111;text-decoration:none;border-radius:8px;">${esc(b.label)}</a>
  </td></tr></table></td>`;

export function renderEmail(c: EmailContent): string {
  if (c.invoice) return renderInvoiceEmail(c, c.invoice);
  const site = siteUrl();
  const rowBorder = (i: number) => (i ? "border-top:1px solid #efe9de;" : "");

  const badgeRow = c.badge
    ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 18px;"><tr>
        <td valign="middle" style="padding-right:14px;"><img src="cid:${EMAIL_BADGE_CID}" alt="Verified" width="56" height="56" style="display:block;width:56px;height:56px;border:0;"></td>
        <td valign="middle"><p style="margin:0 0 3px;font-size:11px;letter-spacing:1.4px;text-transform:uppercase;font-weight:700;color:#a8842f;">${esc(c.badge.label)}</p>${c.badge.sub ? `<p style="margin:0;font-size:12.5px;color:#6f685d;">${esc(c.badge.sub)}</p>` : ""}</td>
      </tr></table>`
    : "";
  const bullets = c.bullets?.items.length
    ? `${c.bullets.heading ? `<p style="margin:6px 0 12px;font-size:11px;letter-spacing:1.2px;text-transform:uppercase;font-weight:700;color:#9a8f7c;">${esc(c.bullets.heading)}</p>` : ""}<table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 16px;">${c.bullets.items
        .map((t) => `<tr><td valign="top" style="padding:0 10px 12px 0;width:12px;font-size:18px;line-height:21px;color:${GOLD};">&bull;</td><td style="padding:0 0 12px;font-size:14px;line-height:21px;color:#3f3a31;">${esc(t).split("**").map((part, i) => (i % 2 ? `<strong>${part}</strong>` : part)).join("")}</td></tr>`)
        .join("")}</table>`
    : "";

  const hero = c.hero
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 22px;">
        <tr><td>
          <p style="margin:0 0 6px;font-size:14px;font-weight:600;color:#1f7a52;">&#10003;&nbsp; ${esc(c.hero.status)}</p>
          <p style="margin:0;font-size:34px;line-height:40px;font-weight:800;color:#111111;letter-spacing:-0.5px;">${esc(c.hero.amount)}${
            c.hero.badge
              ? ` <span style="display:inline-block;vertical-align:middle;margin-left:8px;padding:4px 10px;line-height:14px;border-radius:999px;background:#e6f4ec;color:#1f7a52;font-size:11px;font-weight:700;letter-spacing:1px;">${esc(c.hero.badge)}</span>`
              : ""
          }</p>
        </td></tr>
      </table>`
    : `<h1 style="margin:0 0 18px;font-size:${c.badge ? "24px" : "22px"};line-height:${c.badge ? "32px" : "30px"};font-weight:700;color:#111111;">${esc(c.title)}</h1>`;

  const summary = c.summary
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:6px 0 20px;">
        <tr><td style="padding:0 0 8px;font-size:11px;letter-spacing:1.2px;text-transform:uppercase;font-weight:700;color:#9a8f7c;">Order summary</td></tr>
        ${c.summary.items
          .map(
            (it) => `<tr><td style="padding:12px 0;border-top:1px solid #efe9de;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
                <td style="font-size:15px;font-weight:600;color:#111111;">${esc(it.label)}${it.sub ? `<br><span style="font-size:13px;font-weight:400;color:#8a847a;">${esc(it.sub)}</span>` : ""}</td>
                <td align="right" style="font-size:15px;font-weight:600;color:#111111;white-space:nowrap;vertical-align:top;">${esc(it.value)}</td>
              </tr></table>
            </td></tr>`,
          )
          .join("")}
        <tr><td style="padding:10px 0 0;border-top:1px solid #efe9de;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
            ${c.summary.totals
              .map(
                (t, i) => `<tr>
                  <td style="padding:${t.strong && i ? "10px 0 0" : "4px 0"};font-size:${t.strong ? "16px" : "14px"};font-weight:${t.strong ? 700 : 400};color:${t.strong ? "#111111" : "#6f685d"};${t.strong && i ? "border-top:1px solid #efe9de;" : ""}">${esc(t.label)}</td>
                  <td align="right" style="padding:${t.strong && i ? "10px 0 0" : "4px 0"};font-size:${t.strong ? "16px" : "14px"};font-weight:${t.strong ? 700 : 500};color:#111111;white-space:nowrap;${t.strong && i ? "border-top:1px solid #efe9de;" : ""}">${esc(t.value)}</td>
                </tr>`,
              )
              .join("")}
          </table>
        </td></tr>
      </table>`
    : "";

  const details = c.details?.length
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:4px 0 24px;background:#faf8f4;border:1px solid #efe9de;border-radius:10px;border-collapse:separate;">
        ${c.details
          .map(
            (d, i) => `<tr class="bg-row">
              <td class="bg-cell" style="padding:11px 16px;font-size:13px;color:#8a847a;${rowBorder(i)}">${esc(d.label)}</td>
              <td class="bg-cell bg-val" align="right" style="padding:11px 16px;font-size:13px;font-weight:600;color:#1a1a1a;word-break:break-all;${rowBorder(i)}">${esc(d.value)}</td>
            </tr>`,
          )
          .join("")}
      </table>`
    : "";

  const buttons =
    c.cta || c.secondaryCta
      ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:4px 0 6px;"><tr>${c.cta ? button(c.cta, true) : ""}${c.secondaryCta ? button(c.secondaryCta, false) : ""}</tr></table>`
      : "";

  const next = c.next
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:22px 0 0;background:#fbf7ee;border-left:3px solid ${GOLD};border-radius:6px;">
        <tr><td style="padding:16px 18px;">
          <p style="margin:0 0 ${c.next.text || c.next.links?.length ? "6px" : "0"};font-size:14px;font-weight:700;color:#111111;">${esc(c.next.title)}</p>
          ${c.next.text ? `<p style="margin:0 0 ${c.next.links?.length ? "10px" : "0"};font-size:14px;line-height:21px;color:#5c574f;">${esc(c.next.text)}</p>` : ""}
          ${c.next.links?.length ? `<p style="margin:0;font-size:14px;line-height:22px;">${c.next.links.map((l) => `<a href="${esc(l.url)}" style="color:#9a7a2c;font-weight:600;text-decoration:none;">${esc(l.label)} &rarr;</a>`).join("&nbsp;&nbsp;&nbsp;")}</p>` : ""}
        </td></tr>
      </table>`
    : "";

  const f = c.footer;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light only">
<meta name="supported-color-schemes" content="light">
<title>${esc(c.title)}</title>
<style>
  @media only screen and (max-width:600px) {
    .bg-pad { padding:26px 20px 22px !important; }
    .bg-row, .bg-cell { display:block !important; width:100% !important; box-sizing:border-box !important; text-align:left !important; }
    .bg-val { padding-top:0 !important; border-top:0 !important; }
    .bg-btn { display:block !important; padding:0 0 10px 0 !important; }
  }
</style>
</head>
<body style="margin:0;padding:0;background:#f1eee8;">
<span style="display:none!important;visibility:hidden;opacity:0;height:0;width:0;overflow:hidden;mso-hide:all;">${esc(c.preheader ?? c.body[0] ?? "")}</span>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f1eee8;">
  <tr><td align="center" style="padding:28px 12px;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;font-family:${FONT};">
      <tr><td style="background:#0b0b0c;border-radius:12px 12px 0 0;padding:22px 32px;border-bottom:3px solid ${GOLD};">
        <a href="${esc(site)}" style="text-decoration:none;"><img src="cid:${EMAIL_LOGO_CID}" alt="BrandGills AI" width="178" height="29" style="display:block;height:29px;width:178px;border:0;"></a>
      </td></tr>
      <tr><td class="bg-pad" style="background:#ffffff;padding:34px 36px 28px;">
        ${badgeRow || (c.eyebrow ? `<p style="margin:0 0 12px;font-size:11px;letter-spacing:1.4px;text-transform:uppercase;font-weight:700;color:#a8842f;">${esc(c.eyebrow)}</p>` : "")}
        ${hero}
        ${paragraphs(c.body)}
        ${bullets}
        ${summary}
        ${details}
        ${buttons}
        ${next}
      </td></tr>
      <tr><td style="background:#16161a;border-radius:0 0 12px 12px;padding:22px 32px;font-size:12px;line-height:19px;color:#a29c90;">
        <p style="margin:0 0 6px;"><strong style="color:#f1ece2;">${esc(f.company)}</strong>${f.address ? `<br>${esc(f.address).replace(/\n/g, "<br>")}` : ""}${f.taxId ? `<br>TRN ${esc(f.taxId)}` : ""}</p>
        <p style="margin:0 0 6px;">Questions? Write to <a href="mailto:${esc(f.supportEmail)}" style="color:${GOLD};text-decoration:none;">${esc(f.supportEmail)}</a></p>
        ${f.finePrint ? `<p style="margin:0 0 6px;">${esc(f.finePrint)}</p>` : ""}
        ${f.note ? `<p style="margin:10px 0 0;padding-top:10px;border-top:1px solid #2a2a30;color:#857f74;">${esc(f.note)}${f.preferencesUrl ? ` <a href="${esc(f.preferencesUrl)}" style="color:#a29c90;">Choose which e-mails you get</a>.` : ""}</p>` : ""}
      </td></tr>
    </table>
  </td></tr>
</table>
</body>
</html>`;
}

const INK = "#111827";
const SOFT = "#6b7280";
const FAINT = "#9ca3af";
const HAIR = "#eceef2";
/** Escaped text with **bold** spans. */
const rich = (s: string) => esc(s).replace(/\*\*(.+?)\*\*/g, `<strong style="color:${INK};font-weight:600;">$1</strong>`);

function renderInvoiceEmail(c: EmailContent, inv: InvoiceBlock): string {
  const site = siteUrl();
  const [greeting = "Hello,", ...rest] = c.body;
  const lead = rest
    .flatMap((b) => b.split(/\n{2,}/))
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => `<p style="margin:0 0 6px;font-size:15px;line-height:24px;color:#4b5563;">${rich(p)}</p>`)
    .join("");

  const pairs: (typeof inv.fields)[] = [];
  for (let i = 0; i < inv.fields.length; i += 2) pairs.push(inv.fields.slice(i, i + 2));
  const field = (f?: (typeof inv.fields)[number]) =>
    f
      ? `<td width="50%" valign="top" style="padding:0 12px 18px 0;">
          <p style="margin:0 0 4px;font-size:12px;color:${FAINT};">${esc(f.label)}</p>
          <p style="margin:0;font-size:13px;line-height:19px;font-weight:600;color:${INK};word-break:break-word;">${esc(f.value)}</p>
          ${f.sub ? `<p style="margin:0;font-size:13px;line-height:19px;color:${SOFT};word-break:break-all;">${esc(f.sub)}</p>` : ""}
        </td>`
      : `<td width="50%"></td>`;

  const items = inv.items
    .map(
      (it) => `<tr>
        <td style="padding:14px 10px;border-bottom:1px solid ${HAIR};">
          <table role="presentation" cellpadding="0" cellspacing="0"><tr>
            <td valign="top"><p style="margin:0;font-size:14px;line-height:20px;font-weight:600;color:${INK};">${esc(it.label)}</p>${it.sub ? `<p style="margin:2px 0 0;font-size:12px;line-height:18px;color:${SOFT};">${esc(it.sub)}</p>` : ""}</td>
          </tr></table>
        </td>
        <td align="right" valign="top" style="padding:14px 10px;border-bottom:1px solid ${HAIR};font-size:14px;font-weight:600;color:${INK};white-space:nowrap;">${esc(it.value)}</td>
      </tr>`,
    )
    .join("");

  const totals = inv.totals
    .map(
      (t, i) => `<tr>
        <td style="padding:${i ? "6px" : "14px"} 10px 6px;font-size:${t.strong ? "14px" : "13px"};font-weight:${t.strong ? 700 : 500};color:${t.strong ? INK : "#374151"};">${esc(t.label)}</td>
        <td align="right" style="padding:${i ? "6px" : "14px"} 10px 6px;font-size:${t.strong ? "14px" : "13px"};font-weight:${t.strong ? 700 : 500};color:${INK};white-space:nowrap;">${esc(t.value)}</td>
      </tr>`,
    )
    .join("");

  const btn = (b: { label: string; url: string }, primary: boolean) =>
    `<td class="bg-btn" style="padding:0 5px 10px;"><table role="presentation" cellpadding="0" cellspacing="0" align="center"><tr><td style="border-radius:8px;${primary ? `background:${GOLD};` : "background:#ffffff;border:1px solid #d1d5db;"}">
      <a href="${esc(b.url)}" style="display:inline-block;padding:12px 22px;font-family:${FONT};font-size:14px;font-weight:600;color:${INK};text-decoration:none;border-radius:8px;">${esc(b.label)}</a>
    </td></tr></table></td>`;
  const buttons =
    c.cta || c.secondaryCta
      ? `<table role="presentation" cellpadding="0" cellspacing="0" align="center" style="margin:26px auto 0;"><tr>${c.cta ? btn(c.cta, true) : ""}${c.secondaryCta ? btn(c.secondaryCta, false) : ""}</tr></table>`
      : "";

  const next = c.next
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:18px 0 0;background:#f9fafb;border:1px solid ${HAIR};border-radius:10px;">
        <tr><td style="padding:14px 18px;">
          <p style="margin:0;font-size:13px;font-weight:700;color:${INK};">${esc(c.next.title)}</p>
          ${c.next.text ? `<p style="margin:4px 0 0;font-size:13px;line-height:20px;color:${SOFT};">${esc(c.next.text)}</p>` : ""}
          ${c.next.links?.length ? `<p style="margin:8px 0 0;font-size:13px;">${c.next.links.map((l) => `<a href="${esc(l.url)}" style="color:#9a7a2c;font-weight:600;text-decoration:none;">${esc(l.label)} &rarr;</a>`).join("&nbsp;&nbsp;&nbsp;")}</p>` : ""}
        </td></tr>
      </table>`
    : "";

  const f = c.footer;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light only">
<meta name="supported-color-schemes" content="light">
<title>${esc(c.title)}</title>
<style>
  @media only screen and (max-width:600px) {
    .bg-top { padding:32px 20px 24px !important; }
    .bg-pad { padding:24px 18px 28px !important; }
    .bg-cell { display:block !important; width:100% !important; box-sizing:border-box !important; }
    .bg-btn { display:block !important; padding:0 0 10px !important; }
    .bg-hi { font-size:26px !important; line-height:32px !important; }
  }
</style>
</head>
<body style="margin:0;padding:0;background:#f3f4f6;">
<span style="display:none!important;visibility:hidden;opacity:0;height:0;width:0;overflow:hidden;mso-hide:all;">${esc(c.preheader ?? "")}</span>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f3f4f6;">
  <tr><td align="center" style="padding:32px 12px;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;font-family:${FONT};background:#ffffff;border:1px solid #e5e7eb;border-radius:16px;">
      <tr><td class="bg-top" align="center" style="padding:40px 40px 30px;">
        <a href="${esc(site)}" style="text-decoration:none;"><img src="cid:${EMAIL_LOGO_DARK_CID}" alt="BrandGills AI" width="160" height="26" style="display:block;margin:0 auto;height:26px;width:160px;border:0;"></a>
        <h1 class="bg-hi" style="margin:30px 0 12px;font-size:30px;line-height:36px;font-weight:700;color:${INK};letter-spacing:-0.4px;">${esc(greeting)}</h1>
        ${lead}
      </td></tr>
      <tr><td class="bg-pad" style="padding:28px 40px 34px;border-top:1px solid ${HAIR};">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 18px;padding:0 0 16px;border-bottom:1px solid ${HAIR};">
          <tr>
            <td style="font-size:16px;font-weight:700;color:${INK};">${esc(inv.heading)} <span style="margin-left:6px;font-size:13px;font-weight:500;color:${FAINT};">${esc(inv.number)}</span></td>
            ${inv.badge ? `<td align="right"><span style="display:inline-block;padding:4px 10px;line-height:14px;border-radius:999px;background:#e7f6ee;color:#15803d;font-size:11px;font-weight:700;letter-spacing:0.8px;">${esc(inv.badge)}</span></td>` : ""}
          </tr>
        </table>
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
          ${pairs.map((p) => `<tr>${field(p[0])}${field(p[1])}</tr>`).join("")}
        </table>
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:4px 0 0;">
          <tr>
            <td style="padding:9px 10px;background:#f6f7f9;border-radius:6px 0 0 6px;font-size:11px;letter-spacing:0.8px;text-transform:uppercase;font-weight:600;color:${SOFT};">Description</td>
            <td align="right" style="padding:9px 10px;background:#f6f7f9;border-radius:0 6px 6px 0;font-size:11px;letter-spacing:0.8px;text-transform:uppercase;font-weight:600;color:${SOFT};">Amount</td>
          </tr>
          ${items}
          ${totals}
        </table>
        ${buttons}
        ${next}
      </td></tr>
    </table>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;font-family:${FONT};">
      <tr><td align="center" style="padding:22px 24px 4px;font-size:12px;line-height:19px;color:${FAINT};">
        <p style="margin:0 0 6px;"><strong style="color:#4b5563;">${esc(f.company)}</strong>${f.address ? ` &middot; ${esc(f.address).replace(/\n/g, ", ")}` : ""}${f.taxId ? ` &middot; TRN ${esc(f.taxId)}` : ""}</p>
        <p style="margin:0 0 6px;">Questions? Write to <a href="mailto:${esc(f.supportEmail)}" style="color:#9a7a2c;text-decoration:none;">${esc(f.supportEmail)}</a></p>
        ${f.finePrint ? `<p style="margin:0 0 6px;">${esc(f.finePrint)}</p>` : ""}
        ${f.note ? `<p style="margin:0;">${esc(f.note)}${f.preferencesUrl ? ` <a href="${esc(f.preferencesUrl)}" style="color:${SOFT};">Choose which e-mails you get</a>.` : ""}</p>` : ""}
      </td></tr>
    </table>
  </td></tr>
</table>
</body>
</html>`;
}
