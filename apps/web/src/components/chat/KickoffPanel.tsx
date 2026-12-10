"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/icons/Icon";
import { DeadlineCountdown } from "@/components/campaigns/DeadlineCountdown";
import { confirmVisitDay, markProductReceived, markProductShipped, reportServiceIssue, shareServiceAccess } from "@/lib/actions/kickoff";
import { hoursOn, isVisitDayAllowed, todayIst, type KickoffState } from "@/lib/kickoff";
import { fmtDays } from "@/lib/campaign-schedule";

// The deal chat's "when does the creator's time start" card, under the deal strip.
// One short question, one button, and three steps so both sides see where it stands:
//   visit / event  Pick a day → Visit → Post by …   (the days to post count from the visit day)
//   product        Shipped → Received → Post by …   (the days to post count from "Received")
//   service        Access shared → Received → Post by …   (the brand shares a link, user ID and
//                  password; the time starts only when the creator confirms it works)

const dayLabel = (iso: string) => new Date(`${iso}T00:00:00`).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" });
const dateLabel = (iso: string) => new Date(iso).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" });
const dateTimeLabel = (iso: string) => new Date(iso).toLocaleString("en-IN", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
// After this the content is in review or the deal is over: the card has done its job.
const DONE_STAGES = new Set(["content_submission", "review", "revision", "approval", "payment", "completion", "rating", "declined", "cancelled"]);

type Step = { label: string; done: boolean };

function Steps({ steps }: { steps: Step[] }) {
  const current = steps.findIndex((s) => !s.done);
  return (
    <ol className="kick-steps">
      {steps.map((s, i) => (
        <li key={i} className={s.done ? "is-done" : i === current ? "is-now" : ""}>
          <span className="kick-dot" aria-hidden>
            {s.done ? <Icon name="check" size={10} /> : i + 1}
          </span>
          {s.label}
        </li>
      ))}
    </ol>
  );
}

export function KickoffPanel({
  kickoff: k,
  stage,
  viewerRole,
  partnerName,
  collaborationId,
}: {
  kickoff: KickoffState;
  stage: string;
  viewerRole: "creator" | "brand";
  partnerName: string;
  collaborationId: string;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [today] = useState(() => todayIst());
  const [day, setDay] = useState(k.visitOn ?? (k.dates.length === 1 ? k.dates[0] : ""));
  const [changing, setChanging] = useState(false);
  const [sure, setSure] = useState(false);
  const [tracking, setTracking] = useState("");
  // Service access form (brand) and "can't log in" note (creator).
  const [acc, setAcc] = useState({ link: k.service?.link ?? "", user: k.service?.user ?? "", password: k.service?.password ?? "", code: k.service?.code ?? "", notes: k.service?.notes ?? "", validUntil: k.service?.validUntil ?? "" });
  const [editing, setEditing] = useState(false);
  const [showPw, setShowPw] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  if (DONE_STAGES.has(stage)) return null;

  const creator = viewerRole === "creator";
  const first = partnerName.split(" ")[0];
  const run = (fn: () => Promise<{ error?: string; success?: string }>) =>
    start(async () => {
      const r = await fn();
      setMsg(r.error ? { ok: false, text: r.error } : { ok: true, text: r.success ?? "Done." });
      if (!r.error) {
        setChanging(false);
        setSure(false);
        router.refresh();
      }
    });
  const daysText = k.days ? `${k.days} day${k.days === 1 ? "" : "s"}` : "";
  const postStep = k.dueAt ? `Post by ${dateLabel(k.dueAt)}` : daysText ? `Post within ${daysText}` : "Post the content";
  const countdown = k.dueAt && (
    <span className="kick-due">
      <Icon name="clock" size={13} /> <DeadlineCountdown to={k.dueAt} compact label="left" endedLabel="Time's up" />
    </span>
  );
  const feedback = msg && <p className={`kick-msg${msg.ok ? "" : " is-err"}`}>{msg.text}</p>;

  /* ---------- Product ---------- */
  if (k.kind === "product") {
    const received = !!k.receivedAt;
    const title = received
      ? creator
        ? k.dueAt
          ? `Post by ${dateTimeLabel(k.dueAt)}`
          : "Product received"
        : `${first} received the product`
      : creator
        ? "Got the product?"
        : k.shippedAt
          ? `Shipped. Waiting for ${first} to receive it`
          : `Send the product to ${first}`;
    const sub = received
      ? creator
        ? `You received it ${dateTimeLabel(k.receivedAt!)}.`
        : k.dueAt
          ? `Content due ${dateTimeLabel(k.dueAt)}.`
          : `Received ${dateTimeLabel(k.receivedAt!)}.`
      : creator
        ? `Tap Received when it arrives.${daysText ? ` Your ${daysText} to post start then.` : ""}${k.tracking ? ` Tracking: ${k.tracking}` : ""}`
        : k.shippedAt
          ? `${k.tracking ? `Tracking: ${k.tracking}. ` : ""}${daysText ? `${first}'s ${daysText} to post start when they tap Received.` : `${first} taps Received when it arrives.`}`
          : `Add a tracking number if you have one.${daysText ? ` ${first} gets ${daysText} to post after receiving it.` : ""}`;

    return (
      <section className={`kick${received ? " is-done" : ""}`} aria-label="Product">
        <span className="kick-ic" aria-hidden>
          <Icon name={received ? "check" : "send"} size={16} />
        </span>
        <div className="kick-body">
          <b>{title}</b>
          <span>{sub}</span>
          {countdown}
          <Steps steps={[{ label: "Shipped", done: !!k.shippedAt || received }, { label: "Received", done: received }, { label: postStep, done: false }]} />
          {feedback}
        </div>

        {!received && creator && (
          <div className="kick-act">
            {sure ? (
              <>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setSure(false)} disabled={pending}>
                  Not yet
                </button>
                <button type="button" className="btn btn-gold btn-sm" disabled={pending} onClick={() => run(() => markProductReceived(collaborationId))}>
                  {pending ? "Saving…" : daysText ? `Yes, start my ${daysText}` : "Yes, I have it"}
                </button>
              </>
            ) : (
              <button type="button" className="btn btn-gold btn-sm" onClick={() => setSure(true)}>
                <Icon name="check" size={14} /> Received
              </button>
            )}
          </div>
        )}
        {!received && !creator && !k.shippedAt && (
          <form
            className="kick-act kick-form"
            onSubmit={(e) => {
              e.preventDefault();
              run(() => markProductShipped(collaborationId, tracking));
            }}
          >
            <input className="input" value={tracking} onChange={(e) => setTracking(e.target.value)} placeholder="Tracking no. (optional)" maxLength={200} aria-label="Tracking number" />
            <button type="submit" className="btn btn-gold btn-sm" disabled={pending}>
              {pending ? "Saving…" : "Mark as shipped"}
            </button>
          </form>
        )}
      </section>
    );
  }

  /* ---------- Service (digital item) ---------- */
  if (k.kind === "service") {
    const sv = k.service;
    const received = !!k.receivedAt;
    const copy = (text: string, what: string) => {
      navigator.clipboard?.writeText(text).then(
        () => setMsg({ ok: true, text: `${what} copied.` }),
        () => setMsg({ ok: false, text: "Couldn't copy. Select the text instead." }),
      );
    };
    const title = received
      ? creator
        ? k.dueAt
          ? `Post by ${dateTimeLabel(k.dueAt)}`
          : "Service access received"
        : `${first} confirmed the access works`
      : creator
        ? sv
          ? "Can you use the service?"
          : `Waiting for ${first} to share the access`
        : sv
          ? sv.issue
            ? `${first} can't use the access`
            : `Shared. Waiting for ${first} to confirm`
          : `Share the service access with ${first}`;
    const sub = received
      ? creator
        ? `You confirmed it ${dateTimeLabel(k.receivedAt!)}.`
        : k.dueAt
          ? `Content due ${dateTimeLabel(k.dueAt)}.`
          : `Confirmed ${dateTimeLabel(k.receivedAt!)}.`
      : creator
        ? sv
          ? `Log in with the details below, then tap Received.${daysText ? ` Your ${daysText} to post start then, not before.` : ""}`
          : `${first} will share a link and login here.${daysText ? ` Your ${daysText} start only after you confirm it works.` : ""}`
        : sv
          ? sv.issue
            ? `"${sv.issue}" Update the details below.`
            : `${daysText ? `${first}'s ${daysText} to post start when they tap Received.` : `${first} taps Received once it works.`}`
          : `Add the link, user ID and password (or a code).${daysText ? ` ${first} gets ${daysText} to post after confirming it.` : ""}`;
    const showForm = !creator && !received && (!sv || editing);
    return (
      <section className={`kick${received ? " is-done" : ""}`} aria-label="Service access">
        <span className="kick-ic" aria-hidden>
          <Icon name={received ? "check" : "lock"} size={16} />
        </span>
        <div className="kick-body">
          <b>{title}</b>
          <span>{sub}</span>
          {countdown}
          <Steps steps={[{ label: "Access shared", done: !!sv || received }, { label: "Received", done: received }, { label: postStep, done: false }]} />
          {sv && !showForm && (
            <dl className="kick-acc">
              {sv.link && (
                <div>
                  <dt>Link</dt>
                  <dd>
                    <a href={sv.link} target="_blank" rel="noreferrer noopener">{sv.link}</a>
                    <button type="button" className="kick-copy" onClick={() => copy(sv.link, "Link")} aria-label="Copy link"><Icon name="copy" size={12} /></button>
                  </dd>
                </div>
              )}
              {sv.user && (
                <div>
                  <dt>User ID</dt>
                  <dd>
                    <code>{sv.user}</code>
                    <button type="button" className="kick-copy" onClick={() => copy(sv.user, "User ID")} aria-label="Copy user ID"><Icon name="copy" size={12} /></button>
                  </dd>
                </div>
              )}
              {sv.password && (
                <div>
                  <dt>Password</dt>
                  <dd>
                    <code>{showPw ? sv.password : "•".repeat(Math.min(12, Math.max(6, sv.password.length)))}</code>
                    <button type="button" className="kick-copy" onClick={() => setShowPw((v) => !v)} aria-label={showPw ? "Hide password" : "Show password"}><Icon name={showPw ? "eyeOff" : "eye"} size={12} /></button>
                    <button type="button" className="kick-copy" onClick={() => copy(sv.password, "Password")} aria-label="Copy password"><Icon name="copy" size={12} /></button>
                  </dd>
                </div>
              )}
              {sv.code && (
                <div>
                  <dt>Code</dt>
                  <dd>
                    <code>{sv.code}</code>
                    <button type="button" className="kick-copy" onClick={() => copy(sv.code, "Code")} aria-label="Copy code"><Icon name="copy" size={12} /></button>
                  </dd>
                </div>
              )}
              {sv.validUntil && (
                <div>
                  <dt>Works until</dt>
                  <dd>{dayLabel(sv.validUntil)}</dd>
                </div>
              )}
              {sv.notes && (
                <div className="wide">
                  <dt>How to use</dt>
                  <dd className="kick-acc-notes">{sv.notes}</dd>
                </div>
              )}
              <p className="kick-acc-safe"><Icon name="shield" size={11} /> Only you two can see these details. Don&apos;t share them outside this deal.</p>
            </dl>
          )}
          {sv?.issue && !received && creator && <p className="kick-msg is-err">You reported: &ldquo;{sv.issue}&rdquo;. Waiting for {first} to update the details.</p>}
          {feedback}
        </div>

        {creator && sv && !received && (
          <div className="kick-act">
            {problem !== null ? (
              <form
                className="kick-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  run(async () => {
                    const r = await reportServiceIssue(collaborationId, problem);
                    if (!r.error) setProblem(null);
                    return r;
                  });
                }}
              >
                <input className="input" value={problem} onChange={(e) => setProblem(e.target.value)} placeholder="What's wrong? e.g. password not working" maxLength={300} aria-label="What's wrong with the access" autoFocus />
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setProblem(null)} disabled={pending}>Cancel</button>
                <button type="submit" className="btn btn-gold btn-sm" disabled={pending}>{pending ? "Sending…" : "Tell the brand"}</button>
              </form>
            ) : sure ? (
              <>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setSure(false)} disabled={pending}>Not yet</button>
                <button type="button" className="btn btn-gold btn-sm" disabled={pending} onClick={() => run(() => markProductReceived(collaborationId))}>
                  {pending ? "Saving…" : daysText ? `Yes, start my ${daysText}` : "Yes, it works"}
                </button>
              </>
            ) : (
              <>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setProblem("")}>
                  <Icon name="warning" size={13} /> Can&apos;t log in
                </button>
                <button type="button" className="btn btn-gold btn-sm" onClick={() => setSure(true)}>
                  <Icon name="check" size={14} /> Received
                </button>
              </>
            )}
          </div>
        )}
        {!creator && !received && sv && !editing && (
          <div className="kick-act">
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setEditing(true)}>
              <Icon name="edit" size={13} /> Update access
            </button>
          </div>
        )}
        {showForm && (
          <form
            className="kick-act kick-acc-form"
            onSubmit={(e) => {
              e.preventDefault();
              run(async () => {
                const r = await shareServiceAccess(collaborationId, acc);
                if (!r.error) setEditing(false);
                return r;
              });
            }}
          >
            <input className="input" type="url" value={acc.link} onChange={(e) => setAcc({ ...acc, link: e.target.value })} placeholder="Service link (https://…)" maxLength={500} aria-label="Service link" />
            <input className="input" value={acc.user} onChange={(e) => setAcc({ ...acc, user: e.target.value })} placeholder="User ID / email" maxLength={200} aria-label="User ID" autoComplete="off" />
            <input className="input" type="password" value={acc.password} onChange={(e) => setAcc({ ...acc, password: e.target.value })} placeholder="Password" maxLength={200} aria-label="Password" autoComplete="new-password" />
            <input className="input" value={acc.code} onChange={(e) => setAcc({ ...acc, code: e.target.value })} placeholder="Coupon / invite code (optional)" maxLength={100} aria-label="Code" />
            <input className="input" type="date" value={acc.validUntil} min={today} onChange={(e) => setAcc({ ...acc, validUntil: e.target.value })} aria-label="Access works until (optional)" title="Access works until (optional)" />
            <textarea className="input" value={acc.notes} onChange={(e) => setAcc({ ...acc, notes: e.target.value })} placeholder="How to use it (optional)" maxLength={1000} rows={2} aria-label="How to use it" />
            <span className="kick-acc-btns">
              {sv && (
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditing(false)} disabled={pending}>Cancel</button>
              )}
              <button type="submit" className="btn btn-gold btn-sm" disabled={pending}>{pending ? "Saving…" : sv ? "Save changes" : "Share access"}</button>
            </span>
          </form>
        )}
      </section>
    );
  }

  /* ---------- Visit / event ---------- */
  const event = k.kind === "event";
  const confirmed = !!k.visitOn && !changing;
  const editable = creator && (!k.visitOn || changing) && !(k.visitOn && k.visitOn < today);
  const canChange = creator && confirmed && k.visitOn! >= today;
  const hours = hoursOn(k.slots, confirmed ? k.visitOn : day || null);
  const weekly = !k.dates.length;
  const min = [today, k.rangeFrom ?? ""].sort()[1] || today;
  const dayOk = !!day && isVisitDayAllowed(k, day, today);
  const noDays = weekly ? !k.rangeFrom && !k.weekdays.length : !k.dates.length;
  const visited = !!k.visitOn && k.visitOn < today;
  // A one-day event: nothing to pick, just "I'll be there".
  const oneDay = event && k.dates.length === 1;

  const title = confirmed
    ? `${event ? "Event" : "Visit"} on ${dayLabel(k.visitOn!)}`
    : creator
      ? event
        ? "Will you be at the event?"
        : "When will you visit?"
      : `Waiting for ${first} to pick the ${event ? "event" : "visit"} day`;
  const sub = confirmed
    ? creator
      ? `You confirmed.${k.dueAt ? ` Post by ${dateLabel(k.dueAt)}.` : ""}`
      : `${first} confirmed.${k.dueAt ? ` Content due ${dateLabel(k.dueAt)}.` : ""}`
    : creator
      ? `${oneDay ? `On ${dayLabel(k.dates[0])}.` : "Pick a day."}${daysText ? ` You get ${daysText} after it to post.` : ""}`
      : k.dates.length
        ? `Days offered: ${k.dates.map(dayLabel).join(", ")}`
        : `${first} picks a day${k.weekdays.length ? ` (${fmtDays(k.weekdays)})` : ""}.`;

  return (
    <section className={`kick${confirmed ? " is-done" : ""}`} aria-label={event ? "The event" : "The visit"}>
      <span className="kick-ic" aria-hidden>
        <Icon name={confirmed ? "check" : "calendar"} size={16} />
      </span>
      <div className="kick-body">
        <b>{title}</b>
        <span>{sub}</span>
        {(k.place || hours) && (
          <span className="kick-meta">
            {k.place && (
              <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(k.place)}`} target="_blank" rel="noreferrer">
                <Icon name="building" size={13} /> {k.place}
              </a>
            )}
            {hours && (
              <span>
                <Icon name="clock" size={13} /> {hours}
              </span>
            )}
          </span>
        )}

        {editable &&
          (noDays ? (
            <span className="kick-msg is-err">The campaign&apos;s days have passed. Agree a new day with {first} in the chat.</span>
          ) : weekly ? (
            <label className="kick-pick">
              <span>Day{k.weekdays.length ? ` (${fmtDays(k.weekdays)})` : ""}</span>
              <input className="input" type="date" value={day} min={min} max={k.rangeTo ?? undefined} onChange={(e) => setDay(e.target.value)} />
            </label>
          ) : oneDay ? null : (
            <div className="kick-chips" role="radiogroup" aria-label={event ? "Event day" : "Visit day"}>
              {k.dates.map((d) => (
                <button type="button" key={d} role="radio" aria-checked={day === d} className={`chip-opt${day === d ? " active" : ""}`} onClick={() => setDay(d)}>
                  {dayLabel(d)}
                </button>
              ))}
            </div>
          ))}
        {editable && weekly && day && !dayOk && <span className="kick-msg is-err">The brand isn&apos;t open for visits that day. Pick another.</span>}
        {confirmed && countdown}
        <Steps
          steps={[
            { label: oneDay ? "Confirm" : "Pick a day", done: !!k.visitOn && !changing },
            { label: event ? "Event" : "Visit", done: visited },
            { label: postStep, done: false },
          ]}
        />
        {feedback}
      </div>

      {editable && !noDays && (
        <div className="kick-act">
          {changing && (
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setChanging(false)} disabled={pending}>
              Cancel
            </button>
          )}
          <button type="button" className="btn btn-gold btn-sm" disabled={pending || !dayOk} onClick={() => run(() => confirmVisitDay(collaborationId, day))}>
            <Icon name="check" size={14} /> {pending ? "Saving…" : oneDay ? "I'll be there" : dayOk ? `Confirm ${dayLabel(day)}` : "Pick a day"}
          </button>
        </div>
      )}
      {canChange && (
        <button type="button" className="btn btn-ghost btn-sm kick-act kick-change" onClick={() => setChanging(true)}>
          Change day
        </button>
      )}
    </section>
  );
}
