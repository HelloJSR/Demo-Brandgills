import "server-only";
import { withAppAdditions } from "@/lib/legal-additions";

// The Terms of Service and Privacy Policy shown in the sign-up consent popup.
// They live on the BrandGills website (WordPress) and are read from its REST API,
// so editing a page there updates the popup too — nothing is copied into the app.
// Only the document itself is kept (headings, paragraphs, lists, links); the
// site's own menu, styles and scripts are dropped.

const SITE = "https://brandgills.ai";

export type LegalKey = "terms" | "privacy";

export interface LegalDoc {
  key: LegalKey;
  title: string;
  /** "29 October 2026", when the page says it. */
  updated: string | null;
  /** Clean HTML: only h2/h3, p, ul/ol/li, dl, b/strong/em and http(s)/mailto links. */
  html: string;
  url: string;
}

const PAGES: Record<LegalKey, { slug: string; title: string }> = {
  terms: { slug: "terms-of-service", title: "Terms of Service" },
  privacy: { slug: "privacy-policy", title: "Privacy Policy" },
};

const KEEP = new Set(["h2", "h3", "h4", "p", "ul", "ol", "li", "dl", "dt", "dd", "b", "strong", "em", "br", "a", "i"]);

/** Keeps the allowed tags (without attributes, except a safe href) and the text of everything else. */
function clean(html: string): string {
  return html
    .replace(/<(style|script|noscript|svg|form|iframe)[\s\S]*?<\/\1>/gi, "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<\/?([a-z0-9]+)([^>]*)>/gi, (tag, rawName: string, attrs: string) => {
      const name = rawName.toLowerCase();
      if (!KEEP.has(name)) return /^(section|div|header|footer|main|nav)$/.test(name) ? "\n" : "";
      if (tag.startsWith("</")) return `</${name}>`;
      if (name === "a") {
        const href = attrs.match(/href\s*=\s*"([^"]*)"/i)?.[1] ?? "";
        return /^(https?:|mailto:)/i.test(href) ? `<a href="${href.replace(/"/g, "&quot;")}" target="_blank" rel="noopener noreferrer">` : "<a>";
      }
      // Section numbers ("<i>01</i>") become a small gold label.
      if (name === "i") return `<i class="legal-num">`;
      return `<${name}>`;
    })
    .replace(/<a>([\s\S]*?)<\/a>/g, "$1")
    .replace(/\n{2,}/g, "\n")
    .trim();
}

export async function getLegalDoc(key: LegalKey): Promise<LegalDoc | null> {
  const page = PAGES[key];
  const url = `${SITE}/${page.slug}/`;
  try {
    const res = await fetch(`${SITE}/wp-json/wp/v2/pages?slug=${page.slug}&_fields=title,content`, { next: { revalidate: 3600 } });
    if (!res.ok) return null;
    const rows = (await res.json()) as { content?: { rendered?: string } }[];
    const raw = rows[0]?.content?.rendered ?? "";
    if (!raw) return null;
    const updated = raw.match(/Last updated\s*<b>([^<]+)<\/b>/i)?.[1]?.trim() ?? null;
    // The document body: from the first numbered section to the end of the document
    // block (the page's own header, contents list and footer are left out).
    const start = raw.search(/<section[^>]*class="[^"]*lg-sec/i);
    const end = raw.search(/<footer\b/i);
    const body = start >= 0 ? raw.slice(start, end > start ? end : undefined) : raw;
    const cleaned = clean(body);
    if (!cleaned) return null;
    // Plus the sections Google and Meta require, until WordPress has them too.
    const { html, updated: shownDate } = withAppAdditions(key, cleaned, updated);
    return { key, title: page.title, updated: shownDate, html, url };
  } catch {
    return null;
  }
}
