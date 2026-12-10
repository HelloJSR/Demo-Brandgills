import "server-only";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";

// Head counts for the AI Content Studio shell (tab badges) and the calendar's
// Audience stat. A table that isn't there yet simply counts 0.

export interface StudioCounts {
  calendar: number;
  emails: number;
  messaging: number;
  /** Subscribed email contacts. */
  customers: number;
  /** Opted-in WhatsApp contacts. */
  contacts: number;
}

export const getStudioCounts = cache(async (brandId: string): Promise<StudioCounts> => {
  const supabase = await createClient();
  const head = { count: "exact" as const, head: true };
  const [cal, em, wa, cust, cont] = await Promise.all([
    supabase.from("content_campaigns").select("id", head).eq("brand_id", brandId),
    supabase.from("email_templates").select("id", head).eq("brand_id", brandId),
    supabase.from("wa_templates").select("id", head).eq("brand_id", brandId),
    supabase.from("email_contacts").select("id", head).eq("brand_id", brandId).eq("subscribed", true),
    supabase.from("wa_contacts").select("id", head).eq("brand_id", brandId).eq("opted_in", true),
  ]);
  return { calendar: cal.count ?? 0, emails: em.count ?? 0, messaging: wa.count ?? 0, customers: cust.count ?? 0, contacts: cont.count ?? 0 };
});
