import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { getPlatformSettings } from "@/lib/platform-settings";

// "Staying active" (Admin → Sales → Commission rules): a sales member keeps earning
// recurring commission only while they bring in new direct sales — at least one
// (or at least the admin's minimum amount) every 30 / 60 / 90 days. Renewals and
// recurring months don't count; only new clients and new on-site sales do.
// A member who joined less than one window ago counts as active.

export interface SalesActivity {
  /** The admin has the rule on. When off, everyone is active. */
  ruleOn: boolean;
  active: boolean;
  windowDays: number;
  /** INR; 0 = any one sale. */
  minInr: number;
  /** New direct sales in the window, INR. */
  soldInr: number;
  lastSaleAt: string | null;
  /** One line for screens, e.g. "last new sale 12 Nov · active until 11 Dec". */
  summary: string;
}

const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

/** Labels that mark a repeat payment rather than a new sale. */
export const REPEAT_SALE_MARKERS = ["(renewal)", "(recurring"];
const isRepeat = (label: string | null) => REPEAT_SALE_MARKERS.some((m) => (label ?? "").includes(m));

export async function salesActivityFor(memberId: string, settingsIn?: Awaited<ReturnType<typeof getPlatformSettings>>): Promise<SalesActivity> {
  const settings = settingsIn ?? (await getPlatformSettings());
  const windowDays = Number(settings.sales.inactive_after_days) || 0;
  const minInr = Math.max(0, Number(settings.sales.inactive_min_sale_inr) || 0);
  if (![30, 60, 90].includes(windowDays)) {
    return { ruleOn: false, active: true, windowDays: 0, minInr: 0, soldInr: 0, lastSaleAt: null, summary: "No activity rule" };
  }
  const since = new Date(Date.now() - windowDays * 86_400_000).toISOString();
  const admin = createAdminClient();
  const [{ data: member }, { data: sales }] = await Promise.all([
    admin.from("profiles").select("created_at").eq("id", memberId).maybeSingle(),
    admin
      .from("referral_sales")
      .select("sale_amount, item_label, created_at, status")
      .eq("sales_id", memberId)
      .eq("level", 0)
      .gte("created_at", since)
      .order("created_at", { ascending: false })
      .limit(500),
  ]);
  const fresh = (sales ?? []).filter((s) => !["rejected", "cancelled"].includes(String(s.status)) && !isRepeat(s.item_label));
  const soldInr = fresh.reduce((n, s) => n + Number(s.sale_amount || 0), 0);
  const lastSaleAt = fresh[0]?.created_at ?? null;
  const newMember = !!member?.created_at && member.created_at >= since;
  const met = fresh.length > 0 && soldInr >= minInr;
  const active = met || newMember;
  const until = lastSaleAt && minInr === 0 ? new Date(new Date(lastSaleAt).getTime() + windowDays * 86_400_000).toISOString() : null;
  const summary = met
    ? `last new sale ${day(lastSaleAt!)}${until ? ` · active until ${day(until)}` : ""}`
    : newMember
      ? `new member · first ${windowDays} days`
      : fresh.length
        ? `new sales in the last ${windowDays} days are below the minimum`
        : `no new sale in the last ${windowDays} days`;
  return { ruleOn: true, active, windowDays, minInr, soldInr, lastSaleAt, summary };
}
