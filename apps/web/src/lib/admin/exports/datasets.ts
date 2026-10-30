import "server-only";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { rangeBounds } from "@/lib/date-range";
import { accountLabel, humanize, sanitizeSearch } from "@/lib/admin/data";
import { toAdmin, fromAdmin } from "@/lib/format";
import { countryName, datasetByKey, type Cell, type ExportColumn, type ExportFilters, type Row } from "@/lib/admin/exports/meta";

// The database side of Admin → Data Export. Each list is read page by page
// (up to MAX_ROWS), the people behind the rows are looked up once, and the
// country / place / amount / search filters are applied to the result, so
// every list answers to the same filters in the same way.

export const MAX_ROWS = 20_000;

interface Geo {
  id: string;
  name: string;
  type: string;
  status: string;
  countryCode: string;
  country: string;
  location: string;
  mobile: string;
  category: string;
  plan: string;
  planExpires: string | null;
  credits: number;
  walletInr: number;
  referralCode: string;
  createdAt: string;
}

type Db = Awaited<ReturnType<typeof createClient>>;
type Page<T> = PromiseLike<{ data: T[] | null; error?: { message: string } | null }>;

/** Reads a table page by page until it ends or MAX_ROWS rows are in. */
async function fetchAll<T>(page: (from: number, to: number) => Page<T>): Promise<{ rows: T[]; capped: boolean }> {
  const rows: T[] = [];
  for (let from = 0; from < MAX_ROWS; from += 1000) {
    const { data, error } = await page(from, from + 999);
    // A failed read must not look like an empty list.
    if (error) throw new Error(error.message);
    rows.push(...(data ?? []));
    if ((data?.length ?? 0) < 1000) return { rows, capped: false };
  }
  return { rows, capped: true };
}

async function inChunks<T>(ids: string[], run: (chunk: string[]) => Page<T>, size = 150): Promise<T[]> {
  const out: T[] = [];
  const unique = Array.from(new Set(ids));
  for (let i = 0; i < unique.length; i += size) {
    const { data, error } = await run(unique.slice(i, i + size));
    if (error) throw new Error(error.message);
    out.push(...(data ?? []));
  }
  return out;
}

interface ProfileRow {
  id: string;
  account_type: string;
  status: string;
  full_name: string | null;
  business_name: string | null;
  username: string | null;
  mobile: string | null;
  category: string | null;
  country: string | null;
  metadata: Record<string, unknown> | null;
  wallet_balance: number | null;
  credits: number | null;
  membership_plan: string | null;
  membership_expires_at: string | null;
  referral_code: string | null;
  created_at: string;
}

const PROFILE_COLUMNS = "id, account_type, status, full_name, business_name, username, mobile, category, country, metadata, wallet_balance, credits, membership_plan, membership_expires_at, referral_code, created_at";

function toGeo(p: ProfileRow, place: string): Geo {
  return {
    id: p.id,
    name: p.business_name || p.full_name || (p.username ? `@${p.username}` : "Unnamed user"),
    type: accountLabel({ account_type: p.account_type as never, metadata: p.metadata }),
    status: p.status,
    countryCode: p.country ?? "",
    country: p.country ? countryName(p.country) : "",
    location: place,
    mobile: p.mobile ?? "",
    category: p.category ?? "",
    plan: p.membership_plan ?? "",
    planExpires: p.membership_expires_at,
    credits: Number(p.credits ?? 0),
    walletInr: Number(p.wallet_balance ?? 0),
    referralCode: p.referral_code ?? "",
    createdAt: p.created_at,
  };
}

/** Where people are: a creator's profile location or a brand's headquarters. */
async function placesFor(db: Db, ids: string[]): Promise<Map<string, string>> {
  const [creators, brands] = await Promise.all([
    inChunks<{ profile_id: string; location: string | null }>(ids, (c) => db.from("creator_profiles").select("profile_id, location").in("profile_id", c)),
    inChunks<{ profile_id: string; headquarters: string | null }>(ids, (c) => db.from("brand_profiles").select("profile_id, headquarters").in("profile_id", c)),
  ]);
  const map = new Map<string, string>();
  for (const r of creators) if (r.location) map.set(r.profile_id, r.location);
  for (const r of brands) if (r.headquarters) map.set(r.profile_id, r.headquarters);
  return map;
}

async function geoFor(db: Db, ids: (string | null | undefined)[]): Promise<Map<string, Geo>> {
  const list = ids.filter((x): x is string => !!x);
  const [profiles, places] = await Promise.all([inChunks<ProfileRow>(list, (c) => db.from("profiles").select(PROFILE_COLUMNS).in("id", c)), placesFor(db, list)]);
  return new Map(profiles.map((p) => [p.id, toGeo(p, places.get(p.id) ?? "")]));
}

