import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { launchCampaign, type RunCtx } from "@/lib/email-suite/campaign-run";

// Runs every few minutes: sends scheduled email campaigns whose time has come. They were
// charged when they were scheduled, so this only builds the emails and sends the first batch;
// anything over the daily limit waits for "Send remaining" like any other campaign.

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request: Request) {
  if (!process.env.CRON_SECRET || request.headers.get("authorization") !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const db = createAdminClient();
  const { data: due, error } = await db
    .from("email_campaigns")
    .select("id, brand_id, created_by")
    .eq("status", "scheduled")
    .lte("scheduled_at", new Date().toISOString())
    .order("scheduled_at")
    .limit(5);
  // Before migration 0119 there is no scheduled_at column: nothing to do.
  if (error) return NextResponse.json({ campaigns: [], note: error.message });

  const campaigns: { id: string; ok: boolean; message?: string }[] = [];
  for (const c of (due ?? []) as { id: string; brand_id: string; created_by: string | null }[]) {
    const { data: brand } = await db.from("profiles").select("business_name, full_name").eq("id", c.brand_id).maybeSingle();
    const b = brand as { business_name?: string | null; full_name?: string | null } | null;
    const ctx: RunCtx = {
      profile: { id: c.brand_id },
      brandName: b?.business_name || b?.full_name || "your brand",
      personId: c.created_by ?? c.brand_id,
      supabase: db as unknown as RunCtx["supabase"],
    };
    const res = await launchCampaign(ctx, c.id, { prepaid: true });
    // A campaign that couldn't start (nobody left in the audience, say) is marked failed, not retried forever.
    if (res?.error && !res.status) await db.from("email_campaigns").update({ status: "failed" }).eq("id", c.id).eq("status", "scheduled");
    campaigns.push({ id: c.id, ok: !res?.error, message: res?.error ?? res?.success });
  }
  return NextResponse.json({ campaigns });
}
