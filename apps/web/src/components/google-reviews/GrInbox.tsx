"use client";

import { useMemo, useState, useTransition } from "react";
import { Icon } from "@/components/icons/Icon";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { useAiTools } from "@/components/ai/useAiTools";
import { Avatar, Stars, useGrFlash } from "@/components/google-reviews/ui";
import { grPublishReply, grSaveDraft, grWriteOptions } from "@/lib/actions/google-reviews";
import { ago, EMOTION_LABEL, SENTIMENT_LABEL, seoScore, TOPICS, type GrReview, type GrTone } from "@/lib/google-reviews/types";
import { FieldSuggest } from "@/components/ui/FieldSuggest";

const FILTERS: { id: string; label: string; test: (r: GrReview) => boolean }[] = [
  { id: "all", label: "All", test: () => true },
  { id: "waiting", label: "Waiting", test: (r) => !r.reply },
  { id: "negative", label: "Negative", test: (r) => r.sentiment === "neg" },
  { id: "drafts", label: "AI drafts", test: (r) => !r.reply && !!r.draft },
  { id: "replied", label: "Replied", test: (r) => !!r.reply },
];
const TONE_LABEL: Record<GrTone, string> = { warm: "Warm & friendly", pro: "Professional", short: "Short & sweet" };
const SOURCE_LABEL: Record<string, string> = { manual: "Replied by you", ai: "AI reply, approved", auto: "Auto-replied by AI", google: "Replied on Google" };

export function GrInbox({
  reviews,
  locations,
  keywords,
  connected,
  canEdit,
  now,
  initial,
}: {
  reviews: GrReview[];
  locations: { id: string; title: string }[];
  keywords: string[];
  connected: boolean;
  canEdit: boolean;
  now: number;
  initial: { filter: string; review: string | null; location: string };
}) {
  const [filter, setFilter] = useState(FILTERS.some((f) => f.id === initial.filter) ? initial.filter : "all");
  const [loc, setLoc] = useState(initial.location);
  const [stars, setStars] = useState("");
  const [topic, setTopic] = useState("");
  const [q, setQ] = useState("");
  const [sel, setSel] = useState<string | null>(initial.review);
  const locName = useMemo(() => new Map(locations.map((l) => [l.id, l.title])), [locations]);

  const shown = useMemo(() => {
    const f = FILTERS.find((x) => x.id === filter)!;
    const qq = q.trim().toLowerCase();
    return reviews.filter(
      (r) =>
        f.test(r) &&
        (!loc || r.location_id === loc) &&
        (!stars || r.rating === Number(stars)) &&
        (!topic || r.topics.some((t) => t.t === topic)) &&
        (!qq || `${r.reviewer_name ?? ""} ${r.comment ?? ""}`.toLowerCase().includes(qq)),
    );
  }, [reviews, filter, loc, stars, topic, q]);
  const current = reviews.find((r) => r.id === sel) ?? shown[0] ?? null;

  return (
    <div className="gr-inbox">
      <div className="gr-inbox-bar">
        <div className="gr-tabs" role="tablist">
          {FILTERS.map((f) => (
            <button key={f.id} type="button" role="tab" aria-selected={filter === f.id} className={`gr-tab${filter === f.id ? " on" : ""}`} onClick={() => setFilter(f.id)}>
              {f.label} <span>{reviews.filter(f.test).length}</span>
            </button>
          ))}
        </div>
        <div className="gr-inbox-filters">
          <div className="gr-search">
            <Icon name="search" size={14} />
            <input type="search" placeholder="Search reviews" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search reviews" />
          </div>
          {locations.length > 1 && <CustomSelect value={loc} onChange={setLoc} ariaLabel="Location" options={[{ label: "All locations", value: "" }, ...locations.map((l) => ({ label: l.title, value: l.id }))]} />}
          <CustomSelect value={stars} onChange={setStars} ariaLabel="Stars" options={[{ label: "All stars", value: "" }, ...[5, 4, 3, 2, 1].map((s) => ({ label: `${s} star${s > 1 ? "s" : ""}`, value: String(s) }))]} />
          <CustomSelect value={topic} onChange={setTopic} ariaLabel="Topic" options={[{ label: "All topics", value: "" }, ...TOPICS.map(([t]) => ({ label: t, value: t }))]} />
        </div>
      </div>

      <div className="gr-inbox-main">
        <ul className="gr-list">
          {shown.map((r) => (
            <li key={r.id}>
              <button type="button" className={`gr-item${current?.id === r.id ? " on" : ""}`} onClick={() => setSel(r.id)}>
                <Avatar name={r.reviewer_name} photo={r.reviewer_photo} />
                <span className="gr-item-b">
                  <span className="gr-item-top">
                    <b>{r.reviewer_name ?? "Customer"}</b>
                    <span className="gr-muted">{ago(r.reviewed_at, now)}</span>
                  </span>
                  <Stars n={r.rating} size={12} />
                  <small>{r.comment ? r.comment.slice(0, 110) : "Rating only, no text"}</small>
                  <span className="gr-item-tags">
                    {r.reply ? <span className="gr-chip ok">Replied</span> : r.draft ? <span className="gr-chip gold">AI draft</span> : <span className="gr-chip">Waiting</span>}
                    {r.sentiment === "neg" && <span className="gr-chip bad">Negative</span>}
                    {locations.length > 1 && <span className="gr-chip">{locName.get(r.location_id)}</span>}
                  </span>
                </span>
              </button>
            </li>
          ))}
          {!shown.length && <li className="gr-list-empty">{reviews.length ? "No reviews match these filters." : "No reviews yet. They show up here once your Google Business Profile is connected."}</li>}
        </ul>

        {current ? (
          <ReviewDetail key={current.id} r={current} location={locName.get(current.location_id) ?? ""} keywords={keywords} connected={connected} canEdit={canEdit} now={now} />
        ) : (
          <div className="card gr-detail gr-detail-empty">
            <Icon name="star" size={22} />
            <p>Pick a review to read it and reply.</p>
          </div>
        )}
      </div>
    </div>
  );
}

