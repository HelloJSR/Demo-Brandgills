// AI Content Studio → New campaign (the six-step wizard). Shared by the page, the loader,
// the action and the wizard itself.
import type { StudioTemplate } from "@/lib/content-studio/email-types";
import type { WaTemplate } from "@/lib/whatsapp/types";

/**
 * One customer, with their email row and WhatsApp row joined by mobile number.
 * Someone who unsubscribed from email and opted out of WhatsApp isn't listed.
 */
export interface CampaignPerson {
  /** Stable key: "e:<email contact id>" or "w:<WhatsApp contact id>". */
  key: string;
  name: string;
  email: string | null;
  /** email_contacts.id, when they are on the email list and subscribed. */
  emailId: string | null;
  phone: string | null;
  /** wa_contacts.id, when they are on WhatsApp and opted in. */
  waId: string | null;
  tags: string[];
}

export type WizardChannel = "email" | "whatsapp";

export interface CampaignWizardData {
  brandName: string;
  people: CampaignPerson[];
  /** More customers than the wizard lists: "All customers" still reaches everyone. */
  truncated: boolean;
  emailTemplates: StudioTemplate[];
  waTemplates: WaTemplate[];
  /** Why a channel can't be used right now (null = ready). */
  emailBlocked: string | null;
  whatsappBlocked: string | null;
  /** Credits one campaign costs, and the brand's balance. */
  cost: number;
  balance: number;
  /** Emails that can still go out today (the daily sending limit). */
  emailRemainingToday: number | null;
  /** Where a test email goes by default. */
  testEmail: string;
  /** WhatsApp sends in test mode (BrandGills' line isn't connected yet). */
  whatsappTestMode: boolean;
}

/** The audience as chosen on the Targeting step. */
export interface WizardAudience {
  mode: "all" | "tags" | "people";
  tags: string[];
  exclude: string[];
  /** CampaignPerson keys, for "people". */
  picked: string[];
}

export interface WizardLaunchInput {
  name: string;
  channel: WizardChannel;
  templateId: string;
  /** ISO time for a scheduled campaign; null sends now. */
  scheduledAt: string | null;
  audience: WizardAudience;
  /** The resolved people on the chosen channel (email contact ids or WhatsApp contact ids). */
  ids: string[];
  /** WhatsApp only: values for the template's variables, header and buttons. */
  wa?: { variables: Record<string, string>; headerValue: string; buttonValues: string[] };
  /** The browser's time zone, kept on WhatsApp campaigns. */
  timezone?: string;
}

export type WizardLaunchResult = { error: string } | { id: string; success: string };
