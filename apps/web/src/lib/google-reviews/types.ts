// Google Business Profile & Review Management: shapes and helpers shared by
// the brand pages, the public review page and the server actions. No server
// imports here.

export const GR_BASE = "/brand/google-business";
export const reviewPagePath = (locationId: string) => `/review/${locationId}`;

export type GrTone = "warm" | "pro" | "short";
export type RuleMode = "auto" | "approve" | "manual" | "off";
export interface GrRules {
  five: RuleMode;
  four: RuleMode;
  three: RuleMode;
  low: RuleMode;
}
export interface GrSettings {
  rules: GrRules;
  tone: GrTone;
  keywords: string[];
  signature: string | null;
  same_language: boolean;
  alert_inapp: boolean;
  alert_email: boolean;
  alert_whatsapp: boolean;
  alert_max_stars: number;
  alert_words: boolean;
}
export const DEFAULT_RULES: GrRules = { five: "auto", four: "approve", three: "approve", low: "manual" };
export const DEFAULT_GR_SETTINGS: GrSettings = {
  rules: DEFAULT_RULES,
  tone: "warm",
  keywords: [],
  signature: null,
  same_language: true,
  alert_inapp: true,
  alert_email: true,
  alert_whatsapp: false,
  alert_max_stars: 2,
  alert_words: true,
};
export const RULE_ROWS: { key: keyof GrRules; title: string; modes: RuleMode[] }[] = [
  { key: "five", title: "5 stars, positive", modes: ["auto", "approve", "off"] },
  { key: "four", title: "4 stars", modes: ["auto", "approve", "off"] },
  { key: "three", title: "3 stars or mixed feelings", modes: ["approve", "off"] },
  { key: "low", title: "1–2 stars or negative", modes: ["manual"] },
];
export const RULE_TEXT: Record<RuleMode, string> = {
  auto: "AI writes the reply and publishes it on Google straight away",
  approve: "AI writes a draft; you approve it before it goes live",
  manual: "Never automatic: you get an alert and reply yourself (AI can help)",
  off: "Nothing happens on its own",
};
export const RULE_LABEL: Record<RuleMode, string> = { auto: "Auto-publish", approve: "Needs approval", manual: "Manual + alert", off: "Off" };

export interface GrConnection {
  google_email: string | null;
  account_name: string | null;
  status: "connected" | "expired" | "disconnected";
  connected_at: string;
  last_sync_at: string | null;
  last_error: string | null;
}
export interface PosterDesign {
  size: PosterSize;
  tpl: PosterTpl;
  head: string;
  sub: string;
  stars: boolean;
  google: boolean;
}
export interface GrLocation {
  id: string;
  google_name: string | null;
  title: string;
  address: string | null;
  place_id: string | null;
  review_url: string | null;
  lat: number | null;
  lng: number | null;
  rating: number | null;
  total_reviews: number;
  poster: PosterDesign | null;
  active: boolean;
  synced_at: string | null;
}
export type Sentiment = "pos" | "neu" | "mix" | "neg";
export type Emotion = "happy" | "angry" | "sad" | "calm";
export interface Topic {
  t: string;
  neg: boolean;
}
export interface GrReview {
  id: string;
  location_id: string;
  google_name: string;
  reviewer_name: string | null;
  reviewer_photo: string | null;
  rating: number;
  comment: string | null;
  reviewed_at: string;
  reply: string | null;
  replied_at: string | null;
  reply_source: "manual" | "ai" | "auto" | "google" | null;
  draft: string | null;
  draft_tone: string | null;
  sentiment: Sentiment;
  emotion: Emotion | null;
  topics: Topic[];
  alert_seen: boolean;
}
export interface GrRequest {
  id: string;
  location_id: string | null;
  audience: "wifi" | "loyalty" | "recent";
  send_when: "2h" | "next" | "now";
  message: string;
  recipients: number;
  status: "queued" | "sending" | "sent";
  created_at: string;
}
export interface GrFeedback {
  id: string;
  location_id: string | null;
  rating: number | null;
  message: string;
  contact: string | null;
  created_at: string;
}

// --- review analysis (rules, not AI: fast, free and the same every time) ---

