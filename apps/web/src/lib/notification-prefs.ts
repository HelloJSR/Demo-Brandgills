// Per-user notification preferences (profiles.notification_prefs, migration
// 0040): for each category, whether to show it in the app and whether to
// e-mail it. Plain module — used by the server notify helper and the
// preferences form.

export type NotifChannel = "inapp" | "email";

export interface NotifCategoryMeta {
  key: string;
  label: string;
  description: string;
  /** In-app can't be switched off (money / account matters). */
  inappLocked?: boolean;
  /** E-mail can't be switched off either: approvals, account status, money. */
  emailLocked?: boolean;
}

export const NOTIF_CATEGORIES: NotifCategoryMeta[] = [
  { key: "account", label: "Account & security", description: "Approval, verification, account status, password and team changes.", inappLocked: true, emailLocked: true },
  { key: "collaboration", label: "Collaborations", description: "Invites, applications, agreements, deliverables and approvals." },
  { key: "message", label: "Messages", description: "New chat messages, offers and shared files." },
  { key: "payment", label: "Payments", description: "Payments and receipts, funds secured, payouts released, withdrawals.", inappLocked: true, emailLocked: true },
  { key: "campaign", label: "Campaigns", description: "New briefs that match you and updates to ones you applied to." },
  { key: "announcement", label: "Announcements", description: "Product news and platform updates from BrandGills." },
  { key: "support", label: "Support", description: "Replies to your support tickets." },
];

export type NotifPrefs = Record<string, Record<NotifChannel, boolean>>;

const DEFAULT_EMAIL_OFF = new Set(["message", "announcement"]);

export function defaultPrefs(): NotifPrefs {
  return Object.fromEntries(NOTIF_CATEGORIES.map((c) => [c.key, { inapp: true, email: !DEFAULT_EMAIL_OFF.has(c.key) }]));
}

/** Stored prefs merged over the defaults; unknown/invalid values ignored. */
export function resolvePrefs(stored: unknown): NotifPrefs {
  const out = defaultPrefs();
  if (!stored || typeof stored !== "object") return out;
  for (const c of NOTIF_CATEGORIES) {
    const v = (stored as Record<string, unknown>)[c.key];
    if (!v || typeof v !== "object") continue;
    const s = v as Partial<Record<NotifChannel, unknown>>;
    if (typeof s.inapp === "boolean" && !c.inappLocked) out[c.key].inapp = s.inapp;
    if (typeof s.email === "boolean" && !c.emailLocked) out[c.key].email = s.email;
  }
  return out;
}
