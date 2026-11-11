// Temporary prototype data — Sales "My Team" (zz-sales-team).

export type Status = "active" | "invited" | "inactive";
export interface Sale {
  customer: string;
  item: string;
  amount: number;
  date: string;
  status: "Confirmed" | "Pending" | "Cancelled";
}
export interface Member {
  id: string;
  name: string;
  email?: string;
  phone?: string;
  /** One-time password shown in the e-mail preview (prototype only). */
  otp?: string;
  code: string;
  sponsorId: string | null;
  joined: string;
  status: Status;
  month: number;
  total: number;
  target: number | null;
  /** Last 6 months, oldest first. */
  history: number[];
  sales: Sale[];
}

export const ME = { id: "me", name: "Rahul Verma", code: "RV7K2Q9P", commission: 12, tier: "Gold Leader" };
export const OVERRIDES = [3, 2];
export const DEFAULT_RATE = 10;
export const MONTHS = ["May", "Jun", "Jul", "Aug", "Sep", "Oct"];

export const SEED: Member[] = [
  { id: "m1", name: "Priya Nair", email: "priya@brandgills.team", phone: "+971 50 112 4410", code: "PN4X8D2M", sponsorId: "me", joined: "2026-06-14", status: "active", month: 18400, total: 96500, target: 25000, history: [6200, 9800, 12400, 15800, 16900, 18400], sales: [
    { customer: "Luxeva Cosmetics", item: "Growth membership", amount: 4999, date: "2026-10-06", status: "Confirmed" },
    { customer: "Nordic Brew Co.", item: "Credit pack · 600", amount: 3999, date: "2026-10-03", status: "Confirmed" },
    { customer: "Pulse Fitness", item: "Starter membership", amount: 2999, date: "2026-09-28", status: "Pending" },
  ] },
  { id: "m2", name: "Aman Khan", email: "aman@brandgills.team", phone: "+971 55 908 2231", code: "AK9P2R5T", sponsorId: "me", joined: "2026-07-02", status: "active", month: 9200, total: 41200, target: 15000, history: [0, 3400, 6900, 8800, 8100, 9200], sales: [
    { customer: "Urban Threads", item: "Growth membership", amount: 4999, date: "2026-10-05", status: "Confirmed" },
    { customer: "Kiko Snacks", item: "Credit pack · 200", amount: 1499, date: "2026-09-30", status: "Cancelled" },
  ] },
  { id: "m3", name: "Neha Joshi", email: "neha@brandgills.team", code: "NJ3M6W8E", sponsorId: "me", joined: "2026-09-20", status: "active", month: 2999, total: 2999, target: 10000, history: [0, 0, 0, 0, 0, 2999], sales: [
    { customer: "Mosaic Studio", item: "Starter membership", amount: 2999, date: "2026-10-01", status: "Confirmed" },
  ] },
  { id: "m4", name: "Karan Mehta", email: "karan@brandgills.team", code: "KM8T1Y4U", sponsorId: "m1", joined: "2026-07-22", status: "active", month: 7600, total: 28900, target: 10000, history: [0, 0, 4200, 7100, 10000, 7600], sales: [
    { customer: "Velvet Home", item: "Growth membership", amount: 4999, date: "2026-10-04", status: "Confirmed" },
  ] },
  { id: "m5", name: "Sana Sheikh", email: "sana@brandgills.team", code: "SS2G7H5J", sponsorId: "m1", joined: "2026-08-11", status: "active", month: 4999, total: 14997, target: null, history: [0, 0, 0, 4999, 4999, 4999], sales: [
    { customer: "Bloom Florals", item: "Growth membership", amount: 4999, date: "2026-10-02", status: "Confirmed" },
  ] },
  { id: "m6", name: "Dev Patel", email: "dev@brandgills.team", code: "DP6K9L3Z", sponsorId: "m1", joined: "2026-09-05", status: "inactive", month: 0, total: 1499, target: null, history: [0, 0, 0, 0, 1499, 0], sales: [] },
  { id: "m7", name: "Ishaan Rao", email: "ishaan@brandgills.team", code: "IR5N2B8V", sponsorId: "m4", joined: "2026-09-18", status: "active", month: 2999, total: 2999, target: null, history: [0, 0, 0, 0, 0, 2999], sales: [
    { customer: "Craft Cafe", item: "Starter membership", amount: 2999, date: "2026-10-07", status: "Pending" },
  ] },
  { id: "m8", name: "Zoya Ali", email: "zoya@brandgills.team", code: "ZA7C4X1Q", sponsorId: "m2", joined: "2026-08-29", status: "active", month: 1499, total: 6496, target: 8000, history: [0, 0, 0, 2499, 2498, 1499], sales: [] },
];

export const money = (n: number) => `AED ${Math.round(n).toLocaleString("en-US")}`;
export const short = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(n >= 10000 ? 0 : 1)}K` : String(Math.round(n)));
export const initials = (n: string) =>
  n
    .split(" ")
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
const pick = (alphabet: string, n: number) => Array.from({ length: n }, () => alphabet[Math.floor(Math.random() * alphabet.length)]).join("");
/** Sample one-time password (the real one is generated on the server). */
export const sampleOtp = () => `${pick("ABCDEFGHJKMNPQRSTUVWXYZ", 2)}${pick("23456789", 2)}${pick("abcdefghjkmnpqrstuvwxyz", 3)}#${pick("23456789", 1)}`;
export const sampleCode = () => pick("ABCDEFGHJKLMNPQRSTUVWXYZ23456789", 8);
