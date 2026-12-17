import "server-only";
import { AI_TOOLS } from "@brandgills/shared";
import type { AiCampaignPlan } from "@/lib/ai-plan";
import { demoDb, demoStore } from "@/lib/demo/store";
import { DEMO_AI_LIMIT } from "@/lib/demo/studio-env";
import { cap, drawFromPicture, drawImage, topicOf } from "@/lib/demo/ai-art";

// The AI Studio demo's "AI" (/zz-ai-studio, dev only): every AI action answers here with
// writing built from the prompt and the brand voice, and images drawn as SVG. No AI
// provider is called and no credits are used. Each use is logged in the demo store, so
// the Library and Usage tabs fill up like the real ones.

type Row = Record<string, unknown>;
const BRAND = "Brew & Co";
const logs = () => (demoStore().studio.ai_usage_logs ??= []) as Row[];
const FREE = /^(writing_assist|content_plan|whatsapp_ai|review_reply)\./;

/** Free uses left this month after the ones already logged. */
export function demoFreeLeft(): number {
  const month = new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString();
  const used = logs().filter((r) => r.status === "success" && !FREE.test(String(r.tool)) && String(r.created_at) >= month).length;
  return Math.max(0, DEMO_AI_LIMIT - used);
}

/** Logs one use; returns its Library id. */
async function log(tool: string, prompt: string, output: string | null): Promise<string | undefined> {
  const { data } = await demoDb().from("ai_usage_logs").insert({ tool, provider: "demo", model: "demo", prompt, output, credits_used: 0, status: "success" }).select("id").single();
  return (data as { id?: string } | null)?.id;
}

const words = (s: string) => s.toLowerCase().match(/[a-zऀ-ॿ]{3,}/g) ?? [];
const STOP = new Set(["the", "and", "for", "with", "our", "your", "about", "this", "that", "from", "into", "make", "write", "post", "caption", "please", "some", "new", "get", "more", "how", "what", "who", "are", "was", "will", "can", "all", "any", "brew", "plan", "week", "ideas"]);
const keyWords = (s: string) => Array.from(new Set(words(s).filter((w) => !STOP.has(w)))).slice(0, 6);
const tagOf = (w: string) => `#${w.replace(/[^a-z0-9]/gi, "").replace(/^./, (c) => c.toUpperCase())}`;

function hashtags(prompt: string, n = 10): string {
  const base = ["#BrewAndCo", "#MumbaiCafe", "#CoffeeLovers", "#MumbaiFoodie", "#CafeHopping", "#CoffeeTime", "#SpecialtyCoffee", "#BandraEats", "#WeekendVibes", "#SupportLocal"];
  return Array.from(new Set([...keyWords(prompt).map(tagOf), ...base])).slice(0, n).join(" ");
}