export const TOPICS: [string, RegExp][] = [
  ["Coffee & drinks", /coffee|latte|flat white|brew|cappuccino|espresso|tea|drink|juice|shake/i],
  ["Food", /food|croissant|sandwich|cake|breakfast|pastry|pizza|burger|meal|dish|taste|tasty|delicious/i],
  ["Staff", /staff|barista|waiter|waitress|service|team|manager|friendly|rude|polite|helpful/i],
  ["Ambience", /ambience|ambiance|atmosphere|cosy|cozy|music|noisy|noise|seats?|decor|vibe/i],
  ["Waiting time", /wait|waited|slow|quick|fast|minutes|delay/i],
  ["Price & value", /price|prices|expensive|cheap|value|portion|worth/i],
  ["Cleanliness", /clean|dirty|hair|hygiene|smell|messy/i],
  ["Location & parking", /parking|location|find|access/i],
];
const NEG_WORDS = /rude|cold|waited|wait(ed)? (for )?\d|hair|disappoint|dirty|not clean|smaller|noisy|slow|expensive|overpriced|bad|worst|never again|terrible|awful|horrible|poor|unfriendly|ignored|wrong|late|stale|hard to/i;

export function analyzeReview(rating: number, comment: string | null): { sentiment: Sentiment; emotion: Emotion; topics: Topic[] } {
  const text = comment ?? "";
  const neg = NEG_WORDS.test(text);
  const sentiment: Sentiment = rating <= 2 ? "neg" : rating === 3 ? (neg ? "neg" : "neu") : neg ? "mix" : "pos";
  const emotion: Emotion =
    /rude|angry|never again|worst|terrible|awful|horrible/i.test(text) || (rating <= 2 && /wait|rude/i.test(text))
      ? "angry"
      : rating <= 2 || /disappoint|nobody apolog|sad/i.test(text)
        ? "sad"
        : rating === 3 || sentiment === "mix"
          ? "calm"
          : "happy";
  const topics: Topic[] = [];
  for (const [t, re] of TOPICS) {
    const m = text.match(re);
    if (!m || m.index === undefined) continue;
    const around = text.slice(Math.max(0, m.index - 30), m.index + 40);
    topics.push({ t, neg: rating <= 2 || NEG_WORDS.test(around) });
  }
  return { sentiment, emotion, topics };
}

export const EMOTION_LABEL: Record<Emotion, string> = { happy: "😊 Happy", angry: "😠 Angry", sad: "😞 Disappointed", calm: "😐 Mixed" };
export const SENTIMENT_LABEL: Record<Sentiment, string> = { pos: "Positive", neu: "Neutral", mix: "Mixed", neg: "Negative" };

/** Is this review one the brand should be alerted about? */
export function isAlert(r: Pick<GrReview, "rating" | "sentiment">, s: Pick<GrSettings, "alert_max_stars" | "alert_words">): boolean {
  return r.rating <= s.alert_max_stars || (s.alert_words && r.sentiment === "neg");
}

/** Which rule applies to a review. */
export function ruleFor(r: Pick<GrReview, "rating" | "sentiment">, rules: GrRules): RuleMode {
  if (r.rating <= 2 || r.sentiment === "neg") return rules.low;
  if (r.rating === 3 || r.sentiment === "mix") return rules.three;
  if (r.rating === 4) return rules.four;
  return rules.five;
}

// --- replies ---------------------------------------------------------------

export interface ReplyCtx {
  brand: string;
  location: string;
  keywords: string[];
  signature: string | null;
  /** The brand the reply is for: its AI use is logged against it (Admin → AI Usage). */
  brandId?: string;
}
const firstName = (n: string | null) => (n ?? "").trim().split(/\s+/)[0] || "there";

