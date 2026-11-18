"use client";

import "@/app/tutorials.css";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Icon } from "@/components/icons/Icon";
import { saveTutorialProgress } from "@/lib/tutorial-actions";
import {
  CAPTION_LANGS,
  PROVIDER_LABEL,
  RTL_LANGS,
  TIMED_PROVIDERS,
  captionLangs,
  captionLines,
  chaptersOf,
  embedUrl,
  fmtTime,
  isTextGuide,
  parseVideoUrl,
  type Captions,
  type Step,
  type VideoProvider,
} from "@/lib/tutorials-shared";

export interface PlayerLesson {
  id: string;
  title: string;
  video_url: string;
  provider: VideoProvider;
  duration_sec: number;
  steps: Step[];
  captions: Captions;
}

// The lesson video (YouTube, Vimeo, Loom, Google Drive or a file) with our own
// subtitles, a transcript that follows along and can be clicked to jump, and
// chapters from the steps. Progress is saved so people can resume.
export function LessonPlayer({
  lesson,
  startAt = 0,
  done: doneInitially = false,
  defaultLang = "en",
  allowDownload = true,
  compact = false,
  track = true,
  head,
  steps,
  onDone,
  showTranscript = false,
}: {
  lesson: PlayerLesson;
  startAt?: number;
  done?: boolean;
  defaultLang?: string;
  allowDownload?: boolean;
  compact?: boolean;
  /** Save progress (off in the admin preview). */
  track?: boolean;
  /** Shown between the video and the steps / transcript. */
  head?: ReactNode;
  steps?: ReactNode;
  onDone?: () => void;
  /** The Transcript / Chapters panel. Off: How to Use is a guide, not a course — steps only. */
  showTranscript?: boolean;
}) {
  const parsed = useMemo(() => parseVideoUrl(lesson.video_url), [lesson.video_url]);
  // No video link: a written, step-by-step guide.
  const textOnly = isTextGuide(lesson);
  const provider = parsed?.provider ?? lesson.provider;
  const timed = TIMED_PROVIDERS.includes(provider);
  const langs = captionLangs(lesson);
  const [lang, setLang] = useState(langs.includes(defaultLang) ? defaultLang : "en");
  const lines = captionLines(lesson, lang);
  const chapters = chaptersOf(lesson.steps, lesson.duration_sec || 60);
  const [t, setT] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [started, setStarted] = useState(false);
  const [cc, setCc] = useState(true);
  const [tab, setTab] = useState<"tr" | "ch">("tr");
  const [follow, setFollow] = useState(true);
  const [done, setDone] = useState(doneInitially);
  const [resume, setResume] = useState(startAt > 5 && !doneInitially ? startAt : 0);
  const frame = useRef<HTMLIFrameElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const lastSaved = useRef(0);
  const tRef = useRef(0);
  const dur = lesson.duration_sec || 0;

  const post = useCallback(
    (msg: unknown) => {
      const w = frame.current?.contentWindow;
      if (!w) return;
      w.postMessage(typeof msg === "string" ? msg : JSON.stringify(msg), provider === "vimeo" ? "https://player.vimeo.com" : "https://www.youtube.com");
    },
    [provider],
  );

  const markDone = useCallback(() => {
    if (done) return;
    setDone(true);
    onDone?.();
    if (track) void saveTutorialProgress(lesson.id, tRef.current, true);
  }, [done, onDone, track, lesson.id]);

  const onTime = useCallback(
    (sec: number, isPlaying?: boolean) => {
      tRef.current = sec;
      setT(sec);
      if (isPlaying !== undefined) setPlaying(isPlaying);
      if (sec > 0) setStarted(true);
      if (dur && sec >= dur * 0.9) markDone();
      if (track && Math.abs(sec - lastSaved.current) >= 15) {
        lastSaved.current = sec;
        void saveTutorialProgress(lesson.id, sec, false);
      }
    },
    [dur, markDone, track, lesson.id],
  );

  // YouTube / Vimeo talk to us through postMessage.
  useEffect(() => {
    if (provider !== "youtube" && provider !== "vimeo") return;
    const onMsg = (e: MessageEvent) => {
      if (e.source !== frame.current?.contentWindow) return;
      let d: Record<string, unknown>;
      try {
        d = typeof e.data === "string" ? JSON.parse(e.data) : e.data;
      } catch {
        return;
      }
      if (provider === "youtube" && d.event === "infoDelivery") {
        const info = (d.info ?? {}) as { currentTime?: number; playerState?: number };
        if (typeof info.currentTime === "number") onTime(info.currentTime, info.playerState === undefined ? undefined : info.playerState === 1);
        else if (info.playerState !== undefined) setPlaying(info.playerState === 1);
      }
      if (provider === "vimeo") {
        if (d.event === "ready") ["timeupdate", "play", "pause"].forEach((v) => post({ method: "addEventListener", value: v }));
        if (d.event === "timeupdate") onTime(Number((d.data as { seconds?: number })?.seconds ?? 0), true);
        if (d.event === "pause") setPlaying(false);
        if (d.event === "play") setPlaying(true);
      }
    };
    window.addEventListener("message", onMsg);
    return () => window.removeEventListener("message", onMsg);
  }, [provider, onTime, post]);

  // Keep the last position when leaving the page.
  useEffect(() => () => {
    if (track && tRef.current > 5) void saveTutorialProgress(lesson.id, tRef.current, false);
  }, [track, lesson.id]);

  const onLoad = () => {
    // The YouTube player may still be starting up — ask a few times.
    if (provider === "youtube") [0, 600, 1800].forEach((ms) => setTimeout(() => post({ event: "listening", id: lesson.id, channel: "widget" }), ms));
    if (provider === "vimeo") ["timeupdate", "play", "pause"].forEach((v) => post({ method: "addEventListener", value: v }));
  };

  const seek = (sec: number) => {
    setResume(0);
    setStarted(true);
    if (provider === "file" && video.current) {
      video.current.currentTime = sec;
      void video.current.play();
    } else if (provider === "youtube") {
      post({ event: "command", func: "seekTo", args: [sec, true], id: lesson.id, channel: "widget" });
      post({ event: "command", func: "playVideo", args: [], id: lesson.id, channel: "widget" });
    } else if (provider === "vimeo") {
      post({ method: "setCurrentTime", value: sec });
      post({ method: "play" });
    }
  };

  const li = lines.reduce((a, x, i) => (t >= x[0] ? i : a), 0);
  const ci = chapters.reduce((a, c, i) => (t >= c.t ? i : a), 0);
  const live = timed && started;

  // Follow along: keep the current line in view inside the transcript box.
  useEffect(() => {
    if (!follow || !live || tab !== "tr") return;
    const el = box.current?.querySelector<HTMLElement>(`[data-line="${li}"]`);
    if (el && box.current) box.current.scrollTop = Math.max(0, el.offsetTop - 50);
  }, [li, follow, live, tab]);

  const text = () => lines.map((x) => `[${fmtTime(x[0])}] ${x[1]}`).join("\n");
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(`${lesson.title}\n\n${text()}`);
    } catch {
      /* clipboard blocked — nothing to do */
    }
  };
  const download = () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([`${lesson.title}\n\n${text()}\n`], { type: "text/plain" }));
    a.download = `${lesson.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "lesson"}-${lang}.txt`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };

  const src = parsed ? embedUrl(parsed.provider, parsed.id) : null;

  return (
    <div className={`lp${compact ? " compact" : ""}`}>
      {textOnly ? (
        <div className="lp-guide">
          <span className="lp-guide-ic">
            <Icon name="list" size={20} />
          </span>
          <div>
            <b>Step-by-step guide</b>
            <small>Follow the steps below, then press “Mark as done”.</small>
          </div>
        </div>
      ) : (
      <div className="lp-video">
        {!src ? (
          <div className="lp-missing">
            <Icon name="warning" size={18} /> This video link can&apos;t be played.
          </div>
        ) : provider === "file" ? (
          <video
            ref={video}
            src={src}
            controls
            playsInline
            preload="metadata"
            onTimeUpdate={(e) => onTime(e.currentTarget.currentTime)}
            onPlay={() => setPlaying(true)}
            onPause={() => setPlaying(false)}
          />
        ) : (
          <iframe ref={frame} src={src} title={lesson.title} allow="autoplay; fullscreen; picture-in-picture; encrypted-media" allowFullScreen onLoad={onLoad} />
        )}
        {cc && live && playing && lines[li] && (
          <span className="lp-cap" dir={RTL_LANGS.includes(lang) ? "rtl" : "ltr"}>
            {lines[li][1]}
          </span>
        )}
        {resume > 0 && timed && (
          <span className="lp-resume">
            Resume from {fmtTime(resume)}
            <button type="button" className="go" onClick={() => seek(resume)}>
              Resume
            </button>
            <button type="button" onClick={() => setResume(0)}>
              Start over
            </button>
          </span>
        )}
      </div>
      )}
      <div className="lp-bar">
        <span className="lp-prov">{PROVIDER_LABEL[provider]}</span>
        {timed ? (
          <>
            <span className="lp-time">
              {fmtTime(t)} / {fmtTime(dur)}
            </span>
            <span className="lp-track" aria-hidden="true">
              <i style={{ width: `${dur ? Math.min(100, (t / dur) * 100) : 0}%` }} />
            </span>
            <button type="button" className={`lp-cc${cc ? " on" : ""}`} onClick={() => setCc(!cc)} aria-pressed={cc} title="Subtitles">
              CC
            </button>
          </>
        ) : (
          !textOnly && <span className="lp-time">{fmtTime(dur)}</span>
        )}
        <span className="lp-sp" />
        {done ? (
          <span className="lp-done">
            <Icon name="checkCircle" size={14} /> Done
          </span>
        ) : (
          !timed && (
            <button type="button" className="lp-mark" onClick={markDone}>
              <Icon name="check" size={13} /> Mark as done
            </button>
          )
        )}
      </div>

      {head}

      <div className={`lp-body${showTranscript && !textOnly ? "" : " solo"}`}>
        {steps && <div className="lp-steps">{steps}</div>}
        {/* A text guide shows its steps; no transcript. */}
        {showTranscript && !textOnly && (
        <div className="lp-tp">
          <div className="lp-tp-h">
            <div className="lp-seg">
              <button type="button" className={tab === "tr" ? "on" : ""} onClick={() => setTab("tr")}>
                Transcript
              </button>
              <button type="button" className={tab === "ch" ? "on" : ""} onClick={() => setTab("ch")}>
                Chapters
              </button>
            </div>
            <span className="lp-sp" />
            {tab === "tr" && (
              <>
                <select className="lp-lang" value={lang} onChange={(e) => setLang(e.target.value)} aria-label="Caption language">
                  {langs.map((k) => (
                    <option key={k} value={k}>
                      {CAPTION_LANGS[k] ?? k}
                    </option>
                  ))}
                </select>
                {allowDownload && (
                  <>
                    <button type="button" className="lp-ib" onClick={copy} title="Copy transcript" aria-label="Copy transcript">
                      <Icon name="copy" size={14} />
                    </button>
                    <button type="button" className="lp-ib" onClick={download} title="Download transcript" aria-label="Download transcript">
                      <Icon name="download" size={14} />
                    </button>
                  </>
                )}
              </>
            )}
          </div>
          <div className="lp-tbox" ref={box} dir={tab === "tr" && RTL_LANGS.includes(lang) ? "rtl" : "ltr"}>
            {tab === "tr"
              ? lines.map((x, i) => (
                  <button key={i} type="button" data-line={i} className={`lp-tl${live && i === li ? " on" : ""}`} onClick={() => timed && seek(x[0])} disabled={!timed}>
                    <span className="t">{fmtTime(x[0])}</span>
                    <span>{x[1]}</span>
                  </button>
                ))
              : chapters.map((c, i) => (
                  <button key={i} type="button" className={`lp-tl${live && i === ci ? " on" : ""}`} onClick={() => timed && seek(c.t)} disabled={!timed}>
                    <span className="t">{fmtTime(c.t)}</span>
                    <span>
                      <b>{c.label}</b>
                      {c.text ? ` — ${c.text}` : ""}
                    </span>
                  </button>
                ))}
          </div>
          {tab === "tr" && (
            <div className="lp-tp-f">
              {timed ? (
                <label className="lp-follow">
                  <input type="checkbox" checked={follow} onChange={(e) => setFollow(e.target.checked)} /> Follow along
                </label>
              ) : (
                <span>Read along while the video plays.</span>
              )}
              <span>{langs.length > 1 ? `Captions in ${langs.length} languages` : ""}</span>
            </div>
          )}
        </div>
        )}
      </div>
    </div>
  );
}