function writeText(tool: string, prompt: string, o: { platform?: string | null; tone?: string | null; length?: string | null }): string {
  const topic = topicOf(prompt);
  const plain = o.tone === "professional";
  const fun = o.tone === "funny" || o.tone === "playful" || o.tone === "casual";
  const e = (s: string) => (plain ? "" : s);
  const long = o.length === "long";
  const short = o.length === "short";
  switch (tool) {
    case "hashtags":
      return hashtags(prompt, long ? 20 : short ? 8 : 15);
    case "caption": {
      const hook = fun ? `Plot twist: ${topic.toLowerCase()} just got better ${e("😄")}` : `${cap(topic)} ${e("☕✨")}`;
      const body = short
        ? `Find it at ${BRAND}.`
        : `Fresh coffee, warm bakes and a seat by the window, all waiting for you.${long ? `\nWe roast our beans in small batches and bake every morning, so it tastes as good as it looks. Come early, the cardamom buns go fast!` : ""}`;
      // Three numbered options, like the real AI.
      return [
        `1. ${hook}\n${body}\n${fun ? "Tag the friend who owes you a coffee" : "Tag someone you'd bring along"} ${e("👇")}\n\n${hashtags(prompt, 6)}`,
        `2. You bring the gossip, we'll bring the coffee.\n${cap(topic)}, all week at ${BRAND}. Who are you coming with?\n\n${hashtags(prompt, 4)}`,
        `3. Your table is ready.\n${cap(topic)}. Message us to save a seat.\n\n${hashtags(prompt, 4)}`,
      ].join("\n\n");
    }
    case "post": {
      if (o.platform === "linkedin")
        return `${cap(topic)}.\n\nAt ${BRAND} we believe great coffee makes better days, so we've made it easier than ever:\n\n• Freshly brewed, single-origin coffee\n• Bakes made every morning in our kitchen\n• Four cafés across Mumbai, open from 8 am\n\nWe'd love to hear what you think — drop a comment or visit us this week.\n\n#BrewAndCo #Mumbai #Coffee`;
      return `${e("✨ ")}${cap(topic)}${e(" ✨")}\n\n${BRAND} has something new for you: ${topic.toLowerCase()}.${short ? "" : "\nCome in this week, grab your favourite brew and tell us what you think."}${long ? "\nAvailable at Bandra, Powai, Kala Ghoda and Juhu, 8 am to 11 pm." : ""}\n\n${e("📍 ")}Brew & Co, Mumbai\n${hashtags(prompt, 5)}`;
    }
    case "script":
      return `TITLE: ${cap(topic)}\n\nHOOK (0–3s): Close-up, steam rising from a fresh cup. On-screen text: "${cap(topic)}?"\nSHOT 1 (3–10s): The barista at ${BRAND} Bandra at work. VO: "Here's how we do ${topic.toLowerCase()}."\nSHOT 2 (10–18s): Quick cuts of the bakes and the pour, matched to the beat.\nSHOT 3 (18–25s): A customer's first sip, a smile to camera.\nCTA (25–30s): "Find us at ${BRAND} — link in bio." Logo + handle.\n\nMusic: upbeat lo-fi. Captions on screen throughout.`;
    case "blog":
      return `${cap(topic)}: a guide from ${BRAND}\n\n${cap(topic)} is one of our favourite things to talk about. Here's what we've learned serving thousands of cups across Mumbai.\n\n1. Start with the beans\nWe buy single-origin beans from Coorg and Chikmagalur and roast them in small batches every week.\n\n2. Get the details right\nWater temperature, grind size and timing make the difference between a good cup and a great one.\n\n3. Make it a ritual\nThe best coffee is the one you take a moment to enjoy — at the window seat, with a friend, or with a good book.\n\nCome and try it at any of our four cafés in Bandra, Powai, Kala Ghoda and Juhu. We'll see you soon.`;
    case "ideas":
    default:
      return [
        `1. "${cap(topic)}" week: a daily story series showing one behind-the-scenes moment at ${BRAND}.`,
        `2. A regulars' challenge — collect 5 stamps this month, get a free bake. Share it on WhatsApp with the WiFi guest list.`,
        `3. Partner with 2–3 Mumbai food creators for a "first sip" reel at each café.`,
        `4. A limited drink named after the idea, only on weekends, announced by email on Thursday.`,
        `5. Ask customers to post their cup with #BrewAndCo — the best photo each week wins a free coffee.`,
      ].join("\n");
  }
}

// ---------------------------------------------------------------------------
// The actions
// ---------------------------------------------------------------------------

/** `pic`: the starting picture (uploaded or from the Library), shown with the new look. */
export async function demoGenerateAi(toolId: string, prompt: string, o: { platform: string | null; tone: string | null; length: string | null }, pic?: string) {
  const tool = AI_TOOLS.find((t) => t.id === toolId && t.portals.includes("brand"));
  if (!tool) return { error: "Unknown AI tool." };
  if (tool.kind === "video") return { error: "AI video isn't in the demo: it needs the paid video model." };
  if (tool.kind === "image") {
    const image = pic ? drawFromPicture(tool.id, prompt, pic) : drawImage(tool.id, prompt);
    const logId = await log(`brand.${tool.id}`, prompt, image);
    return { image, logId, charged: 0, freeLeft: demoFreeLeft(), at: Date.now() };
  }
  const text = writeText(tool.id, prompt, o);
  await log(`brand.${tool.id}`, prompt, text);
  return { text, charged: 0, freeLeft: demoFreeLeft(), at: Date.now() };
}