const low = (s: string) => s.toLowerCase();

/** Country, state and city: the person's country must match; state and city are looked for in the place text. */
function placeOk(f: ExportFilters, geo: Geo | undefined, ...extraPlaces: string[]): boolean {
  if (f.country && geo?.countryCode !== f.country) return false;
  const text = low([geo?.location ?? "", ...extraPlaces].join(" | "));
  if (f.state && !text.includes(low(f.state))) return false;
  if (f.city && !text.includes(low(f.city))) return false;
  return true;
}

const amountOk = (f: ExportFilters, inr: number | null): boolean => {
  if (f.min && (inr ?? 0) < fromAdmin(Number(f.min))) return false;
  if (f.max && (inr ?? 0) > fromAdmin(Number(f.max))) return false;
  return true;
};

const day = (iso: string | null | undefined) => (iso ? iso.slice(0, 10) : null);
const money = (inr: number | null | undefined) => (inr === null || inr === undefined ? null : toAdmin(Number(inr)));

export interface ExportData {
  columns: ExportColumn[];
  rows: Row[];
  capped: boolean;
}

interface Plan<T> {
  fetch: (db: Db, from: number, to: number, f: ExportFilters) => Page<T>;
  /** Whose country and place the row belongs to. */
  subject: (r: T) => string | null;
  /** Other people to look up for the row's labels. */
  also?: (r: T) => (string | null)[];
  places?: (r: T) => string[];
  amountInr?: (r: T) => number | null;
  haystack: (r: T, geo: Map<string, Geo>, ctx: Ctx) => string;
  prepare?: (db: Db, rows: T[]) => Promise<Ctx>;
  out: (r: T, geo: Map<string, Geo>, ctx: Ctx) => Row;
}
type Ctx = Record<string, Map<string, unknown>>;

/** The one shape every list goes through: read, look up people, filter, label. */
async function run<T>(db: Db, f: ExportFilters, plan: Plan<T>): Promise<{ rows: Row[]; capped: boolean }> {
  const { rows: raw, capped } = await fetchAll<T>((from, to) => plan.fetch(db, from, to, f));
  const geo = await geoFor(db, raw.flatMap((r) => [plan.subject(r), ...(plan.also?.(r) ?? [])]));
  const ctx = plan.prepare ? await plan.prepare(db, raw) : {};
  const needle = low(sanitizeSearch(f.search));
  const rows = raw
    .filter((r) => {
      const subject = plan.subject(r);
      if (!placeOk(f, subject ? geo.get(subject) : undefined, ...(plan.places?.(r) ?? []))) return false;
      if (plan.amountInr && !amountOk(f, plan.amountInr(r))) return false;
      return !needle || low(plan.haystack(r, geo, ctx)).includes(needle);
    })
    .map((r) => plan.out(r, geo, ctx));
  return { rows, capped };
}

/** The period filter on a date column. */
function withPeriod<Q extends { gte: (c: string, v: string) => Q; lt: (c: string, v: string) => Q }>(q: Q, col: string, f: ExportFilters): Q {
  const { fromIso, toIso } = rangeBounds(f.range, new Date(), f.from, f.to);
  let out = q;
  if (fromIso) out = out.gte(col, fromIso);
  if (toIso) out = out.lt(col, toIso);
  return out;
}

const nm = (geo: Map<string, Geo>, id: string | null | undefined) => (id ? (geo.get(id)?.name ?? "Unknown user") : "");
const ty = (geo: Map<string, Geo>, id: string | null | undefined) => (id ? (geo.get(id)?.type ?? "") : "");
const co = (geo: Map<string, Geo>, id: string | null | undefined) => (id ? (geo.get(id)?.country ?? "") : "");

// ---------------------------------------------------------------------------

