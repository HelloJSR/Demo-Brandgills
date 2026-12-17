import "server-only";
import { drawImage } from "@/lib/demo/ai-art";

// Sample data for the AI Studio demo (/zz-ai-studio, dev only): the same café brand as the
// Captive Portal demo, "Brew & Co" in Mumbai, with its email templates and customers,
// WhatsApp messages and contacts, a content calendar and AI Studio history. Rows have
// the shape of the real tables, so the real pages and actions read and write them.
// Everything is made up; nothing here touches the database.

type Row = Record<string, unknown>;
const DAY = 86_400_000;
const HOUR = 3_600_000;

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const uid = (kind: number, n: number) => `00000000-0000-4000-${(8000 + kind).toString(16)}-${n.toString(16).padStart(12, "0")}`;

const PEOPLE = [
  "Aditi Rao", "Kabir Malhotra", "Sneha Kulkarni", "Imran Sheikh", "Neha Joshi", "Vikram Desai", "Fatima Khan", "Arjun Pillai",
  "Riya Mehta", "Rohan Gupta", "Ananya Iyer", "Karan Shah", "Pooja Nair", "Siddharth Rao", "Meera Menon", "Aman Verma",
  "Ishita Sen", "Nikhil Jain", "Tanvi Patil", "Rahul Bose", "Zoya Qureshi", "Dev Kapoor", "Kavya Reddy", "Yash Thakur",
  "Sana Mirza", "Aryan Chopra", "Diya Bhatt", "Harsh Agarwal", "Nisha Fernandes", "Varun Saxena", "Priya Das", "Omkar Sawant",
  "Leena D'Souza", "Manav Arora", "Shreya Ghosh", "Kunal Bajaj", "Ritika Sinha", "Faraz Ali",
];
const EMAIL_TAGS = ["Regular", "Newsletter", "Bandra", "Powai", "Corporate", "Brunch club"];
const WA_TAGS = ["VIP", "Bandra", "Powai", "Kala Ghoda", "Weekend", "Corporate"];

const TEMPLATES: [string, string, string, string[]][] = [
  ["Weekend brunch is back", "This Saturday: brunch, bottomless coffee and live music ☕", "Hi {name},\n\nOur weekend brunch is back at every Brew & Co. Eggs Benedict, cardamom buns and bottomless filter coffee, 9 am to 1 pm.\n\nShow this email for a free cold brew with any brunch plate.\n\nSee you this weekend,\nTeam Brew & Co", ["Brunch club", "Weekend"]],
  ["Welcome to Brew & Co", "Welcome, {name} — your first coffee is on us", "Hi {name},\n\nThanks for joining the Brew & Co family! Show this email at any of our four cafés for a free regular coffee.\n\nWarmly,\nTeam Brew & Co", ["Welcome"]],
  ["New: Christmas menu", "Our Christmas menu is here 🎄", "Hi {name},\n\nGingerbread lattes, plum cake and a hot chocolate bar — our Christmas menu is live until 31 December.\n\nTeam Brew & Co", ["Seasonal"]],
  ["We miss you", "It's been a while, {name}", "Hi {name},\n\nWe haven't seen you in a while. Here's 15% off your next visit — just show this email.\n\nTeam Brew & Co", ["Win-back"]],
  ["Monthly newsletter · November", "What's brewing at Brew & Co this month", "Hi {name},\n\nNew single-origin beans from Coorg, a latte-art workshop in Bandra and our Powai café turns two. Here's everything new this month.\n\nTeam Brew & Co", ["Newsletter"]],
  ["Corporate catering", "Coffee for your team, delivered", "Hi {name},\n\nPlanning an offsite or a team breakfast? Brew & Co now caters coffee and bakes for teams of 10 to 200 across Mumbai.\n\nReply to this email and we'll send a menu.\n\nTeam Brew & Co", ["Corporate"]],
];

