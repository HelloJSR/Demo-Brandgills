"use client";

import { useEffect, useMemo, useRef, useState } from "react";

// Emoji button + popup for the rich text editor: search, categories and the
// ones you used last. Picking one calls onPick(emoji) — the editor inserts it
// at the cursor.

type E = [string, string]; // [emoji, search words]

const GROUPS: { id: string; label: string; icon: string; items: E[] }[] = [
  {
    id: "smileys",
    label: "Smileys",
    icon: "😀",
    items: [
      ["😀", "grin happy smile"], ["😃", "smile happy"], ["😄", "laugh happy"], ["😁", "beam grin"], ["😆", "laugh"], ["😅", "sweat smile nervous"], ["🤣", "rofl lol laugh"], ["😂", "joy tears lol"],
      ["🙂", "slight smile"], ["😉", "wink"], ["😊", "blush smile"], ["😇", "angel halo"], ["🥰", "love hearts adore"], ["😍", "heart eyes love"], ["🤩", "star struck wow"], ["😘", "kiss"],
      ["😋", "yum tasty"], ["😎", "cool sunglasses"], ["🤓", "nerd"], ["🤗", "hug"], ["🤔", "think hmm"], ["🫡", "salute"], ["😏", "smirk"], ["😌", "relieved calm"],
      ["😴", "sleep"], ["🥳", "party celebrate"], ["🤯", "mind blown"], ["😢", "cry sad"], ["😭", "sob cry"], ["😤", "determined"], ["😱", "scream shock"], ["🙃", "upside down"],
    ],
  },
  {
    id: "gestures",
    label: "Gestures",
    icon: "👍",
    items: [
      ["👍", "thumbs up like yes"], ["👎", "thumbs down no"], ["👏", "clap applause"], ["🙌", "raised hands celebrate"], ["🙏", "thanks pray please"], ["🤝", "handshake deal partner"], ["💪", "strong muscle"], ["👌", "ok perfect"],
      ["✌️", "peace victory"], ["🤞", "fingers crossed luck"], ["🤟", "love you"], ["👋", "wave hello"], ["👀", "eyes look"], ["☝️", "point up"], ["👉", "point right"], ["✍️", "write"],
    ],
  },
  {
    id: "hearts",
    label: "Hearts & stars",
    icon: "❤️",
    items: [
      ["❤️", "red heart love"], ["🧡", "orange heart"], ["💛", "yellow heart"], ["💚", "green heart"], ["💙", "blue heart"], ["💜", "purple heart"], ["🖤", "black heart"], ["🤍", "white heart"],
      ["💖", "sparkling heart"], ["💯", "hundred perfect"], ["⭐", "star"], ["🌟", "glowing star"], ["✨", "sparkles magic"], ["💫", "dizzy star"], ["🔥", "fire hot trending"], ["⚡", "lightning fast"],
    ],
  },
  {
    id: "celebrate",
    label: "Celebrate",
    icon: "🎉",
    items: [
      ["🎉", "party popper celebrate"], ["🎊", "confetti"], ["🎁", "gift present giveaway"], ["🏆", "trophy winner"], ["🥇", "gold medal first"], ["🎯", "target goal"], ["🚀", "rocket launch"], ["🎈", "balloon"],
      ["🎬", "clapper video film"], ["🎤", "mic"], ["📸", "camera photo"], ["📹", "video camera"], ["🎥", "movie camera reel"], ["🎧", "headphones music"], ["🎵", "music note"], ["🎨", "art palette"],
    ],
  },
  {
    id: "business",
    label: "Work",
    icon: "💼",
    items: [
      ["💼", "briefcase work"], ["📈", "growth chart up"], ["📊", "bar chart stats"], ["💰", "money bag"], ["💵", "cash dollar"], ["💳", "card payment"], ["🧾", "receipt invoice"], ["📝", "memo note"],
      ["📅", "calendar date"], ["⏰", "alarm clock time"], ["⏳", "hourglass deadline"], ["📣", "megaphone announce"], ["📢", "loudspeaker"], ["📌", "pin"], ["📎", "paperclip attach"], ["🔗", "link"],
      ["✅", "check done"], ["☑️", "tick box"], ["❗", "important"], ["❓", "question"], ["💡", "idea bulb"], ["🔒", "lock secure"], ["📱", "phone mobile"], ["💻", "laptop"],
    ],
  },
  {
    id: "life",
    label: "Food & travel",
    icon: "🍕",
    items: [
      ["🍕", "pizza"], ["🍔", "burger"], ["🍰", "cake dessert"], ["☕", "coffee"], ["🥗", "salad healthy"], ["🍷", "wine"], ["🍹", "drink cocktail"], ["🍎", "apple"],
      ["✈️", "plane travel flight"], ["🏖️", "beach holiday"], ["🏨", "hotel stay"], ["🗺️", "map"], ["🚗", "car"], ["🏙️", "city"], ["🌴", "palm tree"], ["🌍", "world globe"],
      ["💄", "lipstick makeup beauty"], ["👗", "dress fashion"], ["👟", "sneaker shoes"], ["🕶️", "sunglasses"], ["🏋️", "gym fitness workout"], ["🧘", "yoga calm"], ["🐶", "dog pet"], ["🌿", "herb nature plant"],
    ],
  },
];

