import { NextResponse } from "next/server";
import { runDailyReminders } from "@/lib/reminders";

// Runs daily via Vercel Cron (see vercel.json): membership ending / ended,
// credits expiring or running low, deliverables due tomorrow / overdue,
// campaign applications closing, unfinished profiles. Each reminder goes out
// once per person (email_reminders, migration 0075).

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function GET(request: Request) {
  if (request.headers.get("authorization") !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const sent = await runDailyReminders();
  return NextResponse.json({ ok: true, sent });
}