async function users(db: Db, f: ExportFilters): Promise<{ rows: Row[]; capped: boolean }> {
  const needle = sanitizeSearch(f.search);
  const { rows: raw, capped } = await fetchAll<ProfileRow>((from, to) => {
    let q = db.from("profiles").select(PROFILE_COLUMNS).neq("account_type", "admin").order("created_at", { ascending: false });
    q = withPeriod(q, "created_at", f);
    if (f.status) q = q.eq("status", f.status);
    if (f.country) q = q.eq("country", f.country);
    if (needle) q = q.or(`full_name.ilike.%${needle}%,business_name.ilike.%${needle}%,username.ilike.%${needle}%,mobile.ilike.%${needle}%`);
    return q.range(from, to);
  });
  const places = await placesFor(db, raw.map((p) => p.id));
  // E-mail only exists on the login record, so it is read with the service role.
  const emails = new Map<string, string>();
  const admin = createAdminClient();
  for (let page = 1; page <= 20; page++) {
    const { data } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
    for (const u of data?.users ?? []) if (u.email) emails.set(u.id, u.email);
    if ((data?.users.length ?? 0) < 1000) break;
  }
  const rows = raw
    .map((p) => toGeo(p, places.get(p.id) ?? ""))
    .filter((g) => (!f.accountType || g.type.toLowerCase() === f.accountType) && placeOk(f, g))
    .map<Row>((g) => ({
      name: g.name,
      type: g.type,
      status: humanize(g.status),
      email: emails.get(g.id) ?? "",
      mobile: g.mobile,
      country: g.country,
      location: g.location,
      category: g.category,
      plan: g.plan,
      plan_expires: day(g.planExpires),
      credits: g.credits,
      wallet: money(g.walletInr),
      referral_code: g.referralCode,
      joined: day(g.createdAt),
    }));
  return { rows, capped };
}

interface CampaignRow {
  id: string;
  brand_id: string;
  title: string;
  campaign_type: string | null;
  category: string | null;
  status: string;
  budget: number | null;
  creator_slots: number | null;
  platforms: string[] | string | null;
  location: string | null;
  start_date: string | null;
  application_deadline: string | null;
  created_at: string;
}

const campaigns = (db: Db, f: ExportFilters) =>
  run<CampaignRow>(db, f, {
    fetch: (d, from, to, fl) => {
      let q = d.from("campaigns").select("id, brand_id, title, campaign_type, category, status, budget, creator_slots, platforms, location, start_date, application_deadline, created_at").order("created_at", { ascending: false });
      q = withPeriod(q, "created_at", fl);
      if (fl.status) q = q.eq("status", fl.status);
      return q.range(from, to);
    },
    subject: (r) => r.brand_id,
    places: (r) => [r.location ?? ""],
    amountInr: (r) => (r.budget === null ? null : Number(r.budget)),
    haystack: (r, geo) => `${r.title} ${nm(geo, r.brand_id)}`,
    prepare: async (d, rows) => {
      const apps = await inChunks<{ campaign_id: string }>(rows.map((r) => r.id), (c) => d.from("campaign_applications").select("campaign_id").in("campaign_id", c).limit(5000));
      const counts = new Map<string, number>();
      for (const a of apps) counts.set(a.campaign_id, (counts.get(a.campaign_id) ?? 0) + 1);
      return { applications: counts };
    },
    out: (r, geo, ctx) => ({
      title: r.title,
      brand: nm(geo, r.brand_id),
      country: co(geo, r.brand_id),
      type: humanize(r.campaign_type),
      category: r.category ?? "",
      status: humanize(r.status),
      budget: money(r.budget),
      slots: r.creator_slots,
      applications: (ctx.applications.get(r.id) as number | undefined) ?? 0,
      platforms: Array.isArray(r.platforms) ? r.platforms.join(", ") : (r.platforms ?? ""),
      location: r.location ?? "",
      start: day(r.start_date),
      deadline: day(r.application_deadline),
      created: day(r.created_at),
    }),
  });

interface CollabRow {
  id: string;
  campaign_id: string | null;
  brand_id: string;
  creator_id: string;
  stage: string;
  amount: number | null;
  deadline: string | null;
  platform: string | null;
  created_at: string;
}

const collaborations = (db: Db, f: ExportFilters) =>
  run<CollabRow>(db, f, {
    fetch: (d, from, to, fl) => {
      let q = d.from("collaborations").select("id, campaign_id, brand_id, creator_id, stage, amount, deadline, platform, created_at").order("created_at", { ascending: false });
      q = withPeriod(q, "created_at", fl);
      if (fl.status) q = q.eq("stage", fl.status);
      return q.range(from, to);
    },
    subject: (r) => r.brand_id,
    also: (r) => [r.creator_id],
    amountInr: (r) => (r.amount === null ? null : Number(r.amount)),
    haystack: (r, geo, ctx) => `${nm(geo, r.brand_id)} ${nm(geo, r.creator_id)} ${(ctx.titles.get(r.campaign_id ?? "") as string | undefined) ?? ""}`,
    prepare: async (d, rows) => {
      const found = await inChunks<{ id: string; title: string }>(rows.map((r) => r.campaign_id).filter((x): x is string => !!x), (c) => d.from("campaigns").select("id, title").in("id", c));
      return { titles: new Map(found.map((c) => [c.id, c.title])) };
    },
    out: (r, geo, ctx) => ({
      brand: nm(geo, r.brand_id),
      creator: nm(geo, r.creator_id),
      country: co(geo, r.brand_id),
      campaign: (ctx.titles.get(r.campaign_id ?? "") as string | undefined) ?? "Direct invitation",
      stage: humanize(r.stage),
      amount: money(r.amount),
      platform: r.platform ?? "",
      deadline: day(r.deadline),
      created: day(r.created_at),
    }),
  });

