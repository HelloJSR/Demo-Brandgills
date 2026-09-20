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
