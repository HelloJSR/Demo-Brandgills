// Suggestions under the AI home prompt box, like a search box: ready prompts that
// match what the person is typing ("diw" → "Design a poster for our Diwali sale").
// Made in the browser from fixed phrases, so they cost nothing and appear at once.

export interface PromptSuggestion {
  text: string;
  tool: string;
}

/** How each tool phrases a request; `{t}` is the topic. */
const ASK_FOR: Record<string, string> = {
  caption: "Write a caption for {t}",
  poster: "Design a poster for {t}",
  post: "Write a social post about {t}",
  script: "Write a reel script for {t}",
  hashtags: "Hashtags for {t}",
  image: "Create an image for {t}",
  ad_copy: "Write ad copy for {t}",
  email: "Write an email about {t}",
  blog: "Write a blog article about {t}",
  ideas: "Give me content ideas for {t}",
  video: "Make a short video for {t}",
};

/** Common things a business posts about. */
const TOPICS = [
  "our weekend offer",
  "our Diwali sale",
  "a new product launch",
  "our festive offer",
  "Christmas",
  "New Year's Eve",
  "Eid",
  "Holi",
  "Navratri",
  "Raksha Bandhan",
  "Ramadan",
  "Valentine's Day",
  "Mother's Day",
  "Independence Day",
  "Black Friday deals",
  "our grand opening",
  "a new branch opening",
  "our anniversary",
  "a buy one get one offer",
  "a flat 20% off sale",
  "a clearance sale",
  "a limited time offer",
  "free delivery this week",
  "our loyalty rewards",
  "a giveaway contest",
  "new arrivals",
  "our summer menu",
  "a monsoon special",
  "our weekend brunch",
  "happy hour",
  "behind the scenes at our store",
  "a happy customer review",
  "meet our team",
  "a thank you to our customers",
  "booking a table",
];

/** Tools tried in this order when the typed words don't name one. */
const ORDER = ["caption", "poster", "post", "script", "hashtags", "image", "ad_copy", "email", "blog", "ideas", "video"];

/** Words that don't help find a match. */
const FILLER = new Set(
  "a an the for about on of to in and with our my me us please some write create make generate draft design give get need want can you plan ka ki ke ko ke liye liye par pe mein me se banao bana banado bna likho likh likhdo chahiye do de dena".split(" "),
);

const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/[’']/g, "")
    .replace(/[^\p{L}\p{N}%#]+/gu, " ")
    .trim();

const BANK: (PromptSuggestion & { words: string[]; low: string })[] = ORDER.flatMap((tool) =>
  TOPICS.map((t) => {
    const text = ASK_FOR[tool].replace("{t}", t);
    return { text, tool, low: norm(text), words: norm(text).split(" ") };
  }),
);

/** The topic left once the request words are taken out ("diwali sale ka poster banao" → "diwali sale"). */
function topicOf(typed: string, toolWord: RegExp | null): string {
  let t = typed.trim().replace(/[.?!]+$/, "");
  if (toolWord) t = t.replace(toolWord, " ");
  t = t
    .replace(/^(please\s+)?(write|create|make|generate|draft|design|give me|plan)(\s+me)?(\s+(a|an|some))?\s+/i, "")
    .replace(/^(for|about|on|of)\s+/i, "")
    .replace(/\s+(ka|ki|ke|ke liye|liye|par|pe)?\s*(banao|bana do|banado|bna do|likho|likh do|chahiye|do)$/i, "")
    .replace(/\s+(ka|ki|ke|ke liye|liye|par|pe)$/i, "")
    .replace(/\s{2,}/g, " ")
    .trim();
  return t;
}

/**
 * Up to `max` prompts for what's typed. `toolHint` is the tool the words name (or null),
 * `current` the tool picked in the box; only tools in `allowed` are suggested.
 */
export function promptSuggestions(
  typed: string,
  opts: { allowed: Set<string>; current: string; toolHint: string | null; toolWord: RegExp | null; max?: number },
): PromptSuggestion[] {
  const max = opts.max ?? 6;
  const low = norm(typed);
  if (low.length < 2) return [];
  // The tool word ("poster") picks the order, not the topic.
  const tokens = (opts.toolWord ? norm(typed.replace(new RegExp(opts.toolWord.source, "gi"), " ")) : low).split(" ").filter(Boolean);
  const last = tokens.pop() ?? "";
  // Whole words must appear; the word being typed only has to start one.
  const need = tokens.filter((w) => !FILLER.has(w));
  const partial = last.length >= 1 && !FILLER.has(last) ? last : null;
  const toolScore = (tool: string) => (tool === opts.toolHint ? 40 : 0) + (tool === opts.current ? 12 : 0) - ORDER.indexOf(tool) * 0.5;

  const scored = BANK.filter((s) => opts.allowed.has(s.tool))
    .map((s) => {
      const starts = s.low.startsWith(low);
      if (!starts) {
        if (!need.length && !partial) return null;
        if (!need.every((w) => s.words.some((x) => x === w || x.startsWith(w)))) return null;
        if (partial && !s.words.some((x) => x.startsWith(partial))) return null;
      }
      // A topic word typed counts more than a word every phrase has.
      const topicHits = [...need, partial ?? ""].filter((w) => w && !ASK_FOR[s.tool].toLowerCase().includes(w)).length;
      return { s, score: (starts ? 100 : 0) + topicHits * 10 + toolScore(s.tool) };
    })
    .filter((x): x is { s: (typeof BANK)[number]; score: number } => !!x)
    .sort((a, b) => b.score - a.score);

  const out: PromptSuggestion[] = [];
  const seen = new Set([low]);
  const add = (text: string, tool: string) => {
    const k = norm(text);
    if (seen.has(k) || out.length >= max) return;
    seen.add(k);
    out.push({ text, tool });
  };

  // The person's own topic first when it isn't one of the common ones.
  const topic = topicOf(typed, opts.toolWord);
  const own = !scored.length && topic.length >= 3 && norm(topic).split(" ").some((w) => !FILLER.has(w));
  if (own) {
    const tools = [opts.toolHint, opts.current, ...ORDER].filter((t, i, a): t is string => !!t && a.indexOf(t) === i && opts.allowed.has(t) && t in ASK_FOR);
    for (const tool of tools) add(ASK_FOR[tool].replace("{t}", topic), tool);
  }
  for (const { s } of scored) add(s.text, s.tool);
  return out;
}
