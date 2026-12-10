"use client";

import { useState } from "react";
import { Icon } from "@/components/icons/Icon";
import { Bolded } from "@/components/google-reviews/ui";

/** The AI weekly summary card. "Write again" switches to the other wording. */
export function GrSummary({ variants, period }: { variants: string[]; period: string }) {
  const [i, setI] = useState(0);
  const [writing, setWriting] = useState(false);
  const again = () => {
    setWriting(true);
    setTimeout(() => {
      setI((x) => (x + 1) % variants.length);
      setWriting(false);
    }, 650);
  };
  return (
    <div className="card gr-sum">
      <div className="gr-card-h">
        <span className="gr-ai-badge">
          <Icon name="ai" size={13} /> AI summary
        </span>
        <span className="gr-muted">{period}</span>
      </div>
      <p className={`gr-sum-text${writing ? " writing" : ""}`}>{writing ? "Reading your reviews…" : <Bolded text={variants[i] ?? ""} />}</p>
      {variants.length > 1 && (
        <button type="button" className="btn btn-secondary btn-sm" onClick={again} disabled={writing}>
          <Icon name="refresh" size={13} /> Write again
        </button>
      )}
    </div>
  );
}
