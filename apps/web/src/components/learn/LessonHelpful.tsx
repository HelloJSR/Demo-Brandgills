"use client";

import { useState, useTransition } from "react";
import { Icon } from "@/components/icons/Icon";
import { sendTutorialFeedback } from "@/lib/tutorial-actions";
import { FEEDBACK_REASONS } from "@/lib/tutorials-shared";

// "Was this lesson helpful?" — a 👎 asks what went wrong; notes go to Admin → Tutorials → Feedback.
export function LessonHelpful({ lessonId }: { lessonId: string }) {
  const [state, setState] = useState<"ask" | "why" | "up" | "sent">("ask");
  const [reasons, setReasons] = useState<string[]>([]);
  const [note, setNote] = useState("");
  const [pending, start] = useTransition();

  if (state === "up" || state === "sent")
    return (
      <div className="lh">
        <span className="lh-thanks">
          <Icon name="checkCircle" size={15} /> {state === "up" ? "Thanks — glad it helped!" : "Thanks — the team will improve this lesson."}
        </span>
      </div>
    );

  return (
    <div className="lh">
      <span className="lh-q">Was this lesson helpful?</span>
      <button type="button" className="lh-rate" disabled={pending} onClick={() => start(async () => { await sendTutorialFeedback(lessonId, true); setState("up"); })}>
        👍 Yes
      </button>
      <button type="button" className={`lh-rate${state === "why" ? " on" : ""}`} onClick={() => setState("why")}>
        👎 No
      </button>
      {state === "why" && (
        <div className="lh-why">
          <b>What went wrong?</b>
          <div className="lh-opts">
            {FEEDBACK_REASONS.map((r) => (
              <button key={r} type="button" className={reasons.includes(r) ? "on" : ""} onClick={() => setReasons((p) => (p.includes(r) ? p.filter((x) => x !== r) : [...p, r]))} aria-pressed={reasons.includes(r)}>
                {r}
              </button>
            ))}
          </div>
          <textarea className="input" rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Tell us more (optional)" maxLength={1000} aria-label="Tell us more" />
          <div>
            <button type="button" className="btn btn-gold btn-sm" disabled={pending} onClick={() => start(async () => { await sendTutorialFeedback(lessonId, false, reasons, note); setState("sent"); })}>
              {pending ? "Sending…" : "Send feedback"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