function ReviewDetail({ r, location, keywords, connected, canEdit, now }: { r: GrReview; location: string; keywords: string[]; connected: boolean; canEdit: boolean; now: number }) {
  const [text, setText] = useState(r.draft ?? "");
  const [tone, setTone] = useState<GrTone | undefined>((r.draft_tone as GrTone | null) ?? undefined);
  const [fromAi, setFromAi] = useState(!!r.draft);
  const [editing, setEditing] = useState(!r.reply);
  const [options, setOptions] = useState<{ tone: GrTone; text: string; seo: number }[] | null>(null);
  const [writing, startWrite] = useTransition();
  const aiOn = useAiTools();
  const [busy, start] = useTransition();
  const [flash, flashEl] = useGrFlash();
  const seo = seoScore(text, keywords);

  const write = () =>
    startWrite(async () => {
      const res = await grWriteOptions(r.id);
      if (res.ok) setOptions(res.options);
      else flash(res.error, "bad");
    });
  const run = (fn: () => Promise<{ ok: boolean; message?: string; error?: string }>, after?: () => void) =>
    start(async () => {
      const res = await fn();
      if (res.ok) {
        flash(res.message ?? "Done");
        after?.();
      } else flash(res.error ?? "Something went wrong", "bad");
    });

  return (
    <div className="card gr-detail">
      <div className="gr-detail-h">
        <Avatar name={r.reviewer_name} photo={r.reviewer_photo} />
        <div>
          <b>{r.reviewer_name ?? "Customer"}</b>
          <span className="gr-muted">
            {location && `${location} · `}
            {ago(r.reviewed_at, now)}
          </span>
        </div>
        <Stars n={r.rating} size={16} />
      </div>
      <div className="gr-tags">
        <span className={`gr-chip ${r.sentiment === "pos" ? "ok" : r.sentiment === "neg" ? "bad" : ""}`}>{SENTIMENT_LABEL[r.sentiment]}</span>
        {r.emotion && <span className="gr-chip">{EMOTION_LABEL[r.emotion]}</span>}
        {r.topics.map((t) => (
          <span key={t.t} className={`gr-chip ${t.neg ? "bad" : "ok"}`}>
            {t.neg ? "👎" : "👍"} {t.t}
          </span>
        ))}
      </div>
      <p className="gr-comment">{r.comment || <i className="gr-muted">This customer left a rating without text.</i>}</p>

      {r.reply && !editing ? (
        <div className="gr-reply">
          <div className="gr-reply-h">
            <span>
              <Icon name="reply" size={13} /> Your reply
            </span>
            <span className="gr-chip">{SOURCE_LABEL[r.reply_source ?? "manual"]}</span>
          </div>
          <p>{r.reply}</p>
          {canEdit && (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => {
                setText(r.reply ?? "");
                setFromAi(false);
                setEditing(true);
              }}
            >
              <Icon name="edit" size={13} /> Edit reply
            </button>
          )}
        </div>
      ) : canEdit ? (
        <div className="gr-compose">
          <div className="gr-compose-h">
            <b>{r.reply ? "Edit your reply" : "Your reply"}</b>
            {aiOn && (
              <button type="button" className="btn btn-secondary btn-sm gr-ai-btn" onClick={write} disabled={writing}>
                <Icon name="ai" size={13} /> {writing ? "Writing 3 options…" : options ? "Write 3 new options" : "Write with AI"}
              </button>
            )}
          </div>
          {writing && (
            <div className="gr-opts">
              {[0, 1, 2].map((i) => (
                <div key={i} className="gr-opt skel" />
              ))}
            </div>
          )}
          {options && !writing && (
            <div className="gr-opts">
              {options.map((o) => (
                <button
                  type="button"
                  key={o.tone}
                  className={`gr-opt${text === o.text ? " on" : ""}`}
                  onClick={() => {
                    setText(o.text);
                    setTone(o.tone);
                    setFromAi(true);
                  }}
                >
                  <span className="gr-opt-h">
                    <b>{TONE_LABEL[o.tone]}</b>
                    <em>SEO {o.seo}</em>
                  </span>
                  <span className="gr-opt-t">{o.text}</span>
                  <span className="gr-opt-use">{text === o.text ? "Using this" : "Use this"}</span>
                </button>
              ))}
            </div>
          )}
          <textarea rows={5} value={text} maxLength={4000} placeholder="Write a reply, or let AI write three options for you." onChange={(e) => setText(e.target.value)} aria-label="Reply" />
          <FieldSuggest kind="review_reply" />
          <div className="gr-seo">
            <span>SEO score</span>
            <i>
              <b style={{ width: `${seo}%` }} className={seo >= 80 ? "good" : seo >= 60 ? "ok" : "low"} />
            </i>
            <em>{seo}</em>
            <small className="gr-muted">{keywords.length ? `Uses ${keywords.filter((k) => text.toLowerCase().includes(k.toLowerCase())).length} of your ${keywords.length} keywords` : "Add keywords in AI auto-reply to score replies"}</small>
          </div>
          {!connected && <p className="gr-note">Publishing on Google needs your Google Business Profile connected (Locations &amp; QR). You can still save drafts.</p>}
          <div className="gr-compose-acts">
            {r.reply && (
              <button type="button" className="btn btn-secondary" onClick={() => setEditing(false)} disabled={busy}>
                Cancel
              </button>
            )}
            {!r.reply && (
              <button type="button" className="btn btn-secondary" disabled={busy || (!text.trim() && !r.draft)} onClick={() => run(() => grSaveDraft(r.id, text, tone))}>
                Save draft
              </button>
            )}
            <button type="button" className="btn btn-primary" disabled={busy || !text.trim()} onClick={() => run(() => grPublishReply(r.id, text, fromAi), () => setEditing(false))}>
              <Icon name="send" size={13} /> {busy ? "Publishing…" : "Publish on Google"}
            </button>
          </div>
        </div>
      ) : (
        <p className="gr-note">Your role can read reviews but not reply.</p>
      )}
      {flashEl}
    </div>
  );
}