const WA_TEMPLATES: { name: string; category: "marketing" | "utility"; body: string; footer: string | null; header: string | null; buttons: Row[]; status: string; examples: string[]; tags: string[] }[] = [
  { name: "weekend_brunch", category: "marketing", header: "Weekend brunch ☕", body: "Hi {{1}}! Brunch is back this Saturday at Brew & Co, 9 am – 1 pm. Show this message for a free cold brew with any brunch plate.", footer: "Reply STOP to opt out", buttons: [{ type: "url", text: "See the menu", value: "https://example.com/menu", url_type: "static" }], status: "approved", examples: ["Aditi"], tags: ["Weekend"] },
  { name: "birthday_treat", category: "marketing", header: null, body: "Happy birthday {{1}}! 🎂 A latte on us at any Brew & Co this week. Use code {{2}} at the counter.", footer: "Brew & Co", buttons: [{ type: "copy_code", text: "Copy code", value: "BDAYLATTE" }], status: "approved", examples: ["Kabir", "BDAYLATTE"], tags: ["Birthday"] },
  { name: "order_ready", category: "utility", header: null, body: "Hi {{1}}, your order #{{2}} is ready for pickup at Brew & Co {{3}}.", footer: null, buttons: [], status: "approved", examples: ["Riya", "1042", "Bandra"], tags: ["Orders"] },
  { name: "we_miss_you", category: "marketing", header: null, body: "Hi {{1}}, we haven't seen you in a while! Your next cappuccino is on us this week.", footer: "Reply STOP to opt out", buttons: [{ type: "quick_reply", text: "Book a table" }], status: "pending", examples: ["Neha"], tags: ["Win-back"] },
  { name: "christmas_menu", category: "marketing", header: "Christmas at Brew & Co 🎄", body: "Gingerbread lattes, plum cake and a hot chocolate bar are here, {{1}}! Until 31 December at all four cafés.", footer: null, buttons: [], status: "rejected", examples: ["Imran"], tags: ["Seasonal"] },
];

const CALENDAR: [number, number, "email" | "social" | "whatsapp" | "push", string, string, "draft" | "scheduled" | "sent", boolean][] = [
  [-12, 9, "email", "November newsletter", "New beans from Coorg, the latte-art workshop and Powai's birthday.", "sent", true],
  [-8, 18, "social", "Cold brew reel", "15-second reel of the cold brew pour at Bandra, with the weekend offer.", "sent", true],
  [-5, 19, "whatsapp", "Weekend brunch reminder", "Brunch is back Saturday 9–1. Free cold brew with any plate.", "sent", true],
  [-2, 10, "push", "Rainy day hot chocolate", "It's pouring in Mumbai — hot chocolate is 20% off until 6 pm.", "sent", true],
  [1, 9, "email", "Christmas menu launch", "Gingerbread latte, plum cake, hot chocolate bar. Until 31 Dec.", "scheduled", true],
  [2, 18, "social", "Latte art workshop", "Carousel: 5 photos from the Bandra workshop + sign-up for the next one.", "scheduled", true],
  [4, 19, "whatsapp", "Weekend brunch", "Brunch is back this Saturday, free cold brew with any plate.", "scheduled", true],
  [6, 11, "social", "Meet the barista: Joel", "Short video interview with our head barista at Kala Ghoda.", "draft", false],
  [9, 9, "email", "Corporate catering", "Team breakfasts and offsites: menu and how to order.", "draft", false],
  [12, 17, "push", "Christmas eve hours", "We're open till midnight on 24 Dec at Bandra and Juhu.", "draft", false],
  [15, 19, "whatsapp", "New Year's eve", "Countdown coffee night at Bandra — RSVP for a free mocktail.", "draft", false],
  [18, 10, "email", "Year in coffee", "Our 2026 in numbers, thank-you note and a January offer.", "draft", false],
];

