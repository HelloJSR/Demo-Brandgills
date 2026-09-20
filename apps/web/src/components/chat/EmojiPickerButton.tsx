"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/icons/Icon";

const EMOJIS = [
  "😀", "😂", "😍", "😊", "🙂", "😉", "😢", "😮", "🥳", "😅",
  "👍", "🙏", "👏", "🤝", "💪", "🙌", "👋", "🤔", "😎", "🔥",
  "❤️", "🎉", "💯", "✅", "⭐", "📌", "📸", "🎬", "💰", "⏰",
];

export function EmojiPickerButton({ onPick }: { onPick: (emoji: string) => void }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function onClickOutside(e: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onClickOutside);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onClickOutside);
      document.removeEventListener("keydown", onKey);
    };
  }, []);

  return (
    <div className="emoji-picker" ref={rootRef}>
      <button
        type="button"
        className="icon-btn chat-quick-action"
        style={{ width: 32, height: 32 }}
        title="Add an emoji"
        onClick={() => setOpen((o) => !o)}
      >
        <Icon name="smile" size={15} />
      </button>
      {open && (
        <div className="emoji-picker-popover">
          {EMOJIS.map((emoji) => (
            <button
              type="button"
              key={emoji}
              className="emoji-picker-option"
              onClick={() => {
                onPick(emoji);
                setOpen(false);
              }}
            >
              {emoji}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
