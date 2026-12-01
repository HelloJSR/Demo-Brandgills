import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { cleanProgram, type LoyaltyProgram } from "@/lib/loyalty/types";

/**
 * A WiFi login at one of the brand's stores also counts for loyalty: the
 * guest becomes a member (with the joining bonus) and gets the visit bonus,
 * once a day. Only when the brand has set up its loyalty program. Never
 * throws: the WiFi login must work even if loyalty isn't set up.
 */
export async function loyaltyWifiVisit(admin: SupabaseClient, brandId: string, guest: { mobile: string; name: string | null; birthday: string | null }, outletId: string) {
  try {
    const { data: row } = await admin.from("loyalty_programs").select("*").eq("brand_id", brandId).maybeSingle();
    if (!row) return;
    const p: LoyaltyProgram = cleanProgram(row as Partial<LoyaltyProgram>);
    if (!p.active) return;
    const now = new Date().toISOString();
    const { data: m } = await admin.from("loyalty_members").select("id, points, lifetime_points, visits, last_visit_at, name, birthday").eq("brand_id", brandId).eq("mobile", guest.mobile).maybeSingle();
    if (!m) {
      const pts = p.signup_bonus + p.visit_bonus;
      const { data: created } = await admin
        .from("loyalty_members")
        .insert({ brand_id: brandId, mobile: guest.mobile, name: guest.name, birthday: guest.birthday, points: pts, lifetime_points: pts, visits: 1, home_outlet_id: outletId, last_visit_at: now })
        .select("id")
        .single();
      if (!created) return;
      const rows = [
        p.signup_bonus ? { brand_id: brandId, member_id: created.id, kind: "signup", points: p.signup_bonus, note: "Joined on the WiFi", outlet_id: outletId } : null,
        p.visit_bonus ? { brand_id: brandId, member_id: created.id, kind: "visit", points: p.visit_bonus, note: "WiFi visit", outlet_id: outletId } : null,
      ].filter((r): r is NonNullable<typeof r> => r !== null);
      if (rows.length) await admin.from("loyalty_ledger").insert(rows);
      return;
    }
    // The visit bonus once a day.
    const sameDay = m.last_visit_at && m.last_visit_at.slice(0, 10) === now.slice(0, 10);
    const change: Record<string, unknown> = { last_visit_at: now, name: m.name || guest.name, birthday: m.birthday || guest.birthday };
    if (!sameDay) Object.assign(change, { visits: m.visits + 1, points: m.points + p.visit_bonus, lifetime_points: m.lifetime_points + p.visit_bonus });
    await admin.from("loyalty_members").update(change).eq("id", m.id);
    if (!sameDay && p.visit_bonus) await admin.from("loyalty_ledger").insert({ brand_id: brandId, member_id: m.id, kind: "visit", points: p.visit_bonus, note: "WiFi visit", outlet_id: outletId });
  } catch {
    // Loyalty not set up (or a hiccup): the WiFi login carries on.
  }
}