/** A reply without an AI provider: written from the review's own words. */
export function templateReply(r: Pick<GrReview, "reviewer_name" | "rating" | "comment">, tone: GrTone, c: ReplyCtx): string {
  const first = firstName(r.reviewer_name);
  const text = r.comment ?? "";
  const sign = ` – ${c.signature || `Team ${c.brand}`}`;
  const kw = c.keywords.find((k) => !k.toLowerCase().includes(c.brand.toLowerCase()));
  const kwLine = kw && r.rating >= 4 ? ` ${kw.charAt(0).toUpperCase() + kw.slice(1)} is what we love doing most.` : "";
  const liked = (text.match(/flat white|croissant|cold brew|cappuccino|latte|breakfast|cake|coffee|food|ambience|staff|service|team|wifi|atmosphere/i) || ["visit"])[0].toLowerCase();
  const tip = /noisy|parking|price|portion|slow|wait/i.test(text);
  if (r.rating >= 4) {
    if (tone === "short") return `Thank you, ${first}! So glad you enjoyed the ${liked} at ${c.location}. See you soon!${sign}`;
    if (tone === "pro")
      return `Dear ${first}, thank you for your ${r.rating}-star review of ${c.brand} ${c.location}. We are pleased the ${liked} met your expectations.${kwLine}${tip ? " We have also noted your feedback and are working on it." : ""} We look forward to welcoming you again.${sign}`;
    return `Thank you so much, ${first}! We're thrilled you enjoyed the ${liked} at ${c.brand} ${c.location}.${kwLine}${tip ? " Thanks for the honest tip too, we're on it." : ""} Can't wait to see you again!${sign}`;
  }
  const key = (text.match(/waited|wait|rude|cold|hair|not clean|dirty|prices|expensive|smaller|portion|noisy|slow/i) || ["experience"])[0].toLowerCase();
  const issue =
    ({ waited: "long wait", wait: "long wait", rude: "service", cold: "cold food or drinks", hair: "hair in your food", "not clean": "cleanliness", dirty: "cleanliness", prices: "prices", expensive: "prices", smaller: "portion size", portion: "portion size", noisy: "noise", slow: "slow service" } as Record<string, string>)[key] ?? "experience";
  if (tone === "short") return `${first}, we're sorry about the ${issue}. Please message us so we can make it right.${sign}`;
  if (tone === "pro")
    return `Dear ${first}, thank you for taking the time to share your feedback about ${c.brand} ${c.location}. We sincerely apologise for the ${issue}; this does not reflect the standard we aim for. Our manager is reviewing it with the team this week, and we would welcome the chance to make this right.${sign}`;
  return `Hi ${first}, we're truly sorry about your visit to ${c.brand} ${c.location}. ${issue === "hair in your food" ? "This is not the standard we hold ourselves to, and we've raised it with the kitchen team." : issue === "long wait" || issue === "service" || issue === "slow service" ? "Long waits and unfriendly service are not what we want for our guests, and we've shared your feedback with the team." : "Thank you for letting us know: we've shared it with the team."} We'd love the chance to make it up to you on your next visit.${sign}`;
}

/** 0–100: how well a reply uses the brand's keywords and gives enough detail. */
export function seoScore(text: string, keywords: string[]): number {
  if (!text.trim()) return 0;
  const hits = keywords.filter((k) => text.toLowerCase().includes(k.toLowerCase())).length;
  return Math.min(100, 40 + hits * 20 + (text.length > 120 ? 20 : 0));
}

// --- reputation score + summary ------------------------------------------

