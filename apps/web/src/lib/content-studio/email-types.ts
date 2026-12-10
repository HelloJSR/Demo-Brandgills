// AI Content Studio → Emails. Shared by the loader, the actions and the page.
// The templates live in the Email Marketing suite's email_templates table.

export interface StudioTemplate {
  id: string;
  name: string;
  subject: string;
  body: string;
  tags: string[];
  created_at: string;
  updated_at: string;
  /** The finished email from the builder (null for plain-text templates). */
  html?: string | null;
}

/** What the email builder sends back when it saves. */
export interface StudioDesignInput {
  name: string;
  subject: string;
  /** Preview text shown next to the subject in the inbox. */
  preview: string;
  /** The builder's own data, to open the template again exactly as built. */
  design: unknown;
  /** The finished email. */
  html: string;
  /** Plain-text version, kept in "body" for campaigns and automations. */
  text: string;
}

/** A database update the page still needs: 0068 = the Email Marketing tables, 0102 = template tags. */
export type StudioEmailsMissing = "0068" | "0102" | null;

export type TemplateResult = { template: StudioTemplate } | { error: string };
export type OkResult = { ok: true; message?: string } | { error: string };

/** What a brand-new template starts with, so the editor never opens empty. */
export const STARTER_BODY = "Hi {{first_name}},\n\nWrite your message here.\n\nThanks,\n{{brand_name}}";

export const cleanTag = (t: string) => t.trim().replace(/\s+/g, " ").slice(0, 30);

export function tagsOf(list: unknown): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of Array.isArray(list) ? list : []) {
    const t = cleanTag(String(raw));
    if (!t || seen.has(t.toLowerCase())) continue;
    seen.add(t.toLowerCase());
    out.push(t);
  }
  return out.slice(0, 20);
}
