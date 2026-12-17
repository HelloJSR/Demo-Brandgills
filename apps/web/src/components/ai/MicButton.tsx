"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Icon } from "@/components/icons/Icon";
import "@/app/mic-button.css";

// Voice typing for AI prompts. Uses the browser's own speech recognition (Chrome, Edge,
// Safari): no upload, no cost. Words appear in the box as you speak; click again to stop.
// Hindi or English, remembered on this device.

type Lang = "en-IN" | "hi-IN";
const LANG_KEY = "bg-voice-lang";
const LANGS: { id: Lang; short: string; label: string }[] = [
  { id: "en-IN", short: "EN", label: "English" },
  { id: "hi-IN", short: "हि", label: "हिन्दी" },
];

interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
}
type RecognitionCtor = new () => Recognition;

const ctor = (): RecognitionCtor | null => {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
};
const noop = () => () => {};

// The voice language lives in this browser's storage; every mic button follows it.
const langListeners = new Set<() => void>();
function subscribeLang(cb: () => void) {
  langListeners.add(cb);
  window.addEventListener("storage", cb);
  return () => {
    langListeners.delete(cb);
    window.removeEventListener("storage", cb);
  };
}
const readLang = (): Lang => (window.localStorage.getItem(LANG_KEY) === "hi-IN" ? "hi-IN" : "en-IN");
const serverLang = (): Lang => "en-IN";

const ERRORS: Record<string, string> = {
  "not-allowed": "Microphone is blocked. Allow it from the lock icon in the address bar.",
  "service-not-allowed": "Microphone is blocked. Allow it from the lock icon in the address bar.",
  "audio-capture": "No microphone found. Plug one in and try again.",
  network: "Voice typing needs an internet connection.",
  "no-speech": "Didn't hear anything. Try again and speak a little closer.",
};

export function MicButton({
  value,
  onChange,
  onNotice,
  disabled,
  maxLength = 2000,
  className = "",
  size = 15,
}: {
  value: string;
  onChange: (text: string) => void;
  /** Short messages (blocked mic, unsupported browser…). */
  onNotice?: (msg: string) => void;
  disabled?: boolean;
  maxLength?: number;
  className?: string;
  size?: number;
}) {
  const supported = useSyncExternalStore(noop, () => !!ctor(), () => true);
  const [on, setOn] = useState(false);
  const lang = useSyncExternalStore(subscribeLang, readLang, serverLang);
  const rec = useRef<Recognition | null>(null);
  const valueRef = useRef(value);
  useEffect(() => {
    valueRef.current = value;
  }, [value]);
  useEffect(() => () => rec.current?.abort(), []);

  const stop = () => rec.current?.stop();

  const start = () => {
    const C = ctor();
    if (!C) return onNotice?.("Voice typing works in Chrome, Edge or Safari.");
    const r = new C();
    r.lang = lang;
    r.continuous = true;
    r.interimResults = true;
    const base = valueRef.current.trim() ? `${valueRef.current.replace(/\s+$/, "")} ` : "";
    let done = "";
    r.onresult = (e) => {
      let live = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const res = e.results[i];
        if (res.isFinal) done += res[0].transcript.trim() + " ";
        else live += res[0].transcript;
      }
      // Only the spoken part is tidied; what was typed before stays as it is.
      const spoken = (done + live).replace(/\s+/g, " ").trimStart();
      onChange((base + spoken).slice(0, maxLength));
    };
    r.onerror = (e) => {
      if (e.error !== "aborted") onNotice?.(ERRORS[e.error] ?? "Voice typing stopped. Try again.");
    };
    r.onend = () => {
      setOn(false);
      rec.current = null;
      // Tidy the end: no trailing space.
      const v = valueRef.current;
      if (v !== v.replace(/\s+$/, "")) onChange(v.replace(/\s+$/, ""));
    };
    try {
      r.start();
      rec.current = r;
      setOn(true);
    } catch {
      onNotice?.("Couldn't start the microphone. Try again.");
    }
  };

  const pickLang = (l: Lang) => {
    window.localStorage.setItem(LANG_KEY, l);
    langListeners.forEach((f) => f());
    if (on) {
      rec.current?.abort();
      setOn(false);
    }
  };

  const current = LANGS.find((l) => l.id === lang)!;
  const other = LANGS.find((l) => l.id !== lang)!;

  return (
    <span className={`mic${on ? " on" : ""} ${className}`}>
      <button
        type="button"
        className="mic-btn"
        onClick={() => (on ? stop() : start())}
        disabled={disabled || !supported}
        aria-pressed={on}
        aria-label={on ? "Stop voice typing" : `Speak your prompt (${current.label})`}
        title={!supported ? "Voice typing works in Chrome, Edge or Safari" : on ? "Listening… click to stop" : `Speak your prompt (${current.label})`}
      >
        <Icon name={on ? "stopCircle" : "mic"} size={size} />
        {on && (
          <span className="mic-waves" aria-hidden>
            <i />
            <i />
            <i />
          </span>
        )}
      </button>
      <button type="button" className="mic-lang" onClick={() => pickLang(other.id)} disabled={disabled || !supported} title={`Voice language: ${current.label}. Click for ${other.label}.`} aria-label={`Voice language ${current.label}, switch to ${other.label}`}>
        {current.short}
      </button>
    </span>
  );
}
