import { createAdminClient } from "@/lib/supabase/admin";
import { isEmailProviderConnected, senderFor, sendEmail } from "@/lib/email";
import { getPlatformSettings } from "@/lib/platform-settings";
import { NOTIF_CATEGORIES, resolvePrefs } from "@/lib/notification-prefs";
import { renderEmail, siteUrl, type EmailContent } from "@/lib/email-template";
import type { PlatformSettings } from "@brandgills/shared";

export interface NotifyInput {
  category: string;
  title: string;
  sub: string;
  link: string;
  emailSubject?: string;
  emailBody?: string;
  /** Label / value rows shown in the e-mail (amounts, references, dates…). */
  details?: { label: string; value: string }[];
  /** The e-mail's button text (default depends on the category). */
  ctaLabel?: string;
  /** Small label above the e-mail's heading. */
  eyebrow?: string;
  /** Files attached to the e-mail (e.g. the invoice PDF). */
  attachments?: { filename: string; content: Buffer; contentType: string }[];
  /** Payments: big amount + status + badge instead of the plain heading. */
  hero?: EmailContent["hero"];
  /** Line items and totals (payments). */
  summary?: EmailContent["summary"];
  /** A second, lighter button next to the main one. */
  secondaryCta?: { label: string; link: string };
  /** The main button goes here instead of `link` (e.g. a download). */
  ctaLink?: string;
  /** "What next" box. Links are site paths. */
  next?: { title: string; text?: string; links?: { label: string; link: string }[] };
  /** One line in the footer, e.g. who processed the payment. */
  finePrint?: string;
  /** Payments: the invoice layout (lib/email-template.ts). */
  invoice?: EmailContent["invoice"];
  /** The e-mail's heading, when it should differ from the in-app title. */
  heading?: string;
  /** Blue Verified badge row at the top of the e-mail. */
  badge?: EmailContent["badge"];
  /** Bulleted list under the message. */
  bullets?: EmailContent["bullets"];
}

const CTA: Record<string, string> = {
  account: "Go to your account",
  payment: "View in BrandGills",
  collaboration: "Open the collaboration",
  message: "Open the conversation",
  campaign: "View campaign",
  support: "View your ticket",
  announcement: "Read more",
};
const EYEBROW: Record<string, string> = {
  account: "Your account",
  payment: "Payments",
  collaboration: "Collaboration",
  message: "Messages",
  campaign: "Campaigns",
  support: "Support",
  announcement: "News from BrandGills",
};

// The one way the app tells a user something. Respects the user's
// preferences (Notifications → Preferences): in-app row and/or e-mail per
// category. Uses the service role because notifications are almost always
// cross-account (the other party, not the caller). Never throws — a
// notification failing must not break the action that caused it.
export async function notifyProfile(profileId: string, n: NotifyInput) {
  try {
    const admin = createAdminClient();
    const { data: row, error } = await admin.from("profiles").select("notification_prefs, full_name, business_name, username, account_type").eq("id", profileId).maybeSingle();
    // Before migration 0040 the column doesn't exist — everything stays on.
    const prefs = resolvePrefs(error ? null : row?.notification_prefs);
    const pref = prefs[n.category] ?? { inapp: true, email: false };

    if (pref.inapp) {
      await admin.from("notifications").insert({
        profile_id: profileId,
        category: n.category,
        title: n.title,
        sub: n.sub,
        link_route: n.link,
        unread: true,
      });
    }

    if (!pref.email || !isEmailProviderConnected()) return;
    const settings = await getPlatformSettings();
    if (!settings.notifications.email) return;
    // Agency client brands have no inbox of their own — mail the agency that manages them.
    const { data: managed } = await admin.from("profiles").select("managed_by").eq("id", profileId).maybeSingle();
    const { data } = await admin.auth.admin.getUserById(managed?.managed_by ?? profileId);
    const email = data.user?.email;
    if (!email) return;

    const sender = n.category === "payment" ? "billing" : n.category === "announcement" ? "marketing" : "general";
    const locked = NOTIF_CATEGORIES.find((c) => c.key === n.category)?.emailLocked;
    const rawName = (row?.full_name || row?.business_name || row?.username || "").split(" ")[0];
    // "harshit" → "Harshit"
    const name = rawName ? rawName.charAt(0).toUpperCase() + rawName.slice(1) : "";
    const { html, text } = composeNotificationEmail(n, { name, locked: !!locked, accountType: row?.account_type ?? null, settings });
    const sent = await sendEmail(email, n.emailSubject ?? n.title, text, html, { sender, attachments: n.attachments });
    if (sent.error) console.error(`[notify] e-mail "${n.title}" to ${email} failed: ${sent.error}`);
    else console.info(`[notify] e-mail "${n.title}" to ${email} accepted by SMTP: ${sent.response ?? sent.id}`);
  } catch (e) {
    // Swallowed on purpose (see above) — but logged, so a failing e-mail can be found.
    console.error("[notify] failed:", e instanceof Error ? e.message : e);
  }
}

