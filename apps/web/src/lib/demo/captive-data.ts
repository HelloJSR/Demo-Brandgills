import "server-only";
import { DEFAULT_FIELDS, DEFAULT_SETTINGS, type WifiGuest, type WifiOffer, type WifiOutlet, type WifiReminder, type WifiSettings } from "@/lib/wifi/types";
import type { GuestRhythm, OutletHealth, WifiSegment, WifiSend } from "@/lib/wifi/upgrades";
import { analyzeReview, DEFAULT_GR_SETTINGS, type GrConnection, type GrFeedback, type GrLocation, type GrRequest, type GrReview, type GrSettings } from "@/lib/google-reviews/types";

// Sample data for the Captive Portal demo (/zz-captive, dev only): one café brand, "Brew & Co"
// in Mumbai, with four stores, WiFi guests and their visits, offers, reminders, Google
// reviews and requests. Everything is made up and built fresh around "now", from a fixed
// seed, so the demo looks the same on every load. Nothing here touches the database.

export const DEMO_BRAND_ID = "00000000-0000-4000-8000-00000000demo";
export const DEMO_TZ = "Asia/Kolkata";
const DAY = 86_400_000;
const HOUR = 3_600_000;

/** Small seeded random numbers (mulberry32), so the demo is the same every time. */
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

const NAMES = [
  "Aditi Rao", "Kabir Malhotra", "Sneha Kulkarni", "Imran Sheikh", "Neha Joshi", "Vikram Desai", "Fatima Khan", "Arjun Pillai",
  "Riya Mehta", "Rohan Gupta", "Ananya Iyer", "Karan Shah", "Pooja Nair", "Siddharth Rao", "Meera Menon", "Aman Verma",
  "Ishita Sen", "Nikhil Jain", "Tanvi Patil", "Rahul Bose", "Zoya Qureshi", "Dev Kapoor", "Kavya Reddy", "Yash Thakur",
  "Sana Mirza", "Aryan Chopra", "Diya Bhatt", "Harsh Agarwal", "Nisha Fernandes", "Varun Saxena", "Priya Das", "Omkar Sawant",
  "Leena D'Souza", "Manav Arora", "Shreya Ghosh", "Kunal Bajaj", "Ritika Sinha", "Faraz Ali", "Megha Iyer", "Tushar Naik",
  "Alisha Pinto", "Sameer Kohli", "Gauri Deshpande", "Raj Malhotra", "Swati Mishra", "Abhay Kulkarni", "Naina Kapoor", "Joel Dsouza",
  "Payal Shah", "Ishaan Bhalla", "Rhea Banerjee", "Akash Yadav", "Tara Krishnan", "Hemant Joshi", null, null, null, null,
  "Ayesha Siddiqui", "Pranav Rane", "Mitali Shetty", "Chirag Doshi", "Bhavna Rawat", "Neil Fonseca", "Ruchi Tiwari", "Zubin Irani",
  "Lavanya Murthy", "Parth Vora", "Simran Gill", "Aditya Bhosale",
];
const HEARD = ["Instagram", "Google Maps", "A friend", "Walking by"];
const TAGS = ["Regular", "Staff", "Family", "Influencer", "Corporate"];

export interface DemoWifi {
  settings: WifiSettings;
  outlets: WifiOutlet[];
  guests: WifiGuest[];
  offers: WifiOffer[];
  reminders: WifiReminder[];
  segments: WifiSegment[];
  sends: WifiSend[];
  /** Every WiFi login: who, which store, when, first time or back again. */
  visits: { id: string; guest_id: string | null; outlet_id: string; at: number; returning: boolean; skipped: boolean }[];
  health: Record<string, OutletHealth>;
  rhythm: Record<string, GuestRhythm>;
}

/** Hour of the day in IST for a timestamp. */
const istHour = (t: number) => new Date(t + 5.5 * HOUR).getUTCHours();
/** A login time on a given day, weighted to café hours (8 am – 10 pm IST). */
function loginAt(dayStart: number, r: () => number) {
  const peaks = [9, 10, 10, 11, 12, 13, 13, 14, 16, 17, 18, 19, 19, 20, 21];
  const h = peaks[Math.floor(r() * peaks.length)];
  // dayStart is already midnight in India (as a UTC timestamp), so just add the hour.
  return dayStart + h * HOUR + Math.floor(r() * 59) * 60_000;
}

