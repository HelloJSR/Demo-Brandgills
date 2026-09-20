"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/icons/Icon";

const RATES = [1, 1.5, 2] as const;

function fmtTime(sec: number): string {
  if (!isFinite(sec) || sec < 0) return "0:00";
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

/** Custom-themed voice message player — native <audio controls> renders the
 *  browser/OS's own UI (grey, out of place against the app's gold theme),
 *  so playback is driven from a hidden <audio> element and every visible
 *  control is our own. */
export function AudioMessagePlayer({ src, mine }: { src: string; mine: boolean }) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [duration, setDuration] = useState(0);
  const [current, setCurrent] = useState(0);
  const [rateIdx, setRateIdx] = useState(0);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    const onTime = () => setCurrent(audio.currentTime);
    const onLoaded = () => setDuration(audio.duration || 0);
    const onEnd = () => {
      setPlaying(false);
      setCurrent(0);
    };
    audio.addEventListener("timeupdate", onTime);
    audio.addEventListener("loadedmetadata", onLoaded);
    audio.addEventListener("ended", onEnd);
    return () => {
      audio.removeEventListener("timeupdate", onTime);
      audio.removeEventListener("loadedmetadata", onLoaded);
      audio.removeEventListener("ended", onEnd);
    };
  }, []);

  function toggle() {
    const audio = audioRef.current;
    if (!audio) return;
    if (playing) {
      audio.pause();
      setPlaying(false);
    } else {
      audio.play();
      setPlaying(true);
    }
  }

  function seek(e: React.MouseEvent<HTMLDivElement>) {
    const audio = audioRef.current;
    if (!audio || !duration) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const pct = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    audio.currentTime = pct * duration;
    setCurrent(audio.currentTime);
  }

  function cycleRate() {
    const audio = audioRef.current;
    const next = (rateIdx + 1) % RATES.length;
    setRateIdx(next);
    if (audio) audio.playbackRate = RATES[next];
  }

  const pct = duration ? (current / duration) * 100 : 0;

  return (
    <div className={`audio-player${mine ? " mine" : ""}`}>
      <audio ref={audioRef} src={src} preload="metadata" />
      <button type="button" className="audio-player-toggle" onClick={toggle} aria-label={playing ? "Pause" : "Play"}>
        <Icon name={playing ? "pause" : "play"} size={14} />
      </button>
      <div className="audio-player-body">
        <div className="audio-player-track" onClick={seek}>
          <div className="audio-player-progress" style={{ width: `${pct}%` }} />
          <div className="audio-player-thumb" style={{ left: `${pct}%` }} />
        </div>
        <div className="audio-player-meta">
          <span>{fmtTime(current)}</span>
          <span>{fmtTime(duration)}</span>
        </div>
      </div>
      <button type="button" className="audio-player-rate" onClick={cycleRate} title="Playback speed">
        {RATES[rateIdx]}x
      </button>
    </div>
  );
}