interface WalletRow {
  profile_id: string;
  type: string;
  description: string | null;
  amount: number;
  direction: string;
  created_at: string;
}

const wallet = (db: Db, f: ExportFilters) =>
  run<WalletRow>(db, f, {
    fetch: (d, from, to, fl) => withPeriod(d.from("wallet_transactions").select("profile_id, type, description, amount, direction, created_at").order("created_at", { ascending: false }), "created_at", fl).range(from, to),
    subject: (r) => r.profile_id,
    amountInr: (r) => Number(r.amount),
    haystack: (r, geo) => `${nm(geo, r.profile_id)} ${r.description ?? ""} ${r.type}`,
    out: (r, geo) => ({ date: r.created_at, user: nm(geo, r.profile_id), account: ty(geo, r.profile_id), country: co(geo, r.profile_id), type: humanize(r.type), description: r.description ?? "", direction: humanize(r.direction), amount: money(r.amount) }),
  });

interface CreditRow {
  profile_id: string;
  type: string;
  description: string | null;
  amount: number;
  direction: string;
  price_inr: number | null;
  created_at: string;
}

const credits = (db: Db, f: ExportFilters) =>
  run<CreditRow>(db, f, {
    fetch: (d, from, to, fl) => withPeriod(d.from("credit_transactions").select("profile_id, type, description, amount, direction, price_inr, created_at").order("created_at", { ascending: false }), "created_at", fl).range(from, to),
    subject: (r) => r.profile_id,
    amountInr: (r) => (r.price_inr === null ? null : Number(r.price_inr)),
    haystack: (r, geo) => `${nm(geo, r.profile_id)} ${r.description ?? ""} ${r.type}`,
    out: (r, geo) => ({ date: r.created_at, user: nm(geo, r.profile_id), account: ty(geo, r.profile_id), country: co(geo, r.profile_id), type: humanize(r.type), description: r.description ?? "", direction: humanize(r.direction), credits: Number(r.amount), paid: money(r.price_inr) }),
  });

interface MembershipRow {
  profile_id: string;
  plan_name: string;
  price_inr: number;
  starts_at: string;
  expires_at: string;
  source: string | null;
  created_at: string;
}

const memberships = (db: Db, f: ExportFilters) =>
  run<MembershipRow>(db, f, {
    fetch: (d, from, to, fl) => withPeriod(d.from("membership_subscriptions").select("profile_id, plan_name, price_inr, starts_at, expires_at, source, created_at").order("created_at", { ascending: false }), "created_at", fl).range(from, to),
    subject: (r) => r.profile_id,
    amountInr: (r) => Number(r.price_inr),
    haystack: (r, geo) => `${nm(geo, r.profile_id)} ${r.plan_name}`,
    out: (r, geo) => ({ user: nm(geo, r.profile_id), account: ty(geo, r.profile_id), country: co(geo, r.profile_id), plan: r.plan_name, price: money(r.price_inr), source: r.source === "admin" ? "Assigned by admin" : "Self purchase", starts: day(r.starts_at), expires: day(r.expires_at), created: day(r.created_at) }),
  });

interface PaymentRow {
  profile_id: string;
  purpose: string;
  amount_inr: number;
  status: string;
  order_id: string | null;
  payment_id: string | null;
  created_at: string;
}

const payments = (db: Db, f: ExportFilters) =>
  run<PaymentRow>(db, f, {
    fetch: (d, from, to, fl) => {
      let q = d.from("razorpay_payments").select("profile_id, purpose, amount_inr, status, order_id, payment_id, created_at").order("created_at", { ascending: false });
      q = withPeriod(q, "created_at", fl);
      if (fl.status) q = q.eq("status", fl.status);
      return q.range(from, to);
    },
    subject: (r) => r.profile_id,
    amountInr: (r) => Number(r.amount_inr),
    haystack: (r, geo) => `${nm(geo, r.profile_id)} ${r.order_id ?? ""} ${r.payment_id ?? ""}`,
    out: (r, geo) => ({ date: r.created_at, user: nm(geo, r.profile_id), account: ty(geo, r.profile_id), country: co(geo, r.profile_id), purpose: humanize(r.purpose), amount: money(r.amount_inr), status: r.status === "created" ? "Not completed" : humanize(r.status), order: r.order_id ?? "", payment: r.payment_id ?? "" }),
  });

