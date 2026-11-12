import {
  STANDARD_AGREEMENT,
  type AgreementSectionKey,
  type AgreementTemplate,
  type AgreementTemplateSection,
  type AgreementUseFor,
  type PlatformSettings,
} from "@brandgills/shared";
import { hideIdentity } from "@/lib/creator-privacy";

// Admin → Agreement Templates. Picks the template for one collaboration, fills
// the auto-fill words, and cleans what the admin saves. Shared by the Send
// Agreement form, the agreement page / PDF, chat and the send action.

const KEYS: AgreementSectionKey[] = ["scope", "deliverables", "payment", "usage", "additional", "custom"];
const USE_FOR: AgreementUseFor[] = ["all", "paid", "barter", "direct"];
/** Built-in parts appear at most once; custom sections as often as the admin likes. */
const SINGLE: AgreementSectionKey[] = ["scope", "deliverables", "payment", "usage", "additional"];

const str = (v: unknown, max: number) => String(v ?? "").slice(0, max);

export function cleanAgreementTemplate(raw: unknown, n = 0): AgreementTemplate | null {
  if (!raw || typeof raw !== "object") return null;
  const t = raw as Partial<AgreementTemplate>;
  const seen = new Set<AgreementSectionKey>();
  const ids = new Set<string>();
  const sections: AgreementTemplateSection[] = [];
  for (const s of Array.isArray(t.sections) ? t.sections.slice(0, 30) : []) {
    if (!s || typeof s !== "object") continue;
    const key = KEYS.includes(s.key) ? s.key : "custom";
    if (SINGLE.includes(key)) {
      if (seen.has(key)) continue;
      seen.add(key);
    }
    let id = str(s.id, 40).replace(/[^\w-]/g, "") || `${key}-${sections.length}`;
    while (ids.has(id)) id += "x";
    ids.add(id);
    const title = str(s.title, 120).trim() || (key === "custom" ? "Section" : STANDARD_AGREEMENT.sections.find((x) => x.key === key)?.title ?? "Section");
    sections.push({ id, key, title, text: key === "deliverables" ? "" : str(s.text, 6000).trim(), brand_edit: key === "deliverables" ? false : !!s.brand_edit });
  }
  // Deliverables always come from the accepted offer, so every agreement shows them.
  if (!seen.has("deliverables")) sections.splice(Math.min(1, sections.length), 0, { ...STANDARD_AGREEMENT.sections[1] });
  return {
    id: str(t.id, 40).replace(/[^\w-]/g, "") || `tpl-${n}`,
    name: str(t.name, 80).trim() || `Template ${n + 1}`,
    use_for: USE_FOR.includes(t.use_for as AgreementUseFor) ? (t.use_for as AgreementUseFor) : "all",
    title: str(t.title, 120).trim() || STANDARD_AGREEMENT.title,
    footer: str(t.footer, 300).trim(),
    sections,
  };
}

export function cleanAgreementTemplates(raw: unknown): AgreementTemplate[] {
  const list = Array.isArray(raw) ? raw.slice(0, 20) : [];
  const out: AgreementTemplate[] = [];
  const ids = new Set<string>();
  list.forEach((r, n) => {
    const t = cleanAgreementTemplate(r, n);
    if (!t) return;
    while (ids.has(t.id)) t.id += "x";
    ids.add(t.id);
    out.push(t);
  });
  return out;
}

/** The admin's templates, or the standard one when none is saved yet. */
export function agreementTemplatesOf(settings: Pick<PlatformSettings, "agreements">): AgreementTemplate[] {
  const list = cleanAgreementTemplates(settings.agreements?.templates);
  return list.length ? list : [STANDARD_AGREEMENT];
}

/** The template for one collaboration: an exact match first (direct invitation, barter, paid), then "All collaborations". */
export function pickAgreementTemplate(settings: Pick<PlatformSettings, "agreements">, opts: { campaignType: string | null | undefined; direct: boolean }): AgreementTemplate {
  const list = agreementTemplatesOf(settings);
  const kind: AgreementUseFor = opts.direct ? "direct" : opts.campaignType === "barter" ? "barter" : "paid";
  return list.find((t) => t.use_for === kind) ?? list.find((t) => t.use_for === "all") ?? (kind === "direct" ? list.find((t) => t.use_for === "paid") : undefined) ?? list[0] ?? STANDARD_AGREEMENT;
}

/**
 * The layout an agreement is shown with: the copy saved when it was sent; an
 * agreement both sides signed before templates existed keeps the standard
 * layout; anything still in progress follows the current template.
 */
export function agreementLayoutFor(
  settings: Pick<PlatformSettings, "agreements">,
  opts: { saved: unknown; campaignType: string | null | undefined; direct: boolean; fullySigned: boolean },
): AgreementTemplate {
  const saved = opts.saved ? cleanAgreementTemplate(opts.saved) : null;
  if (saved && saved.sections.length) return saved;
  if (opts.fullySigned) return STANDARD_AGREEMENT;
  return pickAgreementTemplate(settings, opts);
}

export interface AgreementFill {
  brand: string;
  creator: string;
  campaign: string | null;
  amount: string;
  deadline: string | null;
}

/** Replaces {brand}, {creator}, {campaign}, {amount}, {deadline}; unknown words stay as typed. */
export function fillAgreementText(text: string, v: AgreementFill): string {
  const map: Record<string, string> = {
    brand: v.brand,
    creator: v.creator,
    campaign: v.campaign || "this collaboration",
    amount: v.amount,
    deadline: v.deadline || "the agreed deadline",
  };
  return text.replace(/\{(\w+)\}/g, (all, k: string) => map[k.toLowerCase()] ?? all);
}

export const sectionOf = (layout: AgreementTemplate, key: AgreementSectionKey) => layout.sections.find((s) => s.key === key);

/** Phone numbers, e-mails, links and @handles shown as "•••" (also in agreements saved before the check existed). */
export const hideContacts = (text: string | null | undefined): string | null => hideIdentity(text, []);

/** The same for sections the brand could write in (the admin's fixed text and footer stay as written). */
export const hideLayoutContacts = (layout: AgreementTemplate): AgreementTemplate => ({
  ...layout,
  sections: layout.sections.map((s) => (s.brand_edit ? { ...s, text: hideContacts(s.text) ?? "" } : s)),
});