/** Tells every admin (in the app and by e-mail). Never throws. */
export async function notifyAdmins(n: NotifyInput) {
  try {
    const { data: admins } = await createAdminClient().from("profiles").select("id").eq("account_type", "admin").limit(50);
    for (const a of (admins ?? []) as { id: string }[]) await notifyProfile(a.id, n);
  } catch {
    // Same as notifyProfile: never break the action that caused it.
  }
}

/**
 * The e-mail for a notification, as HTML (lib/email-template.ts) and plain text.
 * Shared by notifyProfile and the e-mail preview.
 */
export function composeNotificationEmail(
  n: NotifyInput,
  ctx: { name: string; locked: boolean; accountType: string | null; settings: PlatformSettings },
): { html: string; text: string } {
  const site = siteUrl();
  const greeting = ctx.name ? `Hi ${ctx.name},` : "Hello,";
  const message = n.emailBody ?? n.sub;
  const plain = message.replace(/\*\*/g, "");
  const url = `${site}${n.ctaLink ?? n.link}`;
  const ctaLabel = n.ctaLabel ?? CTA[n.category] ?? "Open BrandGills";
  const support = senderFor(n.category === "payment" ? "billing" : "general").match(/<([^>]+)>/)?.[1] ?? "info@brandgills.ai";
  const portal = ctx.accountType === "creator" ? "creator" : ctx.accountType === "sales" ? "sales" : ctx.accountType === "admin" ? "admin" : "brand";
  const note = ctx.locked
    ? "You're receiving this because it's about your account or a payment. These notices can't be switched off."
    : "You're receiving this because of your notification settings on BrandGills.";
  const b = ctx.settings.billing;
  const html = renderEmail({
    preheader: n.sub,
    eyebrow: n.eyebrow ?? EYEBROW[n.category],
    title: n.heading ?? n.emailSubject?.replace(/^BrandGills:\s*/, "") ?? n.title,
    hero: n.hero,
    body: [greeting, message],
    summary: n.summary,
    badge: n.badge,
    bullets: n.bullets,
    details: n.details,
    invoice: n.invoice,
    cta: { label: ctaLabel, url },
    secondaryCta: n.secondaryCta ? { label: n.secondaryCta.label, url: `${site}${n.secondaryCta.link}` } : undefined,
    next: n.next ? { title: n.next.title, text: n.next.text, links: n.next.links?.map((l) => ({ label: l.label, url: `${site}${l.link}` })) } : undefined,
    footer: {
      company: b.company_name || "BrandGills Ventures F.Z.E.",
      address: b.address || undefined,
      taxId: b.tax_id || undefined,
      supportEmail: support,
      finePrint: n.finePrint,
      note,
      preferencesUrl: ctx.locked ? undefined : `${site}/${portal}/notifications`,
    },
  });
  const lines = [
    greeting,
    "",
    ...(n.hero ? [`${n.hero.status}: ${n.hero.amount}`, ""] : []),
    plain,
    ...(n.bullets?.items.length ? ["", ...(n.bullets.heading ? [n.bullets.heading] : []), ...n.bullets.items.map((b) => "- " + b.split("**").join(""))] : []),
    ...(n.invoice ? ["", `${n.invoice.heading} ${n.invoice.number}`, ...n.invoice.items.map((i) => `${i.label}: ${i.value}`), ...n.invoice.totals.map((t) => `${t.label}: ${t.value}`)] : []),
    ...(n.summary ? ["", ...n.summary.items.map((i) => `${i.label}${i.sub ? ` (${i.sub})` : ""}: ${i.value}`), ...n.summary.totals.map((t) => `${t.label}: ${t.value}`)] : []),
    ...(n.details?.length ? ["", ...n.details.map((d) => `${d.label}: ${d.value}`)] : []),
    "",
    `${ctaLabel}: ${url}`,
    ...(n.next ? ["", n.next.title, ...(n.next.text ? [n.next.text] : [])] : []),
    "",
    note,
  ];
  return { html, text: lines.join("\n") };
}