const AI_LIBRARY: [string, string, string, number][] = [
  ["caption", "Weekend brunch at Brew & Co Bandra, cosy and fun", "Weekend plans? Sorted. ☕🥐\nBrunch is back at Brew & Co Bandra — eggs Benedict, cardamom buns and bottomless filter coffee, 9 to 1 every Saturday.\nTag your brunch buddy 👇\n#BrewAndCo #MumbaiBrunch #BandraCafe", 2],
  ["hashtags", "Cold brew launch in Mumbai", "#ColdBrew #MumbaiCafe #BrewAndCo #CoffeeLovers #BandraEats #MumbaiFoodie #CoffeeTime #CafeHopping #SummerSips #CoffeeAddict", 6],
  ["post", "LinkedIn post about corporate catering for offices in BKC", "Coffee that keeps your team going ☕\n\nBrew & Co now caters fresh coffee and bakes for offices across Mumbai — from 10-person standups to 200-person townhalls in BKC.\n\n• Freshly brewed on site\n• Vegan and gluten-free bakes\n• Order by 6 pm, delivered by 9 am\n\nDM us for the catering menu.", 9],
  ["script", "30 sec reel: how we make our cold brew", "HOOK (0–3s): Close-up of ice cracking. \"18 hours. That's how long our cold brew takes.\"\nSHOT 1 (3–10s): Coarse-grinding the Coorg beans. VO: \"We start with single-origin beans from Coorg…\"\nSHOT 2 (10–18s): Steeping jars, time-lapse. VO: \"…steeped cold for 18 hours. No heat, no bitterness.\"\nSHOT 3 (18–26s): The pour over ice, slow motion.\nCTA (26–30s): \"Try it at any Brew & Co. Link in bio.\"", 14],
  ["ideas", "Ideas to get more weekday morning customers", "1. Commuter Club: a ₹99 coffee + bun before 9 am, stamped on a card.\n2. Desk-side delivery for offices within 1 km of each café.\n3. \"Early bird\" Instagram story every weekday at 7:30 with the day's bake.\n4. Pre-order on WhatsApp, skip the queue.\n5. Monday free refill for regulars tagged in the WiFi list.", 21],
];

// Pictures in the Library: [tool, prompt, days ago, credits].
const AI_PICTURES: ["image" | "poster", string, number, number][] = [
  ["poster", "Christmas menu, gingerbread latte and plum cake", 0.1, 0],
  ["image", "Weekend brunch table, eggs benedict, morning sun", 1.2, 0],
  ["poster", "Diwali offer, 20% off all bakes", 3.3, 6],
  ["image", "Fresh cardamom buns on a wooden tray", 5.4, 0],
  ["poster", "Monsoon special, hot chocolate and pakoras", 11.2, 0],
  ["image", "Cold brew poured over ice, close up", 16.6, 0],
  ["poster", "Powai cafe turns two, birthday week", 27.5, 6],
  ["image", "Single-origin Coorg coffee beans", 38.4, 0],
  ["poster", "Latte art workshop in Bandra", 52.1, 0],
  ["image", "Iced coffee summer launch, mango", 81.3, 0],
];

