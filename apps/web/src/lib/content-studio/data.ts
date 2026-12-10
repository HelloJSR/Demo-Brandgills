import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { CsChannel, CsItem, CsStatus } from "@/lib/content-studio/types";

// Read side of the AI Content Studio calendar. Everything goes through the
// signed-in session, so RLS limits it to the brand and its workspace team.

export interface PlannerRow {
  id: string;
  channel: CsChannel;
  name: string;
  brief: string | null;
  status: CsStatus;
  ready: boolean;
  start_at: string;
}

export const PLANNER_COLUMNS = "id, channel, name, brief, status, ready, start_at";

export function plannerItem(r: PlannerRow): CsItem {
  return { key: `planner:${r.id}`, id: r.id, source: "planner", channel: r.channel, name: r.name, brief: r.brief, status: r.status, ready: r.ready, start: r.start_at, href: null };
}

interface SuiteRow {
  id: string;
  name: string;
  status: string;
  scheduled_at?: string | null;
  sent_at: string | null;
  created_at: string;
}

// Suite statuses → the calendar's four. Cancelled campaigns are left off the calendar.
const WA_STATUS: Record<string, CsStatus> = { draft: "draft", scheduled: "scheduled", sending: "scheduled", sent: "sent", failed: "failed" };
const EMAIL_STATUS: Record<string, CsStatus> = { draft: "draft", queued: "scheduled", sent: "sent", failed: "failed" };

export interface ContentCalendar {
  items: CsItem[];
  /** content_campaigns isn't in the database yet (migration 0101 not run). */
  plannerMissing: boolean;
}

/**
 * The brand's campaign plan, plus (when `suites` is on) its real WhatsApp and
 * Email campaigns. `href` builds the portal address for a suite campaign page.
 */
export async function getContentCalendar(brandId: string, opts: { suites: boolean; href: (path: string) => string }): Promise<ContentCalendar> {
  const supabase = await createClient();
  const [planner, wa, email] = await Promise.all([
    supabase.from("content_campaigns").select(PLANNER_COLUMNS).eq("brand_id", brandId).order("start_at").limit(2000),
    opts.suites
      ? supabase.from("wa_campaigns").select("id, name, status, scheduled_at, sent_at, created_at").eq("brand_id", brandId).neq("status", "cancelled").limit(500)
      : Promise.resolve({ data: null, error: null }),
    opts.suites
      ? supabase.from("email_campaigns").select("id, name, status, sent_at, created_at").eq("brand_id", brandId).neq("status", "cancelled").limit(500)
      : Promise.resolve({ data: null, error: null }),
  ]);

  const items: CsItem[] = ((planner.data ?? []) as PlannerRow[]).map(plannerItem);

  // A suite whose tables aren't there yet (or that errors) simply adds nothing.
  for (const r of (wa.error ? [] : (wa.data ?? [])) as SuiteRow[]) {
    const status = WA_STATUS[r.status];
    if (!status) continue;
    items.push({
      key: `whatsapp:${r.id}`,
      id: r.id,
      source: "whatsapp",
      channel: "whatsapp",
      name: r.name,
      brief: null,
      status,
      ready: status !== "draft",
      start: r.scheduled_at ?? r.sent_at ?? r.created_at,
      href: opts.href(`/brand/marketing/whatsapp/campaigns/${r.id}`),
    });
  }
  for (const r of (email.error ? [] : (email.data ?? [])) as SuiteRow[]) {
    const status = EMAIL_STATUS[r.status];
    if (!status) continue;
    items.push({
      key: `email:${r.id}`,
      id: r.id,
      source: "email",
      channel: "email",
      name: r.name,
      brief: null,
      status,
      ready: status !== "draft",
      // Email campaigns have no send date of their own: sent ones sit on the day they went out, the rest on the day they were made.
      start: r.sent_at ?? r.created_at,
      href: opts.href(`/brand/marketing/email/campaigns/${r.id}`),
    });
  }

  items.sort((a, b) => a.start.localeCompare(b.start));
  return { items, plannerMissing: !!planner.error };
}