const HINGLISH: [RegExp, string][] = [
  [/\bcome\b/gi, "aao"],
  [/\bthis week\b/gi, "is hafte"],
  [/\btoday\b/gi, "aaj"],
  [/\bfriend\b/gi, "dost"],
  [/\bwith\b/gi, "ke saath"],
  [/\bthe best\b/gi, "sabse best"],
  [/\bsee you\b/gi, "milte hain"],
];
export async function demoRefineAiText(toolId: string, text: string, how: string): Promise<{ text: string; charged: number; freeLeft: number }> {
  // Numbered options: change each one and keep the numbers.
  const parts = text.split(/^\d\.\s+/m).map((p) => p.trim()).filter(Boolean);
  if (/^1\.\s/.test(text.trim()) && parts.length > 1) {
    const done = [];
    for (const p of parts) done.push((await demoRefineAiText(toolId, p, how)).text);
    return { text: done.map((t, i) => `${i + 1}. ${t}`).join("\n\n"), charged: 0, freeLeft: demoFreeLeft() };
  }
  let out = text.trim();
  const sentences = out.split(/(?<=[.!?])\s+|\n+/).filter(Boolean);
  switch (how) {
    case "shorter":
      out = sentences.slice(0, Math.max(1, Math.ceil(sentences.length / 2))).join(" ");
      break;
    case "longer":
      out = `${out}\n\nWe roast in small batches and bake every morning at ${BRAND}, so every visit tastes fresh. See you soon!`;
      break;
    case "fun":
      out = `${out.replace(/\.(\s|$)/g, "!$1")}\n\n(Warning: may cause sudden coffee cravings 😄)`;
      break;
    case "professional":
      out = out.replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, "").replace(/!+/g, ".").replace(/[ \t]+\n/g, "\n").trim();
      break;
    case "emoji":
      out = sentences.map((s, i) => `${s} ${["☕", "✨", "🥐", "😍", "👇"][i % 5]}`).join("\n");
      break;
    case "arabic":
      out = `استمتع بأفضل قهوة في مومباي مع ${BRAND}! ☕\nقهوة طازجة ومخبوزات دافئة كل صباح.\nزورونا هذا الأسبوع في باندرا أو بواي أو كالا غودا أو جوهو.`;
      break;
    case "hindi":
      out = `${BRAND} में इस हफ़्ते कुछ ख़ास है। ☕\nताज़ी कॉफ़ी, गरमागरम बेक और खिड़की वाली सीट आपका इंतज़ार कर रही है।\nइस हफ़्ते ज़रूर आइए, अपने दोस्तों को भी साथ लाइए।`;
      break;
    case "hinglish":
      for (const [re, w] of HINGLISH) out = out.replace(re, w);
      out = `${out}\n\nToh der kis baat ki? Aaj hi aao ${BRAND} pe ☕`;
      break;
  }
  await log(`brand.${toolId}`, `[${how}] ${text.slice(0, 200)}`, out);
  return { text: out, charged: 0, freeLeft: demoFreeLeft() };
}

