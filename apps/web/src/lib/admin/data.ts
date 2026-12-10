import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { BUSINESS_TYPE_LABEL, businessTypeOf, type AccountType, type AccountStatus } from "@brandgills/shared";
import { ROLE_LABEL } from "@/lib/nav-config";
import { getLocationScope } from "@/lib/admin/location";

// Shared read helpers for the Admin Portal. Reads go through the admin's own
// session: every table grants admins full read via public.is_admin() in RLS,
// so there's no need for the service-role client here (the one exception is
// e-mail addresses, which only live in auth.users).

export const PAGE_SIZE = 25;

export interface AdminPendingCounts {
  approvals: number;
  verifications: number;
  withdrawals: number;
  openTickets: number;
  /** On-site sales reported by sales members, waiting for the admin to check the invoice. */
  onsiteReviews: number;
}

export const getAdminPendingCounts = cache(async (): Promise<AdminPendingCounts> => {
  const supabase = await createClient();
  // The location picked in the top bar: only that place's people (country, and state / city when picked).
  const geo = await getLocationScope();
  // (Typed loosely on purpose: Supabase's query types get too deep to follow through a generic helper.)
  type Narrow = { eq: (c: string, v: string) => unknown; in: (c: string, v: string[]) => unknown };
  const where = <Q>(q: Q, countryCol: string, idCol: string): Q => {
    let out = q as unknown as Narrow;
    if (geo.country) out = out.eq(countryCol, geo.country) as Narrow;
    if (geo.ids) out = out.in(idCol, geo.ids) as Narrow;
    return out as unknown as Q;
  };
  const owned = <C extends string>(cols: C, join: string): C => (geo.country ? ((cols + ", " + join) as C) : cols);
  const [approvals, verifications, withdrawals, openTickets, onsiteReviews] = await Promise.all([
    where(supabase.from("profiles").select("id", { count: "exact", head: true }).eq("status", "pending_approval"), "country", "id"),
    where(supabase.from("creator_profiles").select(owned("profile_id", "profiles!inner(country)"), { count: "exact", head: true }).eq("verification_status", "pending"), "profiles.country", "profile_id"),
    where(supabase.from("withdrawal_requests").select(owned("id", "profiles!withdrawal_requests_creator_id_fkey!inner(country)"), { count: "exact", head: true }).eq("status", "pending"), "profiles.country", "creator_id"),
    where(
      supabase.from("support_tickets").select(owned("id", "owner:profiles!profile_id!inner(country)"), { count: "exact", head: true }).in("status", ["open", "in_progress"]).eq("last_reply_by_staff", false),
      "owner.country",
      "profile_id",
    ),
    // On-site sales have no customer account, so the place picked in the top bar doesn't narrow them.
    supabase.from("referral_sales").select("id", { count: "exact", head: true }).eq("source", "onsite").eq("level", 0).eq("status", "pending"),
  ]);
  return {
    approvals: approvals.count ?? 0,
    verifications: verifications.count ?? 0,
    withdrawals: withdrawals.count ?? 0,
    openTickets: openTickets.count ?? 0,
    onsiteReviews: onsiteReviews.count ?? 0,
  };
});

export interface AdminProfileLite {
  id: string;
  account_type: AccountType;
  status: AccountStatus;
  full_name: string | null;
  business_name: string | null;
  username: string | null;
  country?: string | null;
  /** Profile photo, or the brand logo; filled in by getProfilesMap. */
  avatar_url?: string | null;
}

/** Role label that distinguishes Brand / Agency / Agent (all "brand" accounts). */
export function accountLabel(p: { account_type: AccountType; metadata?: Record<string, unknown> | null }): string {
  if (p.account_type === "brand" || p.account_type === "agency") {
    return BUSINESS_TYPE_LABEL[p.account_type === "agency" ? "agency" : businessTypeOf(p.metadata)];
  }
  return ROLE_LABEL[p.account_type];
}

export function displayName(p: Pick<AdminProfileLite, "full_name" | "business_name" | "username"> | null | undefined): string {
  if (!p) return "Unknown user";
  return p.business_name || p.full_name || (p.username ? `@${p.username}` : "Unnamed user");
}