export interface RepScore {
  score: number;
  label: string;
  factors: { t: string; v: number; s: string }[];
}
const DAY = 86400000;
export function reputationScore(reviews: GrReview[], locations: GrLocation[], now: number): RepScore {
  const totalG = locations.reduce((a, l) => a + l.total_reviews, 0);
  const avg = totalG ? locations.reduce((a, l) => a + (l.rating ?? 0) * l.total_reviews, 0) / totalG : reviews.length ? reviews.reduce((a, r) => a + r.rating, 0) / reviews.length : 0;
  const n = reviews.length || 1;
  const rate = reviews.filter((r) => r.reply).length / n;
  const pos = reviews.filter((r) => r.sentiment === "pos").length / n;
  const resp = reviews.filter((r) => r.reply && r.replied_at).map((r) => Math.max(0, (new Date(r.replied_at!).getTime() - new Date(r.reviewed_at).getTime()) / 3600000));
  const avgResp = resp.length ? resp.reduce((a, b) => a + b, 0) / resp.length : 48;
  const last30 = reviews.filter((r) => now - new Date(r.reviewed_at).getTime() <= 30 * DAY).length;
  const prev30 = reviews.filter((r) => {
    const d = now - new Date(r.reviewed_at).getTime();
    return d > 30 * DAY && d <= 60 * DAY;
  }).length;
  const growth = prev30 ? Math.max(0, Math.min(100, 50 + ((last30 - prev30) / prev30) * 50)) : last30 ? 70 : 30;
  const factors = [
    { t: "Google rating", v: avg ? Math.round(((avg - 1) / 4) * 100) : 0, s: avg ? `${avg.toFixed(1)} ★` : "—" },
    { t: "Reply rate", v: Math.round(rate * 100), s: `${Math.round(rate * 100)}%` },
    { t: "Reply speed", v: Math.max(0, Math.round(100 - avgResp * 2)), s: resp.length ? `${avgResp.toFixed(1)} h avg` : "—" },
    { t: "Happy customers", v: Math.round(pos * 100), s: `${Math.round(pos * 100)}% positive` },
    { t: "Review growth", v: Math.round(growth), s: `${last30} in 30 days` },
  ];
  const score = reviews.length ? Math.round(factors[0].v * 0.35 + factors[1].v * 0.2 + factors[2].v * 0.15 + factors[3].v * 0.2 + factors[4].v * 0.1) : 0;
  return { score, label: score >= 85 ? "Excellent" : score >= 70 ? "Good" : score >= 55 ? "Needs work" : reviews.length ? "At risk" : "No reviews yet", factors };
}

export function topTopic(reviews: GrReview[], neg: boolean, exclude?: string): [string, number] | null {
  const counts = TOPICS.map(([t]) => [t, reviews.filter((r) => r.topics.some((x) => x.t === t && x.neg === neg)).length] as [string, number]).filter((x) => x[0] !== exclude && x[1] > 0);
  return counts.sort((a, b) => b[1] - a[1])[0] ?? null;
}

/** The weekly summary, in plain words. **bold** marks the important parts. */
export function weeklySummary(reviews: GrReview[], locations: GrLocation[], variant: number): string {
  if (!reviews.length) return "No reviews yet. Connect your Google Business Profile, or share your review QR, and a weekly summary will show up here.";
  const praise = topTopic(reviews, false);
  const comp = topTopic(reviews, true, praise?.[0]);
  const ranked = locations.filter((l) => l.rating).sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0));
  const best = ranked[0];
  const worst = ranked.length > 1 ? ranked[ranked.length - 1] : null;
  const negWaiting = reviews.filter((r) => r.sentiment === "neg" && !r.reply).length;
  const pos = reviews.filter((r) => r.sentiment === "pos").length;
  const v = [
    `${praise ? `Guests keep praising your **${praise[0].toLowerCase()}**: it came up in **${praise[1]} happy reviews**. ` : ""}${best ? `**${best.title}** is your strongest location at ${best.rating}★. ` : ""}${comp ? `The main complaint is **${comp[0].toLowerCase()}** (${comp[1]} reviews)${worst && worst.id !== best?.id ? `, mostly at **${worst.title}**` : ""}. ` : ""}${negWaiting ? `**${negWaiting} negative review${negWaiting > 1 ? "s are" : " is"} waiting** for a reply: replying today helps your rating.` : "Every negative review has a reply. Nice work."}`,
    `**${pos} positive reviews** in this period.${praise ? ` People love the **${praise[0].toLowerCase()}**.` : ""}${comp ? ` Watch **${comp[0].toLowerCase()}**: it's the topic unhappy guests mention most.` : ""}${negWaiting ? ` ${negWaiting} negative review${negWaiting > 1 ? "s" : ""} still need${negWaiting > 1 ? "" : "s"} a reply.` : ""}`,
  ];
  return v[variant % v.length];
}

// --- review requests ------------------------------------------------------