export async function demoPlanCampaign(input: { goal: string; product: string; audience: string; days: number }) {
  const goal = String(input.goal ?? "").trim().slice(0, 160);
  if (goal.length < 3) return { error: "Tell the AI the goal of the campaign." };
  const product = String(input.product ?? "").trim() || "our coffee and bakes";
  const audience = String(input.audience ?? "").trim() || "young professionals in Mumbai";
  const days = [7, 14, 30].includes(Number(input.days)) ? Number(input.days) : 14;
  const platforms = ["Instagram", "Instagram", "Facebook", "YouTube", "LinkedIn", "Instagram", "TikTok"];
  const formats = ["Reel", "Carousel", "Story", "Short", "Post", "Reel", "Story"];
  const topics = [`Teaser: ${goal.toLowerCase()}`, `Behind the counter: making ${product}`, "Customer first-sip reactions", "Barista tip of the week", "Poll: your go-to order?", `Offer reveal for ${audience}`, "Weekend crowd + café ambience", "Creator collab: café tour", "Thank-you post + UGC repost"];
  const schedule: AiCampaignPlan["schedule"] = [];
  for (let d = 1; d <= days; d++) {
    if (d % 7 === 0) continue;
    schedule.push({ day: d, platform: platforms[d % platforms.length], format: formats[d % formats.length], time: d % 2 ? "8 am" : "7 pm", topic: topics[d % topics.length].slice(0, 80) });
    if (d === 1 || d === Math.ceil(days / 2)) schedule.push({ day: d, platform: "Instagram", format: "Story", time: "1 pm", topic: "Countdown sticker + link to the offer" });
  }
  const plan: AiCampaignPlan = {
    ideas: [
      { title: "First-sip challenge", detail: `Invite ${audience} to film their first sip of ${product} and tag ${BRAND}; best video each week wins a month of coffee.` },
      { title: "WiFi guests get it first", detail: "Send the offer to WiFi guests who allowed offers a day before it goes public, so regulars feel special." },
      { title: "Creator café tours", detail: "Two local food creators visit a different café each week and post a reel with a unique discount code." },
    ],
    persona: { name: "Aditi, 27", age: "22–32", summary: `Works in BKC, visits a café 3–4 times a week, discovers places on Instagram and trusts friends' reviews. Cares about ${product} quality and a good place to sit.`, activeTimes: "8–9 am and 7–10 pm" },
    pillars: [
      { name: "Product & craft", share: 40 },
      { name: "Community & customers", share: 35 },
      { name: "Offers & events", share: 25 },
    ],
    schedule,
    tips: ["Reply to every comment in the first hour after posting.", "Pin the offer post on your profile for the whole campaign.", "Use the same 3–5 hashtags on every post so the campaign is easy to follow.", "Reshare customer stories daily — they build trust fastest."],
  };
  await log("brand.ideas", `Goal: ${goal}\nWhat we sell: ${product}\nAudience: ${audience}\nLength: ${days} days`, JSON.stringify(plan));
  return { plan, charged: 0, freeLeft: demoFreeLeft() };
}

export async function demoHideAiHistory(id: string) {
  const { data } = await demoDb().from("ai_usage_logs").update({ hidden_at: new Date().toISOString() }).eq("id", String(id)).select("id");
  return (data as unknown[] | null)?.length ? ({ ok: true } as const) : { error: "That creation wasn't found." };
}

export async function demoSaveBrandVoice(voice: { voice: string; audience: string; avoid: string }) {
  if (!voice.voice) return { error: "Describe how your brand sounds." };
  const rows = (demoStore().studio.brand_profiles ??= [{}]);
  rows[0] = { ...rows[0], ai_voice: voice };
  return { voice };
}

