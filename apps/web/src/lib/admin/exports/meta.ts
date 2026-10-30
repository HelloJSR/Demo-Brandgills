import type { IconName } from "@/components/icons/Icon";
import { DATE_RANGES, type DateRangeKey } from "@/lib/date-range";
import { COUNTRY_OPTIONS } from "@/lib/currency";
import { COLLAB_STAGES } from "@brandgills/shared";

// Admin → Data Export: what can be exported and which filters each list takes.
// This file is safe to use in the browser; the code that reads the database is
// in datasets.ts (server only).

export type ColKind = "text" | "number" | "money" | "date" | "datetime";

export interface ExportColumn {
  key: string;
  label: string;
  kind?: ColKind;
  /** Relative width in the PDF. */
  w?: number;
  /** Shown by default; the others can be switched on. */
  off?: boolean;
}

export type Cell = string | number | null;
export type Row = Record<string, Cell>;

export interface ExportFilters {
  range: DateRangeKey;
  from: string;
  to: string;
  country: string;
  state: string;
  city: string;
  status: string;
  accountType: string;
  search: string;
  /** Amounts in the admin currency, as typed. */
  min: string;
  max: string;
}

export const EMPTY_FILTERS: ExportFilters = { range: "all", from: "", to: "", country: "", state: "", city: "", status: "", accountType: "", search: "", min: "", max: "" };

export interface DatasetMeta {
  key: string;
  label: string;
  description: string;
  icon: IconName;
  /** What the period filter is applied to. */
  dateLabel: string;
  columns: ExportColumn[];
  statuses?: { value: string; label: string }[];
  accountTypes?: boolean;
  amount?: boolean;
  searchHint: string;
}

const money = (key: string, label: string, extra: Partial<ExportColumn> = {}): ExportColumn => ({ key, label: `${label} (AED)`, kind: "money", w: 1.1, ...extra });