export const AUDIENCES: { id: GrRequest["audience"]; title: string; sub: string }[] = [
  { id: "wifi", title: "WiFi guests", sub: "Visited yesterday, allowed offers" },
  { id: "loyalty", title: "Loyalty members", sub: "Visited this week" },
  { id: "recent", title: "All recent customers", sub: "Last 30 days, allowed offers" },
];
// No rewards for reviews: Google's rules don't allow paying or giving gifts for them.
export const REQUEST_TEMPLATES: Record<"thanks" | "short" | "team", { label: string; text: string }> = {
  thanks: { label: "Thank you", text: "Hi {name}, thank you for visiting {brand} {location}!\nIf you have a minute, we'd love to hear how it went on Google. Every review helps our team:\n{link}" },
  short: { label: "Short", text: "Hi {name}! How was your visit to {brand} {location}? Tell us on Google: {link}" },
  team: { label: "From the team", text: "Hi {name}, it was lovely having you at {brand} {location}.\nOur team reads every review, good or bad. Would you share your honest feedback on Google?\n{link}" },
};
export const fillTemplate = (t: string, v: { name: string; brand: string; location: string; link: string }) =>
  t.replace(/\{name\}/g, v.name).replace(/\{brand\}/g, v.brand).replace(/\{location\}/g, v.location).replace(/\{link\}/g, v.link);

// --- poster designer ------------------------------------------------------

