import { NextResponse } from "next/server";
import { runDailyReminders } from "@/lib/reminders";
import { runRecurringSales } from "@/lib/sales-recurring";
import { runSalesAutoDeactivate } from "@/lib/sales-auto-deactivate";
import { runTrialConversions } from "@/lib/plan-trial-billing";
import { settleStaleAiJobs } from "@/lib/ai-jobs";

// Runs daily via Vercel Cron (see vercel.json): membership ending / ended,
// credits expiring or running low, deliverables due tomorrow / overdue,
// campaign applications closing, unfinished profiles. Each reminder goes out
// once per person (email_reminders, migration 0075).

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function GET(request: Request) {
  if (!process.env.CRON_SECRET || request.headers.get("authorization") !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const sent = await runDailyReminders();
  // Monthly rows for recurring on-site sales (Sales Team).
  const recurring = await runRecurringSales().catch((e: unknown) => ({ created: 0, skipped: 0, error: e instanceof Error ? e.message : "failed" }));
  // Sales members whose "no new sale for N days" ran out.
  const salesDeactivated = await runSalesAutoDeactivate().then((ids) => ids.length).catch(() => 0);
  // Membership trials with a card: charge the ones ending today that convert, warn 2 days ahead.
  const trials = await runTrialConversions().catch((e: unknown) => ({ error: e instanceof Error ? e.message : "failed" }));
  // AI Studio videos nobody came back for, and uses that never finished: finish or refund them.
  const aiJobs = await settleStaleAiJobs().catch(() => ({ checked: 0, settled: 0 }));
  return NextResponse.json({ ok: true, sent, recurring, salesDeactivated, trials, aiJobs });
}