export const DATASETS: DatasetMeta[] = [
  {
    key: "users",
    label: "Users & accounts",
    description: "Creators, brands, agencies and sales team: contact, country, plan and balances.",
    icon: "users",
    dateLabel: "Joined",
    searchHint: "Name, business, username or mobile",
    accountTypes: true,
    statuses: [
      { value: "active", label: "Active" },
      { value: "pending_approval", label: "Pending approval" },
      { value: "pending_verification", label: "Pending verification" },
      { value: "suspended", label: "Suspended" },
      { value: "rejected", label: "Rejected" },
      { value: "deactivated", label: "Deactivated" },
    ],
    columns: [
      { key: "name", label: "Name", w: 1.6 },
      { key: "type", label: "Account type", w: 1 },
      { key: "status", label: "Status", w: 1 },
      { key: "email", label: "Email", w: 2 },
      { key: "mobile", label: "Mobile", w: 1.2 },
      { key: "country", label: "Country", w: 1.1 },
      { key: "location", label: "Location", w: 1.5 },
      { key: "category", label: "Category / niche", w: 1.2, off: true },
      { key: "plan", label: "Membership plan", w: 1.2 },
      { key: "plan_expires", label: "Plan expires", kind: "date", w: 1 },
      { key: "credits", label: "Credits", kind: "number", w: 0.7 },
      money("wallet", "Wallet", { off: true }),
      { key: "referral_code", label: "Referral code", w: 1, off: true },
      { key: "joined", label: "Joined", kind: "date", w: 1 },
    ],
  },
  {
    key: "campaigns",
    label: "Campaigns",
    description: "Every campaign brief with its brand, budget, location and applications.",
    icon: "campaigns",
    dateLabel: "Created",
    searchHint: "Campaign title or brand",
    amount: true,
    statuses: [
      { value: "draft", label: "Draft" },
      { value: "published", label: "Published" },
      { value: "applications_open", label: "Applications open" },
      { value: "in_progress", label: "In progress" },
      { value: "completed", label: "Completed" },
      { value: "cancelled", label: "Cancelled" },
    ],
    columns: [
      { key: "title", label: "Campaign", w: 2 },
      { key: "brand", label: "Brand", w: 1.5 },
      { key: "country", label: "Brand country", w: 1.1 },
      { key: "type", label: "Type", w: 1 },
      { key: "category", label: "Niche", w: 1, off: true },
      { key: "status", label: "Status", w: 1 },
      money("budget", "Budget"),
      { key: "slots", label: "Creator slots", kind: "number", w: 0.7, off: true },
      { key: "applications", label: "Applications", kind: "number", w: 0.8 },
      { key: "platforms", label: "Platforms", w: 1.3, off: true },
      { key: "location", label: "Location", w: 1.4 },
      { key: "start", label: "Starts", kind: "date", w: 1, off: true },
      { key: "deadline", label: "Apply by", kind: "date", w: 1, off: true },
      { key: "created", label: "Created", kind: "date", w: 1 },
    ],
  },
  {
    key: "collaborations",
    label: "Collaborations",
    description: "Brand and creator pairs, the stage they are at and the agreed amount.",
    icon: "collab",
    dateLabel: "Started",
    searchHint: "Brand, creator or campaign",
    amount: true,
    statuses: COLLAB_STAGES.map((s) => ({ value: s, label: s.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase()) })),
    columns: [
      { key: "brand", label: "Brand", w: 1.6 },
      { key: "creator", label: "Creator", w: 1.6 },
      { key: "country", label: "Brand country", w: 1.1 },
      { key: "campaign", label: "Campaign", w: 1.8 },
      { key: "stage", label: "Stage", w: 1.1 },
      money("amount", "Amount"),
      { key: "platform", label: "Platform", w: 1 },
      { key: "deadline", label: "Deadline", kind: "date", w: 1, off: true },
      { key: "created", label: "Started", kind: "date", w: 1 },
    ],
  },
  {
    key: "wallet",
    label: "Wallet transactions",
    description: "Money in and out of wallets: escrow deposits, payments and payouts.",
    icon: "wallet",
    dateLabel: "Date",
    searchHint: "User or description",
    amount: true,
    columns: [
      { key: "date", label: "Date", kind: "datetime", w: 1.2 },
      { key: "user", label: "User", w: 1.6 },
      { key: "account", label: "Account type", w: 1 },
      { key: "country", label: "Country", w: 1.1 },
      { key: "type", label: "Type", w: 1.2 },
      { key: "description", label: "Description", w: 2.4 },
      { key: "direction", label: "Direction", w: 0.8 },
      money("amount", "Amount"),
    ],
  },
  {
    key: "credits",
    label: "Credit purchases & usage",
    description: "Credits bought, spent on unlocks and included with memberships.",
    icon: "coin",
    dateLabel: "Date",
    searchHint: "User or description",
    amount: true,
    columns: [
      { key: "date", label: "Date", kind: "datetime", w: 1.2 },
      { key: "user", label: "User", w: 1.6 },
      { key: "account", label: "Account type", w: 1 },
      { key: "country", label: "Country", w: 1.1 },
      { key: "type", label: "Type", w: 1.2 },
      { key: "description", label: "Description", w: 2.4 },
      { key: "direction", label: "Direction", w: 0.8 },
      { key: "credits", label: "Credits", kind: "number", w: 0.7 },
      money("paid", "Paid"),
    ],
  },
  {
    key: "memberships",
    label: "Memberships sold",
    description: "Every membership activation with the plan, price paid and validity.",
    icon: "loyalty",
    dateLabel: "Activated",
    searchHint: "Member or plan name",
    amount: true,
    columns: [
      { key: "user", label: "Member", w: 1.7 },
      { key: "account", label: "Account type", w: 1 },
      { key: "country", label: "Country", w: 1.1 },
      { key: "plan", label: "Plan", w: 1.4 },
      money("price", "Price paid"),
      { key: "source", label: "Source", w: 1 },
      { key: "starts", label: "Starts", kind: "date", w: 1 },
      { key: "expires", label: "Expires", kind: "date", w: 1 },
      { key: "created", label: "Activated", kind: "date", w: 1, off: true },
    ],
  },
  {
    key: "payments",
    label: "Online payments",
    description: "Online card payments (Stripe; older ones Razorpay) for credits, memberships and wallet top-ups.",
    icon: "dirham",
    dateLabel: "Created",
    searchHint: "User, order or payment id",
    amount: true,
    statuses: [
      { value: "paid", label: "Paid" },
      { value: "created", label: "Not completed" },
      { value: "failed", label: "Failed" },
    ],
    columns: [
      { key: "date", label: "Date", kind: "datetime", w: 1.2 },
      { key: "user", label: "User", w: 1.6 },
      { key: "account", label: "Account type", w: 1 },
      { key: "country", label: "Country", w: 1.1 },
      { key: "purpose", label: "For", w: 1 },
      money("amount", "Amount"),
      { key: "status", label: "Status", w: 0.9 },
      { key: "order", label: "Order id", w: 1.6, off: true },
      { key: "payment", label: "Payment id", w: 1.6, off: true },
    ],
  },
  {
    key: "withdrawals",
    label: "Payout requests",
    description: "Creator withdrawal requests and how they were settled.",
    icon: "download",
    dateLabel: "Requested",
    searchHint: "Creator name",
    amount: true,
    statuses: [
      { value: "pending", label: "Pending" },
      { value: "paid", label: "Paid" },
      { value: "rejected", label: "Rejected" },
    ],
    columns: [
      { key: "creator", label: "Creator", w: 1.7 },
      { key: "country", label: "Country", w: 1.1 },
      money("amount", "Amount"),
      { key: "method", label: "Method", w: 0.9 },
      { key: "status", label: "Status", w: 0.9 },
      { key: "note", label: "Admin note", w: 1.8, off: true },
      { key: "requested", label: "Requested", kind: "date", w: 1 },
      { key: "processed", label: "Processed", kind: "date", w: 1 },
    ],
  },
  {
    key: "tickets",
    label: "Support tickets",
    description: "Help requests with their category, priority and status.",
    icon: "chat",
    dateLabel: "Opened",
    searchHint: "Subject or user",
    statuses: [
      { value: "open", label: "Open" },
      { value: "in_progress", label: "In progress" },
      { value: "resolved", label: "Resolved" },
      { value: "closed", label: "Closed" },
    ],
    columns: [
      { key: "subject", label: "Subject", w: 2.4 },
      { key: "user", label: "User", w: 1.6 },
      { key: "account", label: "Account type", w: 1 },
      { key: "country", label: "Country", w: 1.1 },
      { key: "category", label: "Category", w: 1 },
      { key: "priority", label: "Priority", w: 0.8 },
      { key: "status", label: "Status", w: 0.9 },
      { key: "created", label: "Opened", kind: "date", w: 1 },
    ],
  },
  {
    key: "referrals",
    label: "Sales & referrals",
    description: "Sales team sales with their commission and payout status.",
    icon: "sales",
    dateLabel: "Recorded",
    searchHint: "Agent or customer",
    amount: true,
    statuses: [
      { value: "pending", label: "Pending" },
      { value: "approved", label: "Approved" },
      { value: "paid", label: "Paid" },
      { value: "rejected", label: "Rejected" },
    ],
    columns: [
      { key: "agent", label: "Sales agent", w: 1.5 },
      { key: "customer", label: "Customer", w: 1.5 },
      { key: "country", label: "Customer country", w: 1.1 },
      { key: "item", label: "Item", w: 1.8 },
      money("sale", "Sale"),
      { key: "pct", label: "Commission %", kind: "number", w: 0.8, off: true },
      money("commission", "Commission"),
      { key: "status", label: "Status", w: 0.9 },
      { key: "created", label: "Recorded", kind: "date", w: 1 },
    ],
  },
];