export type PosterSize = "tent" | "a5" | "sticker" | "a4";
export type PosterTpl = "dark" | "light" | "gold";
export const POSTER_SIZES: Record<PosterSize, { label: string; sub: string; w: number; h: number }> = {
  tent: { label: "Table tent", sub: "Folds on tables", w: 680, h: 480 },
  a5: { label: "Counter card", sub: "A5", w: 540, h: 764 },
  sticker: { label: "Sticker", sub: "10 × 10 cm", w: 520, h: 520 },
  a4: { label: "Wall poster", sub: "A4", w: 600, h: 848 },
};
export const POSTER_TPLS: Record<PosterTpl, { label: string; swatch: string }> = {
  dark: { label: "Classic dark", swatch: "#111111" },
  light: { label: "Clean light", swatch: "#fbfaf7" },
  gold: { label: "Gold frame", swatch: "radial-gradient(120% 80% at 50% 0%, #2a2418, #0d0d0f 70%)" },
};
export const DEFAULT_POSTER: PosterDesign = { size: "tent", tpl: "dark", head: "Loved your visit?", sub: "Scan to review us on Google", stars: true, google: true };
export function cleanPoster(raw: unknown): PosterDesign | null {
  if (!raw || typeof raw !== "object") return null;
  const p = raw as Partial<PosterDesign>;
  return {
    size: p.size && p.size in POSTER_SIZES ? p.size : DEFAULT_POSTER.size,
    tpl: p.tpl && p.tpl in POSTER_TPLS ? p.tpl : DEFAULT_POSTER.tpl,
    head: String(p.head ?? DEFAULT_POSTER.head).trim().slice(0, 26) || DEFAULT_POSTER.head,
    sub: String(p.sub ?? DEFAULT_POSTER.sub).trim().slice(0, 40),
    stars: p.stars !== false,
    google: p.google !== false,
  };
}
const xesc = (s: string) => s.replace(/[&<>"']/g, (m) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[m]!);

/** The review poster as one SVG (preview, PNG and print use the same drawing). `qr` is a PNG data URL. */
export function reviewPosterSvg(d: PosterDesign, o: { brand: string; location: string; qr: string | null }): string {
  const { w, h } = POSTER_SIZES[d.size];
  const dark = d.tpl !== "light";
  const fg = dark ? "#ffffff" : "#18181b";
  const sub = dark ? "rgba(255,255,255,0.72)" : "#52525b";
  const F = "Arial, Helvetica, sans-serif";
  const bg =
    d.tpl === "light"
      ? `<rect width="${w}" height="${h}" rx="28" fill="#fbfaf7"/>`
      : d.tpl === "dark"
        ? `<rect width="${w}" height="${h}" rx="28" fill="#111111"/>`
        : `<defs><radialGradient id="pg" cx="50%" cy="0%" r="110%"><stop offset="0" stop-color="#2a2418"/><stop offset="0.7" stop-color="#0d0d0f"/></radialGradient></defs><rect width="${w}" height="${h}" rx="28" fill="url(#pg)"/><rect x="22" y="22" width="${w - 44}" height="${h - 44}" rx="20" fill="none" stroke="rgba(217,168,86,0.6)" stroke-width="3"/>`;
  const gold = `<defs><linearGradient id="gt" x1="0" x2="1"><stop offset="0" stop-color="#efcd8c"/><stop offset="0.5" stop-color="#d9a856"/><stop offset="1" stop-color="#b8893a"/></linearGradient></defs>`;
  const hf = d.tpl === "gold" ? "url(#gt)" : d.tpl === "dark" ? "#d9a856" : "#18181b";
  const stars = (cx: number, y: number, s: number) =>
    d.stars ? [0, 1, 2, 3, 4].map((i) => `<path transform="translate(${cx - 2.5 * s * 1.15 + i * s * 1.15} ${y}) scale(${s / 24})" d="m12 2 3.1 6.3 6.9 1-5 4.9 1.2 6.8L12 17.8 5.8 21l1.2-6.8-5-4.9 6.9-1z" fill="#f5b301"/>`).join("") : "";
  const g = (x: number, y: number) => (d.google ? `<g transform="translate(${x} ${y})"><circle r="17" fill="#fff"/><text y="6.5" text-anchor="middle" font-family="${F}" font-weight="800" font-size="19" fill="#4285f4">G</text></g>` : "");
  const qr = (x: number, y: number, s: number) => `<rect x="${x}" y="${y}" width="${s}" height="${s}" rx="18" fill="#fff" stroke="${d.tpl === "light" ? "#e7e2d8" : "none"}"/>${o.qr ? `<image href="${o.qr}" x="${x + 14}" y="${y + 14}" width="${s - 28}" height="${s - 28}"/>` : ""}`;
  const parts = [bg, gold];
  const name = `${xesc(o.brand)} · ${xesc(o.location)}`;
  if (d.size === "tent") {
    const lx = 200;
    parts.push(stars(lx, 70, 30), `<text x="${lx}" y="160" text-anchor="middle" font-family="${F}" font-weight="800" font-size="38" fill="${hf}">${xesc(d.head)}</text>`, `<text x="${lx}" y="200" text-anchor="middle" font-family="${F}" font-size="18" fill="${sub}">${xesc(d.sub)}</text>`, `<text x="${lx}" y="250" text-anchor="middle" font-family="${F}" font-weight="700" font-size="18" fill="${fg}">${name}</text>`, g(lx, 300), qr(400, (h - 240) / 2, 240));
  } else {
    const cx = w / 2;
    const sm = d.size === "sticker";
    let y = sm ? 60 : 70;
    parts.push(stars(cx, y, sm ? 30 : 34));
    y += sm ? 90 : 110;
    parts.push(`<text x="${cx}" y="${y}" text-anchor="middle" font-family="${F}" font-weight="800" font-size="${sm ? 38 : 48}" fill="${hf}">${xesc(d.head)}</text>`);
    y += 40;
    if (!sm) {
      parts.push(`<text x="${cx}" y="${y}" text-anchor="middle" font-family="${F}" font-size="21" fill="${sub}">${xesc(d.sub)}</text>`);
      y += 30;
    }
    const s = Math.min(w - 180, h - y - (sm ? 60 : 130));
    parts.push(qr(cx - s / 2, y, s));
    y += s + 46;
    if (!sm) parts.push(`<text x="${cx}" y="${y}" text-anchor="middle" font-family="${F}" font-weight="700" font-size="20" fill="${fg}">${name}</text>`, g(cx, y + 42));
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${parts.join("")}</svg>`;
}

export const ago = (iso: string, now: number): string => {
  const d = (now - new Date(iso).getTime()) / DAY;
  if (d < 1) {
    const h = Math.max(1, Math.round(d * 24));
    return `${h} hour${h > 1 ? "s" : ""} ago`;
  }
  if (d < 2) return "Yesterday";
  if (d < 7) return `${Math.round(d)} days ago`;
  if (d < 31) return `${Math.round(d / 7)} week${Math.round(d / 7) > 1 ? "s" : ""} ago`;
  return `${Math.round(d / 30)} month${Math.round(d / 30) > 1 ? "s" : ""} ago`;
};
