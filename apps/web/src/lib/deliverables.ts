/** Turns an agreement's free-text deliverables summary (e.g. "Reel (Reel
    Duration: 30 Seconds); Photo Post (How Many Photo Posts Required: 10)")
    into just the type names — the one source of truth for how many
    deliverables a collaboration actually requires, used to gate payout
    release and to show "not submitted yet" lines on both sides' pages. */
export function parseDeliverableTypes(deliverablesText: string | null): string[] {
  if (!deliverablesText) return [];
  const structuredPart = deliverablesText.split("\n\n")[0];
  return structuredPart
    .split(";")
    .map((seg) => seg.split("(")[0].trim())
    .filter(Boolean);
}

/** A file the creator handed in with a deliverable (deliverables.attachments). */
export interface DeliverableAttachment {
  url: string;
  name: string;
  /** MIME type. */
  type: string;
  size: number;
}

export const DELIVERABLE_BUCKET = "deliverable-files";
export const MAX_DELIVERABLE_FILES = 8;
/** Per file — videos go straight to storage from the browser. */
export const MAX_DELIVERABLE_FILE_BYTES = 200 * 1024 * 1024;

/** Reads the stored jsonb safely (older rows / bad data become []). */
export function parseAttachments(raw: unknown): DeliverableAttachment[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((a): a is DeliverableAttachment => !!a && typeof a === "object" && typeof (a as DeliverableAttachment).url === "string")
    .map((a) => ({ url: a.url, name: String(a.name ?? "file"), type: String(a.type ?? ""), size: Number(a.size) || 0 }));
}