interface WithdrawalRow {
  creator_id: string;
  amount: number;
  payout_method: string | null;
  status: string;
  admin_note: string | null;
  requested_at: string;
  processed_at: string | null;
}

const withdrawals = (db: Db, f: ExportFilters) =>
  run<WithdrawalRow>(db, f, {
    fetch: (d, from, to, fl) => {
      let q = d.from("withdrawal_requests").select("creator_id, amount, payout_method, status, admin_note, requested_at, processed_at").order("requested_at", { ascending: false });
      q = withPeriod(q, "requested_at", fl);
      if (fl.status) q = q.eq("status", fl.status);
      return q.range(from, to);
    },
    subject: (r) => r.creator_id,
    amountInr: (r) => Number(r.amount),
    haystack: (r, geo) => nm(geo, r.creator_id),
    out: (r, geo) => ({ creator: nm(geo, r.creator_id), country: co(geo, r.creator_id), amount: money(r.amount), method: (r.payout_method ?? "").toUpperCase(), status: humanize(r.status), note: r.admin_note ?? "", requested: day(r.requested_at), processed: day(r.processed_at) }),
  });

interface TicketRow {
  profile_id: string;
  subject: string;
  category: string | null;
  priority: string | null;
  status: string;
  created_at: string;
}

const tickets = (db: Db, f: ExportFilters) =>
  run<TicketRow>(db, f, {
    fetch: (d, from, to, fl) => {
      let q = d.from("support_tickets").select("profile_id, subject, category, priority, status, created_at").order("created_at", { ascending: false });
      q = withPeriod(q, "created_at", fl);
      if (fl.status) q = q.eq("status", fl.status);
      return q.range(from, to);
    },
    subject: (r) => r.profile_id,
    haystack: (r, geo) => `${r.subject} ${nm(geo, r.profile_id)}`,
    out: (r, geo) => ({ subject: r.subject, user: nm(geo, r.profile_id), account: ty(geo, r.profile_id), country: co(geo, r.profile_id), category: humanize(r.category), priority: humanize(r.priority), status: humanize(r.status), created: day(r.created_at) }),
  });

interface ReferralRow {
  sales_id: string;
  customer_id: string | null;
  customer_name: string | null;
  item_label: string | null;
  sale_amount: number;
  commission_pct: number | null;
  commission_amount: number | null;
  status: string;
  created_at: string;
}

const referrals = (db: Db, f: ExportFilters) =>
  run<ReferralRow>(db, f, {
    fetch: (d, from, to, fl) => {
      let q = d.from("referral_sales").select("sales_id, customer_id, customer_name, item_label, sale_amount, commission_pct, commission_amount, status, created_at").order("created_at", { ascending: false });
      q = withPeriod(q, "created_at", fl);
      if (fl.status) q = q.eq("status", fl.status);
      return q.range(from, to);
    },
    subject: (r) => r.customer_id,
    also: (r) => [r.sales_id],
    amountInr: (r) => Number(r.sale_amount),
    haystack: (r, geo) => `${nm(geo, r.sales_id)} ${r.customer_name ?? ""} ${nm(geo, r.customer_id)}`,
    out: (r, geo) => ({
      agent: nm(geo, r.sales_id),
      customer: r.customer_name || nm(geo, r.customer_id),
      country: co(geo, r.customer_id),
      item: r.item_label ?? "",
      sale: money(r.sale_amount),
      pct: r.commission_pct === null ? null : Number(r.commission_pct),
      commission: money(r.commission_amount),
      status: humanize(r.status),
      created: day(r.created_at),
    }),
  });

const LOADERS: Record<string, (db: Db, f: ExportFilters) => Promise<{ rows: Row[]; capped: boolean }>> = { users, campaigns, collaborations, wallet, credits, memberships, payments, withdrawals, tickets, referrals };

/** The rows of one list for these filters, with the columns the admin chose (all default columns when none). */
export async function loadDataset(key: string, f: ExportFilters, columnKeys?: string[], client?: Db): Promise<ExportData | null> {
  const meta = datasetByKey(key);
  const loader = LOADERS[key];
  if (!meta || !loader) return null;
  const db = client ?? (await createClient());
  const { rows, capped } = await loader(db, f);
  const chosen = columnKeys?.length ? meta.columns.filter((c) => columnKeys.includes(c.key)) : meta.columns.filter((c) => !c.off);
  return { columns: chosen.length ? chosen : meta.columns.filter((c) => !c.off), rows, capped };
}

export type { Cell };
