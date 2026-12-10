import type { WaTemplate } from "@/lib/whatsapp/types";

// AI Content Studio → Messaging. The messages are the WhatsApp suite's templates
// (wa_templates), plus the studio's own tags.

export type StudioMessage = WaTemplate & { tags: string[] };

/** A database update the page still needs: 0065 / 0066 = the WhatsApp tables, 0103 = template tags. */
export type StudioMessagesMissing = "0065" | "0066" | "0103" | null;
