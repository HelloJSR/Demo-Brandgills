import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { flushQueued, runCampaign } from "@/lib/whatsapp/dispatch";

// Runs every few minutes: starts scheduled campaigns that are due, keeps
// large campaigns moving batch by batch, and delivers messages that were
// saved while the WhatsApp line was offline.

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request: Request) {
  if (!process.env.CRON_SECRET || request.headers.get("authorization") !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const db = createAdminClient();
  const { data: due } = await db
    .from("wa_campaigns")
    .select("id, created_by")
    .or(`status.eq.sending,and(status.eq.scheduled,scheduled_at.lte.${new Date().toISOString()})`)
    .order("created_at")
    .limit(5);

  const campaigns: { id: string; sent: number; remaining: number; error?: string }[] = [];
  for (const c of (due ?? []) as { id: string; created_by: string | null }[]) {
    const run = await runCampaign(c.id, c.created_by);
    if (run.error) await db.from("wa_campaigns").update({ status: "failed", last_error: run.error }).eq("id", c.id);
    campaigns.push({ id: c.id, ...run });
  }
  const flushed = await flushQueued(db);
  return NextResponse.json({ campaigns, flushed });
}
