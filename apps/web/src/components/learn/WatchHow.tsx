"use client";

import "@/app/tutorials.css";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Icon } from "@/components/icons/Icon";
import { LessonPlayer } from "@/components/learn/LessonPlayer";
import { LessonHelpful } from "@/components/learn/LessonHelpful";
import { recordTutorialView } from "@/lib/tutorial-actions";
import { fmtTime, normalizePath, type TutorialPanel } from "@/lib/tutorials-shared";
import type { WatchHelp } from "@/lib/tutorials";

const TIP_KEY = "bg-watch-tip-seen";

// The floating "▶ Watch how" button on pages that have a lesson attached
// (Admin → Tutorials → "Watch how" pages). Opens the video in a side panel.
export function WatchHow({
  map,
  panel,
  base,
  tips,
  tipsOff,
  helpful,
  lang,
}: {
  map: Record<string, WatchHelp>;
  panel: TutorialPanel;
  base: string;
  tips: boolean;
  tipsOff: string[];
  helpful: boolean;
  lang: string;
}) {
  const path = normalizePath(usePathname() ?? "");
  const help = map[path];
  const [open, setOpen] = useState(false);
  const [seen, setSeen] = useState<string[] | null>(null);

  // Which pages already showed the "New here?" tip (per browser).
  useEffect(() => {
    let list: string[] = [];
    try {
      list = JSON.parse(localStorage.getItem(TIP_KEY) || "[]");
    } catch {
      /* private mode — show the tip */
    }
    const id = setTimeout(() => setSeen(list), 0);
    return () => clearTimeout(id);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  if (!help) return null;
  const showTip = tips && seen !== null && !seen.includes(path) && !tipsOff.includes(`${panel}:${path}`);
  const dismissTip = () => {
    const list = [...(seen ?? []), path];
    setSeen(list);
    try {
      localStorage.setItem(TIP_KEY, JSON.stringify(list.slice(-80)));
    } catch {
      /* ignore */
    }
  };
  const openIt = () => {
    dismissTip();
    setOpen(true);
    void recordTutorialView(help.id, "watch", path);
  };
  const mins = Math.max(1, Math.round(help.duration_sec / 60));

  return (
    <>
      <div className="wh-fab">
        {showTip && !open && (
          <div className="wh-tip" role="status">
            <b>New here?</b>
            See how this page works in {mins} minute{mins > 1 ? "s" : ""} — without leaving it.
            <span>
              <button type="button" className="go" onClick={openIt}>
                Watch now
              </button>
              <button type="button" onClick={dismissTip}>
                Got it
              </button>
            </span>
          </div>
        )}
        <button type="button" className="wh-btn" onClick={openIt} aria-haspopup="dialog">
          <span className="pi">
            <Icon name="play" size={11} />
          </span>
          Watch how <small>· {fmtTime(help.duration_sec)}</small>
        </button>
      </div>
      {open && (
        <>
          <div className="wh-scrim" onClick={() => setOpen(false)} />
          <aside className="wh-drawer" role="dialog" aria-modal="true" aria-label={help.title}>
            <div className="wh-dh">
              <span className="ln-eyebrow">Watch how</span>
              <b>{help.title}</b>
              <button type="button" className="icon-btn" onClick={() => setOpen(false)} aria-label="Close">
                <Icon name="close" size={16} />
              </button>
            </div>
            <div className="wh-db">
              <LessonPlayer
                lesson={{ ...help, id: help.id }}
                compact
                defaultLang={lang}
                steps={
                  <>
                    <h4>Do it in {help.steps.length} steps</h4>
                    <ol className="ln-steps">
                      {help.steps.map((s, k) => (
                        <li key={k}>
                          <div>
                            <b>{s[0]}</b>
                            <span>{s[1]}</span>
                          </div>
                        </li>
                      ))}
                    </ol>
                  </>
                }
              />
              {helpful && <LessonHelpful lessonId={help.id} />}
            </div>
            <div className="wh-df">
              <Link href={`${base}/learn/${help.id}`} className="btn btn-secondary btn-sm" onClick={() => setOpen(false)}>
                <Icon name="list" size={14} /> Open in Learn
              </Link>
            </div>
          </aside>
        </>
      )}
    </>
  );
}