export function seedStudio(now = Date.now()): Record<string, Row[]> {
  const r = rng(9031);
  const at = (msAgo: number) => new Date(now - msAgo).toISOString();
  const pick = <T,>(list: T[]) => list[Math.floor(r() * list.length)];

  const email_templates: Row[] = TEMPLATES.map(([name, subject, body, tags], i) => ({
    id: uid(1, i + 1),
    name,
    subject,
    body,
    tags,
    html: null,
    design: null,
    created_at: at((40 - i * 6) * DAY),
    updated_at: at((12 - i * 2) * DAY + 3 * HOUR),
  }));

  const email_contacts: Row[] = PEOPLE.map((name, i) => {
    const first = name.split(" ")[0].toLowerCase().replace(/[^a-z]/g, "");
    const tags = [pick(EMAIL_TAGS), ...(r() < 0.35 ? [pick(EMAIL_TAGS)] : [])].filter((t, k, a) => a.indexOf(t) === k);
    const subscribed = r() > 0.08;
    return {
      id: uid(2, i + 1),
      name,
      email: `${first}${10 + Math.floor(r() * 89)}@example.com`,
      tags,
      subscribed,
      unsubscribed_at: subscribed ? null : at(Math.floor(r() * 20) * DAY),
      source: i % 5 === 0 ? "captive_portal" : i % 4 === 0 ? "import" : "manual",
      created_by: null,
      created_at: at((90 - i * 2) * DAY),
    };
  });

  // Emails that went out in the last month (the "sent in 30 days" figure).
  const email_messages: Row[] = Array.from({ length: 186 }, (_, i) => ({ id: uid(3, i + 1), direction: "out", status: "sent", kind: "campaign", created_at: at(Math.floor(r() * 29 * DAY)) }));
  const email_settings: Row[] = [{ sender_name: "Brew & Co", reply_to: "hello@example.com", signature: "Team Brew & Co", footer: "Brew & Co, Hill Road, Bandra West, Mumbai 400050", paused: false }];
  const email_campaigns: Row[] = [
    { id: uid(4, 1), name: "November newsletter", subject: "What's brewing this month", body: "", template_id: uid(1, 5), audience: { all: true }, status: "sent", sent_at: at(12 * DAY), total: 34, sent_count: 34, failed_count: 0, created_by: null, created_at: at(13 * DAY) },
    { id: uid(4, 2), name: "Weekend brunch", subject: "Brunch is back", body: "", template_id: uid(1, 1), audience: { tags: ["Brunch club"] }, status: "sent", sent_at: at(26 * DAY), total: 12, sent_count: 12, failed_count: 0, created_by: null, created_at: at(27 * DAY) },
  ];

  const wa_accounts: Row[] = [
    { display_name: "Brew & Co", about: "Specialty coffee, Mumbai", business_category: "Restaurant", status: "active", sender_mode: "shared", dedicated_requested_at: null, dedicated_phone: null, optout_keywords: ["STOP"], welcome_reply: null, greeting_enabled: true, away_enabled: false, away_message: null, business_hours: null, phone_number_id: null, created_at: at(150 * DAY) },
  ];
  const wa_templates: Row[] = WA_TEMPLATES.map((t, i) => ({
    id: uid(5, i + 1),
    name: t.name,
    category: t.category,
    language: "en",
    header_type: t.header ? "text" : "none",
    header_text: t.header,
    header_media_url: null,
    header_media_name: null,
    header_example: null,
    body: t.body,
    examples: t.examples,
    footer: t.footer,
    buttons: t.buttons,
    status: t.status,
    rejection_reason: t.status === "rejected" ? "The header has an emoji WhatsApp didn't accept. Remove it and submit again." : null,
    provider_name: null,
    tags: t.tags,
    created_at: at((50 - i * 8) * DAY),
  }));
  const wa_contacts: Row[] = PEOPLE.slice(0, 34).map((name, i) => {
    const optedIn = r() > 0.07;
    return {
      id: uid(6, i + 1),
      name,
      phone: `91${pick(["98", "99", "97", "90", "88"])}${String(Math.floor(r() * 1e8)).padStart(8, "0")}`,
      tags: [pick(WA_TAGS), ...(r() < 0.3 ? [pick(WA_TAGS)] : [])].filter((t, k, a) => a.indexOf(t) === k),
      opted_in: optedIn,
      opted_out_at: optedIn ? null : at(Math.floor(r() * 30) * DAY),
      opt_out_reason: optedIn ? null : "Replied STOP",
      source: i % 4 === 0 ? "captive_portal" : i % 3 === 0 ? "import" : "manual",
      created_by: null,
      created_at: at((80 - i * 2) * DAY),
    };
  });
  const wa_campaigns: Row[] = [
    { id: uid(7, 1), name: "Weekend brunch reminder", template_id: uid(5, 1), status: "sent", scheduled_at: null, started_at: at(5 * DAY), sent_at: at(5 * DAY), resend_count: 0, created_at: at(6 * DAY) },
    { id: uid(7, 2), name: "Birthday treats · November", template_id: uid(5, 2), status: "sent", scheduled_at: null, started_at: at(18 * DAY), sent_at: at(18 * DAY), resend_count: 0, created_at: at(19 * DAY) },
  ];
  // Every 6th number of the brunch reminder failed (so Resend and the Summary have something to show).
  const FAILS = ["131026: Message undeliverable", "131049: Meta chose not to deliver this message"];
  const wa_campaign_recipients: Row[] = wa_contacts
    .filter((c) => c.opted_in)
    .flatMap((c, i) => {
      const failed = i % 6 === 5;
      const base = { contact_id: c.id, contact_name: c.name, phone: c.phone, attempt_count: 1, delivered_at: null, read_at: null, replied_at: null };
      return [
        { ...base, id: uid(8, i * 2 + 1), campaign_id: uid(7, 1), status: failed ? "failed" : pick(["delivered", "read", "read", "sent"]), error: failed ? FAILS[i % 2] : null, sent_at: failed ? null : at(5 * DAY), last_attempt_at: at(5 * DAY), replied: !failed && r() < 0.15, created_at: at(5 * DAY) },
        ...(i % 3 === 0 ? [{ ...base, id: uid(8, i * 2 + 2), campaign_id: uid(7, 2), status: "read", error: null, sent_at: at(18 * DAY), last_attempt_at: at(18 * DAY), replied: false, created_at: at(18 * DAY) }] : []),
      ];
    });
  // One "first send" per campaign, and what happened to each number in it.
  const wa_campaign_rounds: Row[] = wa_campaigns.map((c, k) => ({ id: uid(11, k + 1), campaign_id: c.id, round_no: 1, kind: "initial", triggered_by: null, started_at: c.sent_at, finished_at: c.sent_at }));
  const wa_campaign_attempts: Row[] = wa_campaign_recipients.map((x, k) => ({
    id: uid(12, k + 1),
    campaign_id: x.campaign_id,
    round_id: wa_campaign_rounds.find((rd) => rd.campaign_id === x.campaign_id)!.id,
    recipient_id: x.id,
    status: x.status,
    error: x.error,
    created_at: x.last_attempt_at,
  }));

  const day0 = Math.floor((now + 5.5 * HOUR) / DAY) * DAY - 5.5 * HOUR;
  const content_campaigns: Row[] = CALENDAR.map(([d, h, channel, name, brief, status, ready], i) => ({
    id: uid(9, i + 1),
    channel,
    name,
    brief,
    status,
    ready,
    start_at: new Date(day0 + d * DAY + h * HOUR).toISOString(),
    created_at: at(30 * DAY),
  }));

  const ai_usage_logs: Row[] = AI_LIBRARY.map(([tool, prompt, output, daysAgo], i) => ({
    id: uid(10, i + 1),
    tool: `brand.${tool}`,
    provider: "demo",
    model: "demo",
    prompt,
    output,
    credits_used: 0,
    status: "success",
    hidden_at: null,
    created_at: at(daysAgo * DAY + 4 * HOUR),
  }));
  AI_PICTURES.forEach(([tool, prompt, daysAgo, credits], i) =>
    ai_usage_logs.push({ id: uid(10, 50 + i), tool: `brand.${tool}`, provider: "demo", model: "demo", prompt, output: drawImage(tool, prompt), credits_used: credits, status: "success", hidden_at: null, created_at: at(Math.round(daysAgo * DAY)) }),
  );
  // A few more uses for the Usage chart (no output kept).
  for (let k = 0; k < 18; k++) ai_usage_logs.push({ id: uid(10, 100 + k), tool: `brand.${pick(["caption", "hashtags", "post", "image", "ideas"])}`, provider: "demo", model: "demo", prompt: null, output: null, credits_used: k % 6 === 0 ? 2 : 0, status: "success", hidden_at: null, created_at: at(Math.floor(r() * 28) * DAY + Math.floor(r() * 12) * HOUR) });

  const brand_profiles: Row[] = [{ logo_url: null, ai_voice: { voice: "Warm, friendly and a little playful — like a barista who knows your order", audience: "Young professionals and students in Mumbai who love good coffee", avoid: "Slang, long paragraphs, discounts above 20%" } }];

  return { email_templates, email_contacts, email_messages, email_settings, email_campaigns, email_automations: [], wa_accounts, wa_templates, wa_contacts, wa_campaigns, wa_campaign_recipients, wa_campaign_rounds, wa_campaign_attempts, content_campaigns, ai_usage_logs, brand_profiles, access_unlocks: [] };
}
