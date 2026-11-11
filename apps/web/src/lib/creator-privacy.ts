// A brand can read a creator's whole profile before unlocking, so anything the creator
// typed themselves is cleaned first: it must not give away who they are or how to reach them.

const MASK = "•••";

const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;
const LINK = /\b(?:https?:\/\/|www\.)\S+/gi;
const DOMAIN = /\b[\w-]+(?:\.[\w-]+)*\.(?:com|net|org|in|ae|io|co|me|ai|app|gg|tv|ly|link|bio|info|xyz|shop|store|online|site)\b(?:\/\S*)?/gi;
const HANDLE = /(^|[\s(:,])@[\w.]{2,}/g;
const PHONE = /\+?\d[\d\s().-]{7,}\d/g;
const DATE = /\b\d{4}[-/.]\d{1,2}[-/.]\d{1,2}\b|\b\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4}\b/g;
const SPELLED_NUMBER = /\b(?:(?:zero|oh|one|two|three|four|five|six|seven|eight|nine)\b[\s,.-]*){7,}/gi;

/** Long enough to be a phone number; "1,200 views", "2026" or a date stay readable. */
const isPhoneNumber = (match: string) => match.replace(DATE, "").replace(/\D/g, "").length >= 9;

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Words that identify this creator: name parts, username, social handles. */
export function identityWords(...values: (string | null | undefined)[]): string[] {
  const words = values.flatMap((v) => {
    const clean = (v ?? "").trim().replace(/^@+/, "");
    return clean ? [clean, ...clean.split(/\s+/)] : [];
  });
  // Longest first, so a whole handle goes before the words inside it.
  return [...new Set(words.filter((w) => w.length >= 3))].sort((a, b) => b.length - a.length);
}

/** The contact details found in a text, as typed. Works in the browser and on the server. */
export function findContactDetails(text: string | null | undefined): string[] {
  const found: string[] = [];
  let rest = text ?? "";
  const take = (re: RegExp, keep: (match: string) => boolean = () => true) => {
    rest = rest.replace(re, (match) => {
      if (!keep(match)) return match;
      found.push(match.trim());
      return " ";
    });
  };
  // E-mails first: they contain what looks like a handle and a domain.
  take(EMAIL);
  take(LINK);
  take(DOMAIN);
  take(HANDLE);
  take(PHONE, isPhoneNumber);
  take(SPELLED_NUMBER);
  return found;
}

/** Why these fields can't be saved, or null when they are clean. */
export function contactDetailsError(fields: Record<string, string | null | undefined>): string | null {
  for (const [label, text] of Object.entries(fields)) {
    const [first] = findContactDetails(text);
    if (first) return `Remove "${first}" from ${label}. Phone numbers, e-mails, links and @handles aren't allowed in an agreement.`;
  }
  return null;
}

export function hideIdentity(text: string | null | undefined, words: string[]): string | null {
  if (!text) return text ?? null;
  let out = text
    .replace(EMAIL, MASK)
    .replace(LINK, MASK)
    .replace(DOMAIN, MASK)
    .replace(HANDLE, (_, lead: string) => `${lead}${MASK}`)
    .replace(PHONE, (m) => (isPhoneNumber(m) ? MASK : m))
    .replace(SPELLED_NUMBER, MASK);
  for (const word of words) {
    out = out.replace(new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegex(word)}(?![\\p{L}\\p{N}])`, "giu"), MASK);
  }
  return out;
}