/** "Help me write" in any text field. */
export async function demoAiAssist(input: { mode: string; instruction?: string; field?: string; hint?: string; current?: string; maxLength?: number }) {
  const current = String(input.current ?? "").trim();
  const ask = String(input.instruction ?? "").trim() || String(input.field ?? "").trim() || String(input.hint ?? "").trim();
  if (input.mode !== "write" && !current) return { error: "Write something first, then ask AI to rework it." };
  if (input.mode === "write" && !ask && !current) return { error: "Tell the AI what to write." };
  let text: string;
  switch (input.mode) {
    case "shorten":
      text = current.split(/(?<=[.!?])\s+/).slice(0, 2).join(" ");
      break;
    case "expand":
      text = `${current} At ${BRAND}, we roast in small batches and bake every morning, so it's always fresh. We'd love to see you at any of our four Mumbai cafés.`;
      break;
    case "professional":
      text = current.replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, "").replace(/!+/g, ".").trim();
      break;
    case "friendly":
      text = `Hi there! ${current} See you soon ☕`;
      break;
    case "grammar":
      text = current.replace(/\s+/g, " ").replace(/\bi\b/g, "I").replace(/(^|[.!?]\s+)([a-z])/g, (_m, p, c) => p + c.toUpperCase());
      break;
    case "improve":
      text = `${current.replace(/\.$/, "")} — freshly made at ${BRAND}. Come in this week and taste the difference.`;
      break;
    default:
      text = current
        ? `${current}\n\nCome and see us at ${BRAND} this week ☕`
        : `${cap(topicOf(ask))} at ${BRAND}: fresh coffee, warm bakes and a seat waiting for you. Visit any of our four Mumbai cafés this week.`;
  }
  const max = Number(input.maxLength) > 0 ? Number(input.maxLength) : 0;
  return { text: max && text.length > max ? text.slice(0, max).trimEnd() : text };
}

/** The content calendar's "Plan with AI": a JSON list like the real AI's answer. */
export function demoContentPlan(today: string, prompt: string): string {
  const [y, m, d] = today.split("-").map(Number);
  const day = (n: number) => new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
  const topic = topicOf(prompt).replace(/^(plan|create|make|write|fill)\s+(a|an|the|some|my|our)?\s*/i, "").replace(/\s+on\s+.*$/i, "") || "next week";
  return JSON.stringify([
    { name: `Teaser: ${topic}`.slice(0, 60), channel: "social", date: day(1), time: "19:00", brief: `A short reel teasing ${topic.toLowerCase()} at ${BRAND}, with a countdown sticker in stories.` },
    { name: "Regulars hear it first", channel: "whatsapp", date: day(2), time: "18:30", brief: `WhatsApp message to opted-in regulars: early access to ${topic.toLowerCase()} and a [code] for 10% off.` },
    { name: `Email: ${topic}`.slice(0, 60), channel: "email", date: day(3), time: "09:00", brief: `Newsletter announcing ${topic.toLowerCase()}, with photos from the café and opening hours.` },
    { name: "Push: last chance", channel: "push", date: day(5), time: "17:00", brief: `Reminder push: ${topic.toLowerCase()} ends soon — visit any Brew & Co café today.` },
  ]);
}

/** AI home chat in the demo: a few canned, friendly replies. */
export async function demoChatAi(message: string): Promise<{ text: string }> {
  await new Promise((r) => setTimeout(r, 600));
  const m = message.toLowerCase();
  const devanagari = /[\u0900-\u097F]/.test(message);
  if (/^(hi+|hello+|hey+|hii+|namaste|namaskar|yo|hola|salaam|helo)\b/.test(m) || /नमस्ते|हाय|हैलो/.test(message))
    return { text: devanagari ? "नमस्ते! कैसे हो? 😊\n\nबताइए, आज क्या बनाना है — caption, reel script या कोई poster?" : "Hii! Kaise ho? 😊\n\nBataiye, aaj kya banana hai — caption, reel script, ya koi poster?" };
  if (/thank|shukriya|dhanyavad/.test(m)) return { text: "Anytime! 🙌 Kuch aur banana ho to bataiye." };
  if (/what can you|kya kar sakte|help/.test(m))
    return { text: `Main ${BRAND} ke liye yeh bana sakta hoon:\n- Captions aur hashtags\n- Social posts aur ad copy\n- Reel scripts\n- Images aur posters\n- Campaign plans\n\nBas bataiye kya chahiye!` };
  return { text: `Samajh gaya! "${message.slice(0, 80)}" ke liye main ready hoon. Agar poora content chahiye, to likhiye jaise "Diwali sale ka caption likho" — main seedha bana dunga. ✨` };
}