export const datasetByKey = (key: string | null | undefined) => DATASETS.find((d) => d.key === key);

export const countryName = (code: string) => COUNTRY_OPTIONS.find((c) => c.code === code)?.label ?? code;

/** Cell text for the preview and the PDF (the CSV keeps plain values). */
export function formatCell(v: Cell, kind: ColKind = "text"): string {
  if (v === null || v === undefined || v === "") return "";
  if (kind === "money") return Number(v).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  if (kind === "number") return Number(v).toLocaleString("en-US");
  if (kind === "date" || kind === "datetime") {
    const d = new Date(String(v));
    if (Number.isNaN(d.getTime())) return String(v);
    const day = d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });
    return kind === "date" ? day : `${day}, ${d.toISOString().slice(11, 16)} UTC`;
  }
  return String(v);
}

/** What the filters say, in plain words, for the PDF header and the preview. */
export function describeFilters(f: ExportFilters, meta: DatasetMeta): string[] {
  const out: string[] = [];
  if (f.range !== "all") out.push(`${meta.dateLabel}: ${f.range === "custom" ? `${f.from || "…"} to ${f.to || "…"}` : (DATE_RANGES.find((r) => r.key === f.range)?.label ?? f.range)}`);
  if (f.country) out.push(`Country: ${countryName(f.country)}`);
  if (f.state) out.push(`State / region: ${f.state}`);
  if (f.city) out.push(`City: ${f.city}`);
  if (f.status) out.push(`Status: ${meta.statuses?.find((s) => s.value === f.status)?.label ?? f.status}`);
  if (f.accountType) out.push(`Account type: ${f.accountType[0].toUpperCase()}${f.accountType.slice(1)}`);
  if (f.min) out.push(`Amount from: AED ${f.min}`);
  if (f.max) out.push(`Amount up to: AED ${f.max}`);
  if (f.search) out.push(`Search: “${f.search}”`);
  return out;
}

const strip = (s: unknown, max = 80) => String(s ?? "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, max);

/** Reads the filters from a URL / form, keeping only values that make sense. */
export function parseFilters(get: (key: string) => string | null | undefined): ExportFilters {
  const range = (DATE_RANGES.some((r) => r.key === get("range")) ? get("range") : "all") as DateRangeKey;
  const date = (v: string | null | undefined) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : "");
  const country = strip(get("country"), 3).toUpperCase();
  const num = (v: string | null | undefined) => (v && Number.isFinite(Number(v)) && Number(v) >= 0 ? String(Number(v)) : "");
  return {
    range,
    from: date(get("from")),
    to: date(get("to")),
    country: COUNTRY_OPTIONS.some((c) => c.code === country) ? country : "",
    state: strip(get("state")),
    city: strip(get("city")),
    status: strip(get("status"), 30),
    accountType: ["creator", "brand", "agency", "sales"].includes(get("accountType") ?? "") ? (get("accountType") as string) : "",
    search: strip(get("search"), 60),
    min: num(get("min")),
    max: num(get("max")),
  };
}

/** The filters as URL parameters (used by the download links). */
export function filtersToParams(f: ExportFilters): URLSearchParams {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(f)) if (v && !(k === "range" && v === "all")) sp.set(k, String(v));
  return sp;
}
