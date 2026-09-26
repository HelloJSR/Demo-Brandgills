"use server";

import { getCurrentProfile } from "@/lib/auth/require-role";
import { createAdminClient } from "@/lib/supabase/admin";
import { getPublicProfilesByIds } from "@/lib/collaboration-data";
import { brandLockState } from "@/lib/creator-campaigns-data";
import { maskName } from "@/lib/access";
import { NAV_CONFIG } from "@/lib/nav-config";
import type { CampaignBrief } from "@/lib/campaign-data";
import type { IconName } from "@/components/icons/Icon";

// Universal search (⌘K) for the Creator and Brand portals. Everything is
// scoped to the signed-in user: their own collaborations, agreements,
// tickets and pages — plus, for creators, open collaborations (with the
// brand name masked while it's locked).

export interface SearchHit {
  id: string;
  group: "Pages" | "Collaborations" | "Chats" | "Find collaborations" | "Your campaigns" | "Agreements" | "Support";
  title: string;
  sub: string;
  href: string;
  icon: IconName;
}

const LIMIT = 5;
// Characters that would break a PostgREST filter string.
const clean = (q: string) => q.replace(/[%,()*\\]/g, " ").trim().slice(0, 80);

export async function universalSearch(raw: string): Promise<SearchHit[]> {
  const profile = await getCurrentProfile();
  const q = clean(raw);
  if (q.length < 2) return [];
  const role = profile.account_type === "creator" ? "creator" : "brand";
  if (profile.account_type !== "creator" && profile.account_type !== "brand") return [];
  const needle = q.toLowerCase();
  const like = `%${q}%`;
  const admin = createAdminClient();
  const hits: SearchHit[] = [];

  // Pages from the sidebar.
  for (const sec of NAV_CONFIG[profile.account_type]) {
    for (const item of sec.items) {
      if (`${item.label} ${sec.section}`.toLowerCase().includes(needle)) {
        hits.push({ id: `page-${item.id}`, group: "Pages", title: item.label, sub: sec.section, href: item.href, icon: item.icon });
      }
    }
  }

  const myCol = role === "creator" ? "creator_id" : "brand_id";
  const otherCol = role === "creator" ? "brand_id" : "creator_id";
  const [{ data: collabs }, { data: tickets }] = await Promise.all([
    admin
      .from("collaborations")
      .select("id, brand_id, creator_id, stage, platform, created_at, campaigns(title)")
      .eq(myCol, profile.id)
      .order("created_at", { ascending: false })
      .limit(200),
    admin.from("support_tickets").select("id, subject, status").eq("profile_id", profile.id).ilike("subject", like).limit(LIMIT),
  ]);
  const rows = collabs ?? [];
  const people = await getPublicProfilesByIds(Array.from(new Set(rows.map((r) => r[otherCol] as string))));

  const matched = rows
    .map((r) => {
      const other = people.get(r[otherCol] as string);
      const name = other?.business_name || other?.full_name || other?.username || (role === "creator" ? "Brand" : "Creator");
      const title = (r.campaigns as unknown as { title: string } | null)?.title ?? "Direct collaboration";
      return { r, name, title, text: `${name} ${other?.username ?? ""} ${title} ${r.platform ?? ""}`.toLowerCase() };
    })
    .filter((x) => x.text.includes(needle))
    .slice(0, LIMIT);

  for (const m of matched) {
    hits.push({
      id: `collab-${m.r.id}`,
      group: "Collaborations",
      title: `${m.name} · ${m.title}`,
      sub: String(m.r.stage).replace(/_/g, " "),
      href: `/${role}/collaborations/${m.r.id}`,
      icon: "collab",
    });
  }
  for (const m of matched.slice(0, 3)) {
    hits.push({ id: `chat-${m.r.id}`, group: "Chats", title: m.name, sub: `Chat · ${m.title}`, href: `/${role}/chat/${m.r.id}`, icon: "chat" });
  }

  // Agreements for the matched collaborations.
  if (matched.length) {
    const { data: agreements } = await admin
      .from("agreements")
      .select("id, collaboration_id, status")
      .in("collaboration_id", matched.map((m) => m.r.id));
    for (const a of agreements ?? []) {
      const m = matched.find((x) => x.r.id === a.collaboration_id);
      if (!m) continue;
      hits.push({
        id: `agr-${a.id}`,
        group: "Agreements",
        title: `Agreement with ${m.name}`,
        sub: `${m.title} · ${String(a.status).replace(/_/g, " ")}`,
        href: `/${role}/agreements/${a.id}`,
        icon: "agreement",
      });
    }
  }

  if (role === "creator") {
    const today = new Date().toISOString().slice(0, 10);
    const { data: open } = await admin
      .from("campaigns")
      .select("id, brand_id, title, category, campaign_type, platforms")
      .eq("visibility", "public")
      .in("status", ["applications_open", "published"])
      .or(`and(or(application_deadline.is.null,application_deadline.gte.${today}),or(title.ilike.*${q}*,category.ilike.*${q}*))`)
      .order("created_at", { ascending: false })
      .limit(LIMIT);
    if (open?.length) {
      const [brands, lockFor] = await Promise.all([
        getPublicProfilesByIds(Array.from(new Set(open.map((c) => c.brand_id)))),
        brandLockState(profile.id, open as unknown as CampaignBrief[], new Set()),
      ]);
      for (const c of open) {
        const b = brands.get(c.brand_id);
        const name = b?.business_name || b?.full_name || "A brand";
        hits.push({
          id: `camp-${c.id}`,
          group: "Find collaborations",
          title: c.title,
          sub: `${lockFor(c as unknown as CampaignBrief).locked ? maskName(name) : name}${c.category ? ` · ${c.category}` : ""}`,
          href: `/creator/campaigns/${c.id}`,
          icon: "campaigns",
        });
      }
    }
  } else {
    const { data: mine } = await admin.from("campaigns").select("id, title, status, category").eq("brand_id", profile.id).ilike("title", like).limit(LIMIT);
    for (const c of mine ?? []) {
      hits.push({
        id: `own-${c.id}`,
        group: "Your campaigns",
        title: c.title,
        sub: `${String(c.status).replace(/_/g, " ")}${c.category ? ` · ${c.category}` : ""}`,
        href: `/brand/campaigns/${c.id}`,
        icon: "campaigns",
      });
    }
  }

  for (const t of tickets ?? []) {
    hits.push({ id: `ticket-${t.id}`, group: "Support", title: t.subject, sub: String(t.status).replace(/_/g, " "), href: `/${role}/support/${t.id}`, icon: "info" });
  }
  return hits;
}
