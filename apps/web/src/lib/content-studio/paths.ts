import { AI_MARKETING_LIVE } from "@/lib/ai-marketing";

// AI Content Studio → Messaging. While WhatsApp Campaigns is open, the Messaging tab opens
// the campaigns list and the WhatsApp message templates sit one level down (…/messaging/templates).
// While it is closed (the live site today), the Messaging tab is the templates page itself.

/** The templates page, after the studio's base path (/brand/ai-studio or /agency/ai-studio). */
export const MESSAGES_SUBPATH = AI_MARKETING_LIVE ? "/messaging/templates" : "/messaging";