export function demoWifi(now = Date.now()): DemoWifi {
  const r = rng(4821);
  const at = (msAgo: number) => new Date(now - msAgo).toISOString();
  const istMidnight = (t: number) => Math.floor((t + 5.5 * HOUR) / DAY) * DAY - 5.5 * HOUR;
  const today0 = istMidnight(now);

  const outlets: WifiOutlet[] = [
    { id: "o-bandra", code: "BC-4821", name: "Brew & Co · Bandra", city: "Mumbai", ssid: "BrewCo-Guest", wifi_password: null, router: "TP-Link Omada", active: true, created_at: at(200 * DAY), setup_steps: 4, poster: null },
    { id: "o-powai", code: "BC-5132", name: "Brew & Co · Powai", city: "Mumbai", ssid: "BrewCo-Powai", wifi_password: null, router: "MikroTik", active: true, created_at: at(170 * DAY), setup_steps: 4, poster: null },
    { id: "o-kala", code: "BC-7710", name: "Brew & Co · Kala Ghoda", city: "Mumbai", ssid: "BrewCo-KG", wifi_password: "brewco2024", router: "TP-Link Omada", active: true, created_at: at(120 * DAY), setup_steps: 4, poster: null },
    { id: "o-juhu", code: "BC-9034", name: "Brew & Co · Juhu", city: "Mumbai", ssid: "BrewCo-Juhu", wifi_password: null, router: "UniFi", active: true, created_at: at(3 * DAY), setup_steps: 1, poster: null },
  ];
  const live = ["o-bandra", "o-bandra", "o-bandra", "o-powai", "o-powai", "o-kala"];

  const guests: WifiGuest[] = [];
  const visits: DemoWifi["visits"] = [];
  const thisMonth = new Date(now + 5.5 * HOUR).getUTCMonth() + 1;
  NAMES.forEach((name, i) => {
    const id = `g-${String(i + 1).padStart(3, "0")}`;
    const home = live[Math.floor(r() * live.length)];
    // A mix: regulars, occasional guests, one-time visitors, and some who stopped coming.
    const kind = r();
    const count = kind < 0.25 ? 8 + Math.floor(r() * 18) : kind < 0.6 ? 2 + Math.floor(r() * 5) : 1;
    const firstAgo = Math.max(count + 2, Math.floor(r() * 170) + 5);
    // Kala Ghoda's router has been quiet for a day (the "check the store" tip).
    const stopped = kind > 0.25 && kind < 0.4 ? 35 + Math.floor(r() * 40) : home === "o-kala" ? 2 : 0;
    const lastAgo = Math.min(firstAgo, stopped + Math.floor(r() * (kind < 0.25 ? 3 : 20)));
    const times: number[] = [];
    for (let v = 0; v < count; v++) {
      const ago = count === 1 ? lastAgo : Math.round(lastAgo + ((firstAgo - lastAgo) * v) / Math.max(1, count - 1));
      times.push(loginAt(today0 - ago * DAY, r));
    }
    times.sort((a, b) => a - b);
    const capped = times.map((t) => Math.min(t, now - 20 * 60_000 - Math.floor(r() * 40) * 60_000));
    capped.forEach((t, v) => visits.push({ id: `${id}-v${v}`, guest_id: id, outlet_id: v === 0 || r() > 0.2 ? home : live[Math.floor(r() * live.length)], at: t, returning: v > 0, skipped: false }));
    const first = name ? name.split(" ")[0].toLowerCase() : null;
    const bdayThisMonth = i % 9 === 0;
    const bday = r() < 0.65 ? `${String(1 + Math.floor(r() * 27)).padStart(2, "0")}/${String(bdayThisMonth ? thisMonth : 1 + Math.floor(r() * 12)).padStart(2, "0")}` : null;
    const tags = count >= 8 ? ["Regular", ...(r() < 0.2 ? ["Corporate"] : [])] : r() < 0.12 ? [TAGS[2 + Math.floor(r() * 3)]] : [];
    guests.push({
      id,
      mobile: `91${["98", "99", "97", "90", "88"][Math.floor(r() * 5)]}${String(Math.floor(r() * 1e8)).padStart(8, "0")}`,
      name,
      email: first && r() < 0.55 ? `${first}${Math.floor(r() * 90) + 10}@gmail.com` : null,
      birthday: bday,
      answers: r() < 0.7 ? { q1: { label: "How did you hear about us?", value: HEARD[Math.floor(r() * HEARD.length)] } } : {},
      consent_offers: r() < 0.72,
      visits: count,
      first_outlet_id: home,
      last_outlet_id: home,
      first_seen: new Date(capped[0]).toISOString(),
      last_seen: new Date(capped[capped.length - 1]).toISOString(),
      tags,
      note: count >= 15 && r() < 0.5 ? "Usually orders a flat white, sits by the window." : null,
    });
  });
  // A few guests who skipped the form, and a couple on the WiFi right now.
  for (let k = 0; k < 14; k++) visits.push({ id: `skip-${k}`, guest_id: null, outlet_id: live[k % live.length], at: loginAt(today0 - Math.floor(r() * 60) * DAY, r), returning: false, skipped: true });
  const nowGuests = guests.filter((g) => g.visits >= 8).slice(0, 3);
  nowGuests.forEach((g, k) => {
    const t = now - (12 + k * 25) * 60_000;
    visits.push({ id: `${g.id}-now`, guest_id: g.id, outlet_id: g.last_outlet_id ?? "o-bandra", at: t, returning: true, skipped: false });
    g.visits += 1;
    g.last_seen = new Date(t).toISOString();
  });
  visits.sort((a, b) => b.at - a.at);

  const health: Record<string, OutletHealth> = {};
  for (const o of outlets) {
    const vs = visits.filter((v) => v.outlet_id === o.id);
    let list = vs;
    if (o.id === "o-kala") list = vs.filter((v) => v.at < now - 26 * HOUR);
    health[o.id] = {
      last_at: list[0] ? new Date(list[0].at).toISOString() : null,
      total: list.length,
      today: list.filter((v) => v.at >= today0).length,
      week: list.filter((v) => v.at >= now - 7 * DAY).length,
      prevWeek: list.filter((v) => v.at < now - 7 * DAY && v.at >= now - 14 * DAY).length,
    };
  }

  const rhythm: Record<string, GuestRhythm> = {};
  for (const g of guests) {
    const mine = visits.filter((v) => v.guest_id === g.id && v.at >= now - 90 * DAY);
    if (!mine.length) continue;
    const week = Array.from({ length: 7 }, (_, d) => mine.some((v) => v.at >= today0 - d * DAY && v.at < today0 - (d - 1) * DAY));
    const weekend = mine.filter((v) => [0, 6].includes(new Date(v.at + 5.5 * HOUR).getUTCDay())).length / mine.length;
    const slots = [0, 0, 0];
    mine.forEach((v) => slots[istHour(v.at) < 12 ? 0 : istHour(v.at) < 17 ? 1 : 2]++);
    rhythm[g.id] = { days7: week.filter(Boolean).length, week, weekend, slot: slots.indexOf(Math.max(...slots)) };
  }

  const offers: WifiOffer[] = [
    { id: "of-1", name: "Welcome: 10% off", trigger: "first_visit", trigger_n: null, channel: "whatsapp", message: "Hi {name}, thanks for visiting Brew & Co! Here's 10% off your next coffee: WELCOME10", active: true, created_at: at(150 * DAY) },
    { id: "of-2", name: "We miss you", trigger: "no_visit", trigger_n: 30, channel: "whatsapp", message: "Hi {name}, we haven't seen you in a while ☕ Your next cappuccino is on us this week: MISSYOU", active: true, created_at: at(140 * DAY) },
    { id: "of-3", name: "5th visit treat", trigger: "nth_visit", trigger_n: 5, channel: "sms", message: "{name}, it's your 5th visit! A free cookie with your next order: COOKIE5", active: true, created_at: at(90 * DAY) },
    { id: "of-4", name: "Birthday latte", trigger: "birthday", trigger_n: null, channel: "whatsapp", message: "Happy birthday {name}! 🎂 A latte on us this week: BDAYLATTE", active: false, created_at: at(60 * DAY) },
  ];

  const sends: WifiSend[] = guests
    .filter((g) => g.consent_offers)
    .slice(0, 22)
    .map((g, k) => {
      const key = k % 3 === 0 ? "miss" : k % 3 === 1 ? "welcome" : "bday";
      return { id: `s-${k}`, guest_id: g.id, offer_key: key, offer_name: key === "miss" ? "We miss you" : key === "bday" ? "Birthday latte" : "Welcome: 10% off", code: `BC${1000 + k}`, status: k % 5 === 0 ? "used" : "sent", created_at: at((k * 3 + 2) * DAY) };
    });

  const monthStart = new Date(Date.UTC(new Date(now).getUTCFullYear(), new Date(now).getUTCMonth(), 1));
  const dayOf = (d: number) => new Date(monthStart.getTime() + (d - 1) * DAY).toISOString().slice(0, 10);
  const reminders: WifiReminder[] = [
    { id: "rm-1", on_date: dayOf(6), note: "Weekend brunch offer goes live" },
    { id: "rm-2", on_date: dayOf(14), note: "Restock the QR table tents at Powai" },
    { id: "rm-3", on_date: dayOf(24), note: "Christmas menu post + WiFi poster swap" },
  ];
  const segments: WifiSegment[] = [{ id: "sg-1", name: "Lunch regulars", min_visits: 3, away_days: 0, outlet_id: null, consent_only: true, filters: null }];

  const settings: WifiSettings = {
    ...DEFAULT_SETTINGS,
    fields: DEFAULT_FIELDS,
    welcome_title: "Welcome to Brew & Co",
    welcome_text: "Free WiFi for our guests. Tell us a little about you and you're online.",
    session_hours: 2,
    remember_days: 30,
    after_connect: "google_review",
    after_url: null,
  };

  return { settings, outlets, guests, offers, reminders, segments, sends, visits, health, rhythm };
}

