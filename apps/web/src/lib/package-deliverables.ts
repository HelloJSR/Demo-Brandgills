// Package deliverables (Packages & Pricing): per platform, which content
// formats, how many, and an optional detail (duration / frames / slides).
// Stored in creator_services.deliverables as one line per item —
// "Instagram · Reel × 2 (30s)" — plus "Includes · Raw files" for extras, so
// the package card / media kit / PDF, which already split that field into
// lines, show it without changes. Per-item rates travel separately as JSON.

export const DELIVERABLE_PLATFORMS: { name: string; formats: string[]; color: string }[] = [
  { name: "Instagram", formats: ["Reel", "Story", "Post", "Carousel", "Live", "Collab Post"], color: "#e1306c" },
  { name: "YouTube", formats: ["Long Video", "YT Shorts", "Integration", "Community Post", "Live Stream"], color: "#ff0033" },
  { name: "Facebook", formats: ["Post", "Reel", "Story", "Video", "Live"], color: "#1877f2" },
  { name: "TikTok", formats: ["Video", "Story", "Live"], color: "#25c2d6" },
  { name: "LinkedIn", formats: ["Post", "Article", "Video", "Carousel"], color: "#0a66c2" },
  { name: "X (Twitter)", formats: ["Post", "Thread", "Video"], color: "#8b98a5" },
  { name: "Snapchat", formats: ["Story", "Spotlight"], color: "#f7d000" },
  { name: "Pinterest", formats: ["Pin", "Video Pin"], color: "#e60023" },
  { name: "Threads", formats: ["Post"], color: "#9a9a9a" },
  { name: "Other", formats: [], color: "#d9a856" },
];

/** Usage rights & extras a package can include (shown as chips). */
export const DELIVERABLE_EXTRAS = ["Raw files", "Ads / whitelisting rights", "Brand tag + link", "Link in bio (7 days)", "Pinned for 7 days", "30-day usage rights"];

/** Ready-made starting points. */
export const DELIVERABLE_TEMPLATES: { name: string; note: string; items: { platform: string; label: string; qty: number; detail?: string }[] }[] = [
  { name: "Starter", note: "Quick awareness", items: [{ platform: "Instagram", label: "Reel", qty: 1, detail: "30s" }, { platform: "Instagram", label: "Story", qty: 2 }] },
  {
    name: "Growth",
    note: "Most popular",
    items: [
      { platform: "Instagram", label: "Reel", qty: 2, detail: "30s" },
      { platform: "Instagram", label: "Story", qty: 3 },
      { platform: "Instagram", label: "Post", qty: 1 },
    ],
  },
  {
    name: "Premium",
    note: "Full launch",
    items: [
      { platform: "Instagram", label: "Reel", qty: 4, detail: "60s" },
      { platform: "Instagram", label: "Story", qty: 6 },
      { platform: "Instagram", label: "Post", qty: 2 },
      { platform: "Instagram", label: "Live", qty: 1, detail: "30 min" },
    ],
  },
  { name: "YouTube Pro", note: "Long + short form", items: [{ platform: "YouTube", label: "Long Video", qty: 1, detail: "8–10 min" }, { platform: "YouTube", label: "YT Shorts", qty: 3, detail: "60s" }] },
];

/** The detail a creator can pick for a format (empty = none). */
export function detailOptions(label: string): { title: string; options: string[] } | null {
  const l = label.toLowerCase();
  if (l === "long video") return { title: "Length", options: ["3–5 min", "8–10 min", "15–20 min", "20+ min"] };
  if (l === "integration") return { title: "Length", options: ["30s", "60s", "90s", "2 min"] };
  if (l.includes("live")) return { title: "Length", options: ["15 min", "30 min", "60 min"] };
  if (l.includes("reel") || l.includes("short") || l === "video" || l === "video pin" || l === "spotlight") return { title: "Duration", options: ["15s", "30s", "60s", "90s"] };
  if (l.includes("story")) return { title: "Frames", options: ["1 frame", "3 frames", "5 frames"] };
  if (l.includes("carousel")) return { title: "Slides", options: ["3 slides", "5 slides", "10 slides"] };
  return null;
}

export interface DeliverableItem {
  platform: string;
  label: string;
  qty: number;
  /** Typed in by the creator rather than picked from the platform's list. */
  custom?: boolean;
  /** Duration / frames / slides. */
  detail?: string;
  /** Optional price per unit, in the creator's currency. */
  rate?: number;
}

export interface DeliverablesState {
  platforms: string[];
  /** In display order — the order brands see. */
  items: DeliverableItem[];
  extras: string[];
}

export const MAX_QTY = 99;
const LINE = /^(.+?) · (.+?) × (\d+)(?: \(([^()]+)\))?$/;
const EXTRA = /^Includes · (.+)$/;

export const itemKey = (i: Pick<DeliverableItem, "platform" | "label">) => `${i.platform}|${i.label.toLowerCase()}`;
export const formatsFor = (platform: string) => DELIVERABLE_PLATFORMS.find((p) => p.name === platform)?.formats ?? [];
export const platformColor = (platform: string) => DELIVERABLE_PLATFORMS.find((p) => p.name === platform)?.color ?? "#d9a856";

/** State → stored text (only items with a quantity), extras last. */
export function serializeDeliverables(s: DeliverablesState): string {
  return [
    ...s.items.filter((i) => i.qty > 0 && i.label.trim()).map((i) => `${i.platform} · ${i.label.trim()} × ${i.qty}${i.detail ? ` (${i.detail})` : ""}`),
    ...s.extras.map((e) => `Includes · ${e}`),
  ].join("\n");
}

/** Per-item rates → JSON, keyed like itemKey. */
export function serializeRates(s: DeliverablesState): string {
  const rates = Object.fromEntries(s.items.filter((i) => i.qty > 0 && i.rate && i.rate > 0).map((i) => [itemKey(i), i.rate]));
  return Object.keys(rates).length ? JSON.stringify(rates) : "";
}

/** Stored text (+ optional rates JSON) → state. Old free-text lines become custom items under "Other". */
export function parseDeliverables(text: string | null | undefined, ratesJson?: string | null): DeliverablesState {
  let rates: Record<string, number> = {};
  try {
    rates = ratesJson ? (JSON.parse(ratesJson) as Record<string, number>) : {};
  } catch {
    rates = {};
  }
  const state: DeliverablesState = { platforms: [], items: [], extras: [] };
  const add = (item: DeliverableItem) => {
    if (!state.platforms.includes(item.platform)) state.platforms.push(item.platform);
    const hit = state.items.find((i) => itemKey(i) === itemKey(item));
    if (hit) hit.qty = Math.min(MAX_QTY, hit.qty + item.qty);
    else state.items.push({ ...item, rate: Number(rates[itemKey(item)]) || undefined });
  };
  for (const raw of (text ?? "").split(/\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const extra = line.match(EXTRA);
    if (extra) {
      if (!state.extras.includes(extra[1])) state.extras.push(extra[1]);
      continue;
    }
    const m = line.match(LINE);
    if (m) {
      const [, platform, label, qty, detail] = m;
      add({ platform, label, qty: Math.min(MAX_QTY, Math.max(1, Number(qty))), custom: !formatsFor(platform).includes(label), detail: detail || undefined });
    } else {
      // Older free text: "1 Reel + 2 Story frames", comma lists…
      for (const part of line.split(/,|\s\+\s/)) if (part.trim()) add({ platform: "Other", label: part.trim().slice(0, 40), qty: 1, custom: true });
    }
  }
  return state;
}