const RECENT_KEY = "bg_rte_recent_emoji";

function loadRecent(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]");
    return Array.isArray(v) ? v.filter((x) => typeof x === "string").slice(0, 16) : [];
  } catch {
    return [];
  }
}

export function EmojiPicker({ onPick, disabled }: { onPick: (emoji: string) => void; disabled?: boolean }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [recent, setRecent] = useState<string[]>([]);
  const [group, setGroup] = useState(GROUPS[0].id);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const q = query.trim().toLowerCase();
  const found = useMemo(() => (q ? GROUPS.flatMap((g) => g.items).filter(([, words]) => words.includes(q)) : []), [q]);
  const current = GROUPS.find((g) => g.id === group) ?? GROUPS[0];

  const pick = (emoji: string) => {
    onPick(emoji);
    const next = [emoji, ...recent.filter((x) => x !== emoji)].slice(0, 16);
    setRecent(next);
    try {
      localStorage.setItem(RECENT_KEY, JSON.stringify(next));
    } catch {
      /* storage blocked — recents just won't persist */
    }
  };

  return (
    <div className="rte-menu" ref={rootRef}>
      <button
        type="button"
        className="rte-btn"
        title="Emoji"
        aria-label="Insert emoji"
        aria-expanded={open}
        disabled={disabled}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => {
          if (!open) setRecent(loadRecent());
          setOpen((o) => !o);
        }}
      >
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
          <circle cx="12" cy="12" r="9" />
          <path d="M8.5 14.5c1 1.2 2.1 1.8 3.5 1.8s2.5-.6 3.5-1.8" />
          <path d="M9 9.5h.01M15 9.5h.01" strokeWidth="2.6" />
        </svg>
      </button>
      {open && (
        <div className="rte-pop rte-emoji" role="dialog" aria-label="Emoji picker">
          <input className="rte-emoji-search" type="text" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search emoji — heart, party, money…" aria-label="Search emoji" autoFocus />
          {q ? (
            found.length ? (
              <div className="rte-emoji-grid">
                {found.map(([e]) => (
                  <button type="button" key={e} onClick={() => pick(e)} aria-label={e}>
                    {e}
                  </button>
                ))}
              </div>
            ) : (
              <div className="rte-emoji-none">No emoji for &ldquo;{query}&rdquo;</div>
            )
          ) : (
            <>
              {recent.length > 0 && (
                <>
                  <div className="rte-emoji-label">Recently used</div>
                  <div className="rte-emoji-grid">
                    {recent.map((e) => (
                      <button type="button" key={`r${e}`} onClick={() => pick(e)} aria-label={e}>
                        {e}
                      </button>
                    ))}
                  </div>
                </>
              )}
              <div className="rte-emoji-tabs" role="tablist">
                {GROUPS.map((g) => (
                  <button type="button" role="tab" key={g.id} className={g.id === group ? "active" : ""} aria-selected={g.id === group} title={g.label} onClick={() => setGroup(g.id)}>
                    {g.icon}
                  </button>
                ))}
              </div>
              <div className="rte-emoji-label">{current.label}</div>
              <div className="rte-emoji-grid">
                {current.items.map(([e]) => (
                  <button type="button" key={e} onClick={() => pick(e)} aria-label={e}>
                    {e}
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