// ---------------------------------------------------------------------------
// Google Reviews
// ---------------------------------------------------------------------------

const REVIEWS: [number, string | null, string][] = [
  [5, "Best cold brew in Bandra. The baristas remember my order every time!", "Aarav Shah"],
  [5, "Lovely place to work from. Fast WiFi, great coffee and the almond croissant is a must.", "Megha Iyer"],
  [4, "Coffee is excellent, a bit noisy around lunch but the staff are friendly.", "Rohit Menon"],
  [2, "Waited 20 minutes for a flat white on Sunday. Coffee was good but service was slow.", "R. Fernandes"],
  [5, "Cosy corner, amazing cappuccino and the staff were very helpful.", "Sana Mirza"],
  [3, "Food was okay, coffee was great. Prices are a little high for the portion size.", "Kunal Bajaj"],
  [5, "Perfect breakfast spot. Eggs Benedict and a latte, can't go wrong.", "Priya Das"],
  [1, "Rude staff at the counter and my order was wrong. Very disappointed.", "Anonymous"],
  [4, "Nice ambience and good music. The sandwiches could be warmer.", "Dev Kapoor"],
  [5, "Their cardamom bun is the best thing I've eaten this year!", "Tara Krishnan"],
  [5, null, "Neha Joshi"],
  [4, "Great coffee, clean place. Parking is hard to find though.", "Vikram Desai"],
  [5, "The team made my birthday special with a free latte. Thank you!", "Ayesha Siddiqui"],
  [3, "Average experience. Coffee was fine, the table was not cleaned.", "Harsh Agarwal"],
  [5, "Excellent espresso and very polite staff. Will visit again.", "Leena D'Souza"],
  [4, "Good place for meetings, WiFi works well. A little crowded on weekends.", "Sameer Kohli"],
  [2, "Too expensive for a small cup. The cake was dry.", "Omkar Sawant"],
  [5, "Friendly baristas and the best latte art in Powai.", "Ishita Sen"],
  [5, "My go-to café. Calm in the mornings, lovely staff.", "Arjun Pillai"],
  [4, "Tasty pastries, nice coffee. Service could be quicker at peak time.", "Riya Mehta"],
  [5, "Loved the pour-over, the barista explained the beans. Great experience.", "Zubin Irani"],
  [1, "Found a hair in my sandwich. Not acceptable.", "Bhavna Rawat"],
  [5, "Super clean, great coffee, good WiFi. Ideal for remote work.", "Chirag Doshi"],
  [4, "Good food and drinks. A bit pricey but worth it.", "Mitali Shetty"],
];

