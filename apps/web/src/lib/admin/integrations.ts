import type { IconName } from "@/components/icons/Icon";
import { isEmailProviderConnected } from "@/lib/email";

// Third-party services the platform depends on, and whether each one is
// configured in this deployment (env keys present). Shared by Platform
// Settings, the Admin Dashboard's System Health card and the admin topbar's
// status pill. Server-only (reads process.env).
export interface Integration {
  key: string;
  name: string;
  /** What stays unavailable until it's connected. */
  impact: string;
  icon: IconName;
  ok: boolean;
  /** Core = the product is visibly incomplete without it. */
  core: boolean;
}

export function getIntegrations(): Integration[] {
  const env = process.env;
  return [
    {
      key: "supabase",
      name: "Supabase (database, auth, storage)",
      impact: "Everything",
      icon: "shield",
      ok: !!env.NEXT_PUBLIC_SUPABASE_URL && !!env.SUPABASE_SERVICE_ROLE_KEY,
      core: true,
    },
    {
      key: "payments",
      name: env.STRIPE_SECRET_KEY?.startsWith("sk_test_") ? "Payment gateway — Stripe (test mode)" : "Payment gateway — Stripe",
      impact: "Credits, memberships and wallet top-ups are credited without a real charge",
      icon: "wallet",
      ok: !!env.STRIPE_SECRET_KEY,
      core: true,
    },
    {
      key: "payouts",
      name: "Payouts — automatic bank payouts",
      impact: "Withdrawals are paid manually and marked paid by an admin",
      icon: "dirham",
      ok: !!env.RAZORPAYX_ACCOUNT_NUMBER || !!env.CASHFREE_PAYOUT_CLIENT_ID,
      core: true,
    },
    {
      key: "email",
      name: "E-mail — Hostinger SMTP (noreply@ · info@ · invoice@brandgills.ai)",
      impact: "Notification and announcement e-mails aren't sent",
      icon: "mail",
      ok: isEmailProviderConnected(),
      core: true,
    },
    {
      key: "ai",
      name: "AI provider (OpenAI / Gemini / Claude)",
      impact: "AI Content Studio shows “Coming Soon”",
      icon: "ai",
      ok: !!env.OPENAI_API_KEY || !!env.GEMINI_API_KEY || !!env.ANTHROPIC_API_KEY,
      core: true,
    },
    {
      key: "social",
      name: "Social — Meta / Instagram / YouTube",
      impact: "Creator stats can't sync from the platforms",
      icon: "social",
      ok: !!env.META_APP_ID || !!env.INSTAGRAM_APP_ID || !!env.YOUTUBE_API_KEY,
      core: true,
    },
    {
      key: "whatsapp",
      name: "WhatsApp Business API",
      impact: "No WhatsApp alerts",
      icon: "chat",
      ok: !!env.WHATSAPP_ACCESS_TOKEN,
      core: false,
    },
    {
      key: "sms",
      name: "SMS gateway — MSG91 / Textlocal",
      impact: "No SMS alerts",
      icon: "phone",
      ok: !!env.MSG91_AUTH_KEY || !!env.TEXTLOCAL_API_KEY,
      core: false,
    },
    {
      key: "push",
      name: "Push — Firebase Cloud Messaging",
      impact: "No mobile push notifications",
      icon: "bell",
      ok: !!env.FCM_SERVER_KEY || !!env.FIREBASE_PROJECT_ID,
      core: false,
    },
  ];
}

export function integrationSummary(list: Integration[] = getIntegrations()) {
  const core = list.filter((i) => i.core);
  return { connected: core.filter((i) => i.ok).length, total: core.length, pending: core.filter((i) => !i.ok) };
}