/** id → profile photo (a brand's logo when it has no personal photo), for the avatars in admin tables. */
export async function getPhotosMap(ids: (string | null | undefined)[]): Promise<Map<string, string>> {
  const unique = Array.from(new Set(ids.filter((id): id is string => !!id)));
  if (unique.length === 0) return new Map();
  const supabase = await createClient();
  const [{ data: people }, { data: brands }] = await Promise.all([
    supabase.from("creator_profiles").select("profile_id, avatar_url").in("profile_id", unique),
    supabase.from("brand_profiles").select("profile_id, logo_url").in("profile_id", unique),
  ]);
  const map = new Map<string, string>();
  for (const b of (brands ?? []) as { profile_id: string; logo_url: string | null }[]) if (b.logo_url) map.set(b.profile_id, b.logo_url);
  for (const p of (people ?? []) as { profile_id: string; avatar_url: string | null }[]) if (p.avatar_url) map.set(p.profile_id, p.avatar_url);
  return map;
}

/** id → lightweight profile (with its photo), for labelling rows that reference users. */
export async function getProfilesMap(ids: (string | null | undefined)[]): Promise<Map<string, AdminProfileLite>> {
  const unique = Array.from(new Set(ids.filter((id): id is string => !!id)));
  if (unique.length === 0) return new Map();
  const supabase = await createClient();
  const [{ data }, photos] = await Promise.all([
    supabase.from("profiles").select("id, account_type, status, full_name, business_name, username, country").in("id", unique),
    getPhotosMap(unique),
  ]);
  return new Map(((data ?? []) as AdminProfileLite[]).map((p) => [p.id, { ...p, avatar_url: photos.get(p.id) ?? null }]));
}

/** id → e-mail. E-mail lives only in auth.users, so this needs the service role. */
export async function getEmailsMap(ids: string[]): Promise<Map<string, string>> {
  const unique = Array.from(new Set(ids)).slice(0, 100);
  const admin = createAdminClient();
  const results = await Promise.all(unique.map((id) => admin.auth.admin.getUserById(id)));
  const map = new Map<string, string>();
  results.forEach((r, i) => {
    const email = r.data.user?.email;
    if (email) map.set(unique[i], email);
  });
  return map;
}

export interface AuthInfo {
  email: string | null;
  invitedAt: string | null;
  /** True once they've confirmed their e-mail / accepted the invite. */
  confirmed: boolean;
  lastSignInAt: string | null;
}

/** id → login details from auth.users (e-mail, invite + sign-in state). */
export async function getAuthInfoMap(ids: string[]): Promise<Map<string, AuthInfo>> {
  const unique = Array.from(new Set(ids)).slice(0, 100);
  const admin = createAdminClient();
  const results = await Promise.all(unique.map((id) => admin.auth.admin.getUserById(id)));
  const map = new Map<string, AuthInfo>();
  results.forEach((r, i) => {
    const u = r.data.user;
    if (!u) return;
    map.set(unique[i], {
      email: u.email ?? null,
      invitedAt: u.invited_at ?? null,
      confirmed: !!u.email_confirmed_at,
      lastSignInAt: u.last_sign_in_at ?? null,
    });
  });
  return map;
}

export const ACCOUNT_STATUS_TONE: Record<AccountStatus, string> = {
  pending_verification: "neutral",
  pending_approval: "warning",
  active: "success",
  suspended: "danger",
  rejected: "danger",
  deactivated: "neutral",
};

export const ACCOUNT_STATUS_LABEL: Record<AccountStatus, string> = {
  pending_verification: "Pending Verification",
  pending_approval: "Pending Approval",
  active: "Active",
  suspended: "Suspended",
  rejected: "Rejected",
  deactivated: "Deactivated",
};

export function humanize(value: string | null | undefined): string {
  if (!value) return "—";
  return value.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

/** Parses a ?page= search param into a safe 1-based page number. */
export function pageFrom(raw: string | undefined): number {
  const n = Number(raw);
  return Number.isFinite(n) && n >= 1 ? Math.floor(n) : 1;
}

/** ISO bounds for a ?from=&to= (YYYY-MM-DD) date filter; `to` is inclusive. */
export function dateRange(from?: string, to?: string): { fromIso: string | null; toIso: string | null } {
  const valid = (d?: string) => (d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : null);
  const f = valid(from);
  const t = valid(to);
  return {
    fromIso: f ? new Date(`${f}T00:00:00`).toISOString() : null,
    toIso: t ? new Date(`${t}T23:59:59.999`).toISOString() : null,
  };
}

/** Route ids are interpolated into PostgREST filters — only accept real UUIDs. */
export function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

/** Strips characters that would break PostgREST's or()/ilike filter syntax. */
export function sanitizeSearch(q: string | undefined): string {
  return (q ?? "").replace(/[,()*%\\]/g, " ").trim().slice(0, 60);
}