export interface DemoGr {
  settings: GrSettings;
  connection: GrConnection;
  locations: GrLocation[];
  reviews: GrReview[];
  requests: GrRequest[];
  feedback: GrFeedback[];
}

export function demoGr(now = Date.now()): DemoGr {
  const r = rng(7710);
  const at = (msAgo: number) => new Date(now - msAgo).toISOString();
  const locations: GrLocation[] = [
    { id: "l-bandra", google_name: "locations/1001", title: "Brew & Co · Bandra", address: "Hill Road, Bandra West, Mumbai 400050", place_id: "ChIJdemoBandra", review_url: "https://search.google.com/local/writereview?placeid=ChIJdemoBandra", lat: 19.0544, lng: 72.8355, rating: 4.6, total_reviews: 312, poster: null, active: true, synced_at: at(2 * HOUR) },
    { id: "l-powai", google_name: "locations/1002", title: "Brew & Co · Powai", address: "Hiranandani Gardens, Powai, Mumbai 400076", place_id: "ChIJdemoPowai", review_url: "https://search.google.com/local/writereview?placeid=ChIJdemoPowai", lat: 19.1176, lng: 72.906, rating: 4.4, total_reviews: 198, poster: null, active: true, synced_at: at(2 * HOUR) },
    { id: "l-kala", google_name: "locations/1003", title: "Brew & Co · Kala Ghoda", address: "Rampart Row, Kala Ghoda, Fort, Mumbai 400001", place_id: "ChIJdemoKala", review_url: "https://search.google.com/local/writereview?placeid=ChIJdemoKala", lat: 18.9281, lng: 72.8317, rating: 4.2, total_reviews: 141, poster: null, active: true, synced_at: at(2 * HOUR) },
  ];
  const reviews: GrReview[] = REVIEWS.map(([rating, comment, name], i) => {
    const a = analyzeReview(rating, comment);
    // The newest dozen in the last month, the rest spread over the five months before.
    const ago = (i < 12 ? i * 2.4 + r() * 2 : 32 + (i - 12) * 12 + r() * 6) * DAY;
    const replied = rating >= 4 ? r() < 0.75 : r() < 0.3;
    const source = replied ? (rating === 5 ? "auto" : r() < 0.5 ? "ai" : "manual") : null;
    const draft = !replied && rating >= 3 ? `Thank you for your feedback, ${name.split(" ")[0]}! We're glad you enjoyed the coffee — we'll work on ${rating === 3 ? "keeping the tables tidy" : "speeding things up at peak time"}. Hope to see you again soon. — Team Brew & Co` : null;
    return {
      id: `rv-${i + 1}`,
      location_id: locations[i % 3].id,
      google_name: `locations/100${(i % 3) + 1}/reviews/${i + 1}`,
      reviewer_name: name,
      reviewer_photo: null,
      rating,
      comment,
      reviewed_at: at(ago),
      reply: replied ? `Thank you so much, ${name.split(" ")[0]}! ${rating >= 4 ? "We're happy you loved it" : "We're sorry about this and have shared it with the team"}. See you again soon. — Team Brew & Co` : null,
      replied_at: replied ? at(ago - 3 * HOUR) : null,
      reply_source: source,
      draft,
      draft_tone: draft ? "warm" : null,
      sentiment: a.sentiment,
      emotion: a.emotion,
      topics: a.topics,
      alert_seen: rating > 2 || i > 10,
    };
  });
  const requests: GrRequest[] = [
    { id: "rq-1", location_id: "l-bandra", audience: "wifi", send_when: "2h", message: "Hi {name}, thanks for visiting Brew & Co Bandra! Could you share a quick review? {link}", recipients: 86, status: "sent", created_at: at(9 * DAY) },
    { id: "rq-2", location_id: null, audience: "loyalty", send_when: "next", message: "Hi {name}, loved having you at Brew & Co. A quick review means a lot: {link}", recipients: 124, status: "sent", created_at: at(4 * DAY) },
    { id: "rq-3", location_id: "l-powai", audience: "recent", send_when: "now", message: "Thanks for coming in today, {name}! Tell us how we did: {link}", recipients: 31, status: "sending", created_at: at(3 * HOUR) },
  ];
  const feedback: GrFeedback[] = [
    { id: "fb-1", location_id: "l-kala", rating: 2, message: "Music was too loud, couldn't take a call.", contact: "+91 98201 44310", created_at: at(1 * DAY) },
    { id: "fb-2", location_id: "l-bandra", rating: 3, message: "The washroom needs cleaning more often.", contact: null, created_at: at(3 * DAY) },
    { id: "fb-3", location_id: "l-powai", rating: 1, message: "My order took 25 minutes and nobody told me why.", contact: "kunal.b@gmail.com", created_at: at(6 * DAY) },
    { id: "fb-4", location_id: "l-bandra", rating: 2, message: "Croissant was stale.", contact: null, created_at: at(11 * DAY) },
  ];
  return {
    settings: { ...DEFAULT_GR_SETTINGS, keywords: ["coffee", "Bandra", "breakfast", "WiFi"], signature: "Team Brew & Co" },
    connection: { google_email: "owner@brewandco.in", account_name: "Brew & Co", status: "connected", connected_at: at(120 * DAY), last_sync_at: at(2 * HOUR), last_error: null },
    locations,
    reviews,
    requests,
    feedback,
  };
}
