// Sections Google (sign-in, YouTube API) and Meta (Instagram / Facebook login)
// require in the Privacy Policy and Terms, added to the text read from the
// WordPress pages (lib/legal-docs.ts). Each one is added only while the
// WordPress page doesn't have a section with the same heading — once it's
// copied into WordPress, the WordPress version is shown and this one is skipped.

/** The date the additions were written; shown as "Last updated" while they're in use. */
export const ADDITIONS_UPDATED = "16 December 2026";

type Addition = { title: string; after: string; html: string };

const ext = (href: string, text: string) => `<a href="${href}" target="_blank" rel="noopener noreferrer">${text}</a>`;

const PRIVACY: Addition[] = [
  {
    title: "Google, YouTube and Meta data",
    after: "Who we share it with",
    html: `<p>Some features use other companies’ services. Data we receive from them is used only for the features described here — never sold, never used for advertising, and never shared beyond the brand or creator you work with.</p>
<ul>
<li><b>Google sign-in:</b> BrandGills’ use and transfer of information received from Google APIs follows the ${ext("https://developers.google.com/terms/api-services-user-data-policy", "Google API Services User Data Policy")}, including the Limited Use requirements.</li>
<li><b>YouTube:</b> when you connect a YouTube channel we use YouTube API Services to read its public statistics (subscribers, views, recent video likes and comments). By connecting you agree to the ${ext("https://www.youtube.com/t/terms", "YouTube Terms of Service")}, and Google’s handling of the data is covered by the ${ext("https://policies.google.com/privacy", "Google Privacy Policy")}. You can remove BrandGills’ access at any time from your ${ext("https://myaccount.google.com/connections", "Google account connections")}.</li>
<li><b>Instagram and Facebook (Meta):</b> we read your professional account’s profile, follower count and recent post likes and comments, and your Facebook Page’s likes, only to show your reach to brands on BrandGills. You can remove access in Instagram → Settings → Apps and websites, or Facebook → Settings → Business integrations.</li>
<li><b>Snapchat:</b> we receive your display name, Bitmoji and an account ID that proves the account is yours. Snapchat doesn’t share follower numbers with us.</li>
</ul>`,
  },
  {
    title: "Disconnecting and deleting your data",
    after: "Your rights",
    html: `<p>You’re in control of what stays connected.</p>
<ul>
<li><b>Disconnect one account:</b> go to <b>Social Accounts</b> in your BrandGills dashboard and remove the account. We stop refreshing it and delete its access key straight away.</li>
<li><b>Delete everything:</b> email <b>info@brandgills.ai</b> from the address on your account with the subject “Delete my data”. We delete your account and the data from connected platforms within 30 days and confirm by email. Records we must keep by law, such as invoices, are kept only as long as the law requires.</li>
</ul>`,
  },
];

const TERMS: Addition[] = [
  {
    title: "Signing in and connected accounts",
    after: "How the Platform works",
    html: `<ul>
<li><b>Continue with Google</b> signs you in to an account you’ve already created. It doesn’t create a new account — new users sign up through Request an Account.</li>
<li>Only connect social accounts that are yours or that you’re allowed to manage. Connecting someone else’s account is a breach of these terms.</li>
<li>When you connect a platform you also follow its own rules, including the ${ext("https://www.youtube.com/t/terms", "YouTube Terms of Service")}, Instagram’s Terms of Use and Snap’s Terms of Service.</li>
<li>Your public profile and audience numbers from connected accounts are shown to brands on BrandGills. You can disconnect an account at any time from Social Accounts.</li>
<li>BrandGills isn’t affiliated with or endorsed by Google, YouTube, Meta, Snap or TikTok.</li>
</ul>`,
  },
];

/** Added to the privacy policy's "What we collect" list. */
const GOOGLE_SIGN_IN_ITEM = `<li><b>Google sign-in:</b> if you choose “Continue with Google”, Google shares your name, email address and profile picture with us. We use them only to sign you in to your existing BrandGills account. We don’t receive your Google password, and we don’t read your Gmail, contacts or files.</li>`;

const titleOf = (chunk: string) =>
  (chunk.match(/<h2>([\s\S]*?)<\/h2>/)?.[1] ?? "")
    .replace(/<i class="legal-num">[\s\S]*?<\/i>/, "")
    .replace(/<[^>]+>/g, "")
    .trim();
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** The WordPress text plus whichever required sections it doesn't have yet, numbered in order. */
export function withAppAdditions(key: "terms" | "privacy", html: string, updated: string | null): { html: string; updated: string | null } {
  const chunks = html.split(/(?=<h2>)/);
  let changed = false;

  for (const add of key === "privacy" ? PRIVACY : TERMS) {
    if (chunks.some((c) => same(titleOf(c), add.title))) continue;
    const at = chunks.findIndex((c) => titleOf(c).toLowerCase().startsWith(add.after.toLowerCase()));
    const contact = chunks.findIndex((c) => /^contact/i.test(titleOf(c)));
    const insertAt = at >= 0 ? at + 1 : contact >= 0 ? contact : chunks.length;
    chunks.splice(insertAt, 0, `<h2><i class="legal-num">00</i>${add.title}</h2>${add.html}\n`);
    changed = true;
  }

  if (key === "privacy" && !/Google sign-in:/i.test(html)) {
    const i = chunks.findIndex((c) => same(titleOf(c), "What we collect"));
    const end = i >= 0 ? chunks[i].lastIndexOf("</ul>") : -1;
    if (end >= 0) {
      chunks[i] = `${chunks[i].slice(0, end)}${GOOGLE_SIGN_IN_ITEM}\n${chunks[i].slice(end)}`;
      changed = true;
    }
  }

  if (!changed) return { html, updated };

  // Number the sections again (the contact block has no number).
  let n = 0;
  const out = chunks
    .map((c) => (c.includes('<i class="legal-num">') ? c.replace(/<i class="legal-num">[\s\S]*?<\/i>/, `<i class="legal-num">${String(++n).padStart(2, "0")}</i>`) : c))
    .join("");
  const wpTime = updated ? Date.parse(updated) : NaN;
  const newer = Number.isNaN(wpTime) || wpTime < Date.parse(ADDITIONS_UPDATED);
  return { html: out, updated: newer ? ADDITIONS_UPDATED : updated };
}

export type LegalSection = { id: string; num: string | null; title: string; html: string };

/** Splits the document into its sections, for the page's "On this page" list. */
export function legalSections(html: string): LegalSection[] {
  return html
    .split(/(?=<h2>)/)
    .filter((c) => c.startsWith("<h2>"))
    .map((c, i) => {
      const title = titleOf(c);
      const num = c.match(/<i class="legal-num">([\s\S]*?)<\/i>/)?.[1]?.trim() ?? null;
      const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
      return { id: slug || `section-${i + 1}`, num, title, html: c };
    });
}
