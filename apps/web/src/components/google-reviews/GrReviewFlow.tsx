"use client";

import { useState, useTransition } from "react";
import { grSendFeedback, grSuggestReview } from "@/lib/actions/google-reviews";

// The page customers reach from the review QR or message. Everyone gets the
// same path to Google whatever stars they pick (no review gating); a private
// note to the team is offered alongside, never instead.

const GOOD = ["Food", "Coffee", "Staff", "Service", "Ambience", "Value", "Cleanliness", "Speed"];
const BAD = ["Waiting time", "Staff", "Food", "Price", "Cleanliness", "Noise", "Order was wrong", "Parking"];
const STAR_TEXT = ["", "Very bad", "Not good", "Okay", "Good", "Loved it!"];

function localSuggest(brand: string, location: string, rating: number, picks: string[]) {
  const list = picks.length ? picks.map((p) => p.toLowerCase()).join(", ").replace(/, ([^,]*)$/, " and $1") : "the whole experience";
  return rating >= 4
    ? `Loved my visit to ${brand} ${location}! The ${list} ${picks.length > 1 ? "were" : "was"} excellent. I'll definitely be back.`
    : `Visited ${brand} ${location}. The ${list} could be better. Hope to see improvements on my next visit.`;
}

export function GrReviewFlow({ locationId, brand, location, reviewUrl, preview = false }: { locationId: string; brand: string; location: string; reviewUrl: string | null; preview?: boolean }) {
  const [step, setStep] = useState<"stars" | "picks" | "write" | "note" | "done">("stars");
  const [rating, setRating] = useState(0);
  const [hover, setHover] = useState(0);
  const [picks, setPicks] = useState<string[]>([]);
  const [text, setText] = useState("");
  const [copied, setCopied] = useState(false);
  const [note, setNote] = useState("");
  const [contact, setContact] = useState("");
  const [error, setError] = useState("");
  const [doneMsg, setDoneMsg] = useState("");
  const [busy, start] = useTransition();
  const chips = rating >= 4 ? GOOD : BAD;

  const toWrite = () =>
    start(async () => {
      setError("");
      if (preview) {
        setText(localSuggest(brand, location, rating, picks));
        setStep("write");
        return;
      }
      const r = await grSuggestReview(locationId, rating, picks);
      setText(r.ok ? r.text : "");
      setStep("write");
    });
  const openGoogle = async () => {
    try {
      await navigator.clipboard?.writeText(text);
      setCopied(true);
    } catch {
      /* copying isn't allowed here: the customer can still paste their own */
    }
    if (reviewUrl && !preview) window.open(reviewUrl, "_blank", "noopener");
    setDoneMsg("Paste your review on Google and tap Post. Thank you!");
    setTimeout(() => setStep("done"), 400);
  };
  const sendNote = () =>
    start(async () => {
      setError("");
      if (preview) {
        setDoneMsg("Thank you! The team will read it.");
        setStep("done");
        return;
      }
      const r = await grSendFeedback(locationId, rating || null, note, contact);
      if (r.ok) {
        setDoneMsg(r.message ?? "Thank you!");
        setStep("done");
      } else setError(r.error);
    });

  return (
    <div className="grp">
      <div className="grp-hero">
        <span className="grp-logo">{brand.slice(0, 1).toUpperCase()}</span>
        <b>{brand}</b>
        <small>{location}</small>
      </div>
      <div className="grp-card">
        {step === "stars" && (
          <>
            <h1>How was your visit?</h1>
            <p className="grp-sub">Tap a star</p>
            <div className="grp-stars" onMouseLeave={() => setHover(0)}>
              {[1, 2, 3, 4, 5].map((i) => (
                <button
                  key={i}
                  type="button"
                  aria-label={`${i} star${i > 1 ? "s" : ""}`}
                  className={i <= (hover || rating) ? "on" : ""}
                  onMouseEnter={() => setHover(i)}
                  onClick={() => {
                    setRating(i);
                    setPicks([]);
                    setTimeout(() => setStep("picks"), 250);
                  }}
                >
                  ★
                </button>
              ))}
            </div>
            <p className="grp-star-t">{STAR_TEXT[hover || rating] || " "}</p>
          </>
        )}

        {step === "picks" && (
          <>
            <div className="grp-mini-stars">{"★".repeat(rating)}</div>
            <h1>{rating >= 4 ? "What did you like most?" : "What could be better?"}</h1>
            <p className="grp-sub">Pick any that fit</p>
            <div className="grp-chips">
              {chips.map((c) => (
                <button key={c} type="button" className={picks.includes(c) ? "on" : ""} onClick={() => setPicks((p) => (p.includes(c) ? p.filter((x) => x !== c) : [...p, c]))}>
                  {c}
                </button>
              ))}
            </div>
            <button type="button" className="grp-btn" onClick={toWrite} disabled={busy}>
              {busy ? "One moment…" : "Next"}
            </button>
            <button type="button" className="grp-link" onClick={() => setStep("stars")}>
              Change stars
            </button>
          </>
        )}

        {step === "write" && (
          <>
            <h1>{rating >= 4 ? "Share it on Google" : "Tell others on Google"}</h1>
            <p className="grp-sub">We wrote a starting point from your picks. Change it to your own words.</p>
            <textarea rows={5} value={text} maxLength={1000} onChange={(e) => setText(e.target.value)} aria-label="Your review" />
            {reviewUrl ? (
              <button type="button" className="grp-btn" onClick={() => void openGoogle()} disabled={!text.trim()}>
                <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden>
                  <path fill="#4285F4" d="M22.6 12.3c0-.8-.1-1.5-.2-2.2H12v4.2h5.9a5 5 0 0 1-2.2 3.3v2.7h3.6c2.1-1.9 3.3-4.8 3.3-8z" />
                  <path fill="#34A853" d="M12 23c3 0 5.5-1 7.3-2.7l-3.6-2.7c-1 .7-2.2 1.1-3.7 1.1-2.9 0-5.3-1.9-6.2-4.5H2.1v2.8A11 11 0 0 0 12 23z" />
                  <path fill="#FBBC05" d="M5.8 14.2a6.6 6.6 0 0 1 0-4.3V7.1H2.1a11 11 0 0 0 0 9.9z" />
                  <path fill="#EA4335" d="M12 5.4c1.6 0 3.1.6 4.2 1.7l3.2-3.2A11 11 0 0 0 2.1 7.1l3.7 2.8C6.7 7.3 9.1 5.4 12 5.4z" />
                </svg>
                Copy &amp; open Google
              </button>
            ) : (
              <p className="grp-sub">The Google review link for this location isn&apos;t set yet.</p>
            )}
            <button type="button" className="grp-btn ghost" onClick={() => setStep("note")}>
              Send a private note to the team
            </button>
          </>
        )}

        {step === "note" && (
          <>
            <h1>A note to the team</h1>
            <p className="grp-sub">Only {brand} sees this.</p>
            <textarea rows={4} value={note} maxLength={1000} placeholder="What happened? What could we do better?" onChange={(e) => setNote(e.target.value)} aria-label="Your note" />
            <input type="text" value={contact} maxLength={120} placeholder="Phone or e-mail (optional, if you'd like a reply)" onChange={(e) => setContact(e.target.value)} aria-label="Contact" />
            {error && <p className="grp-err">{error}</p>}
            <button type="button" className="grp-btn" onClick={sendNote} disabled={busy || !note.trim()}>
              {busy ? "Sending…" : "Send note"}
            </button>
            <button type="button" className="grp-link" onClick={() => setStep(text ? "write" : "stars")}>
              Back
            </button>
          </>
        )}

        {step === "done" && (
          <div className="grp-done">
            <span className="grp-check">✓</span>
            <h1>Thank you!</h1>
            <p className="grp-sub">{doneMsg}</p>
            {copied && <p className="grp-copied">Your review is copied. Long-press and Paste on Google.</p>}
            {reviewUrl && copied && !preview && (
              <a className="grp-btn ghost" href={reviewUrl} target="_blank" rel="noreferrer">
                Open Google again
              </a>
            )}
          </div>
        )}
      </div>
      <p className="grp-foot">Powered by BrandGills</p>
    </div>
  );
}
