"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/icons/Icon";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { checkReferLink, markReferralGiven, saveCreatorRefer, uploadReferBanner, type LinkCheck } from "@/app/admin/settings/refer-earn/actions";
import type { ReferResults } from "@/lib/creator-refer";
import { ReferView, rewardLabel } from "@/components/refer/ReferView";
import type { PlatformSettings } from "@brandgills/shared";
import { FieldSuggest } from "@/components/ui/FieldSuggest";

type Refer = PlatformSettings["creator_refer"];
const TEMPLATES = [
  { name: "Friendly", title: "Bring your creator friends", text: "Know creators who'd love paid brand collabs? Invite them to BrandGills and get rewarded when they join." },
  { name: "Professional", title: "Creator Referral Program", text: "Refer creators to BrandGills. Earn a reward for every creator who joins through your personal link." },
  { name: "Festive", title: "Festive double rewards", text: "This season, every creator you invite earns you more. Share your link before the offer ends." },
];
const SAMPLE_LINK = "https://app.brandgills.ai/r/RIYA-7K2Q";
const PLACEHOLDERS = ["{name}", "{link}", "{reward}"];

export function ReferEarnEditor({ initial, results, countries }: { initial: Refer; results: ReferResults; countries: { value: string; label: string }[] }) {
  const router = useRouter();
  const [tab, setTab] = useState<"settings" | "results">("settings");
  const [r, setR] = useState<Refer>(initial);
  const [saved, setSaved] = useState(JSON.stringify(initial));
  const [check, setCheck] = useState<LinkCheck | "wait" | null>(initial.url ? "wait" : null);
  const [device, setDevice] = useState<"phone" | "desk">("phone");
  const [msg, setMsg] = useState<{ text: string; bad?: boolean } | null>(null);
  const [busy, start] = useTransition();
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dirty = JSON.stringify(r) !== saved;
  const set = <K extends keyof Refer>(k: K, v: Refer[K]) => setR((x) => ({ ...x, [k]: v }));

  // Check the link a moment after typing stops (and once on open).
  const runCheck = (url: string) => {
    if (timer.current) clearTimeout(timer.current);
    if (!url.trim()) return setCheck(null);
    setCheck("wait");
    timer.current = setTimeout(async () => setCheck(await checkReferLink(url).catch(() => ({ ok: false, error: "Couldn't check the link" }))), 600);
  };
  useEffect(() => {
    if (initial.url) timer.current = setTimeout(async () => setCheck(await checkReferLink(initial.url).catch(() => ({ ok: false, error: "Couldn't check the link" }))), 0);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (dirty) e.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const linkOk = check !== null && check !== "wait" && check.ok;
  const status = !r.enabled ? { cls: "off", label: "Hidden" } : check === "wait" ? { cls: "off", label: "Checking link…" } : linkOk ? { cls: "live", label: "Live" } : { cls: "warn", label: r.url ? "Link not working" : "No link yet" };
  const flash = (text: string, bad = false) => {
    setMsg({ text, bad });
    setTimeout(() => setMsg(null), 3500);
  };
  const insertAt = (key: "msg_whatsapp" | "msg_instagram" | "msg_email_subject", token: string) => set(key, `${r[key]}${r[key].endsWith(" ") || !r[key] ? "" : " "}${token}`);

  const preview = (
    <ReferView
      r={{ ...r, url: r.url || "https://brandgills.ai/refer" }}
      name="Riya"
      link={SAMPLE_LINK}
      stats={{ clicks: 23, joined: 3, rewarded: Math.min(3, r.max_referrals) }}
      preview
    />
  );

  return (
    <div className="adm-form-page">
      <Link href="/admin/settings" className="adm-form-back">
        <Icon name="chevronLeft" size={14} /> Platform Settings
      </Link>
      <header className="adm-form-head">
        <span className="adm-form-icon">
          <Icon name="users" size={20} />
        </span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <h2>Refer &amp; Earn</h2>
          <p>The landing page, reward and share kit creators use to invite other creators.</p>
          <div className="adm-form-meta">
            <span className={`re-status ${status.cls}`}>
              <i />
              {status.label}
            </span>
          </div>
        </div>
      </header>

      <div className="pill-tabs mb-16">
        <button type="button" className={`pill-tab${tab === "settings" ? " active" : ""}`} onClick={() => setTab("settings")}>
          Settings
        </button>
        <button type="button" className={`pill-tab${tab === "results" ? " active" : ""}`} onClick={() => setTab("results")}>
          Results
        </button>
      </div>

      {tab === "settings" ? (
        <div className="re-admin">
          <div className="adm-form-card">
            <section className="adm-form-section">
              <div className="adm-form-section-head">
                <h4>1 · Landing page</h4>
                <p>Creators open and share this page. Each creator&apos;s link has their own code, so you can see who brought whom.</p>
              </div>
              <div className="field">
                <label htmlFor="re_url">Landing page link</label>
                <div className="re-linkwrap">
                  <input
                    id="re_url"
                    type="url"
                    value={r.url}
                    placeholder="https://brandgills.ai/refer"
                    autoComplete="off"
                    onChange={(e) => {
                      set("url", e.target.value);
                      runCheck(e.target.value);
                    }}
                  />
                  {check && (
                    <span className={`re-lstate ${check === "wait" ? "wait" : check.ok ? "ok" : "bad"}`}>
                      {check === "wait" ? "Checking…" : check.ok ? (
                        <>
                          <Icon name="check" size={13} /> Page is live
                        </>
                      ) : (
                        <>
                          <Icon name="close" size={13} /> Doesn&apos;t open
                        </>
                      )}
                    </span>
                  )}
                </div>
                {check && check !== "wait" && (
                  <div className="re-lcard" style={check.ok ? undefined : { borderColor: "var(--color-danger)" }}>
                    <span className="thumb" style={check.ok && check.image ? { backgroundImage: `url(${check.image})` } : undefined}>
                      {check.ok ? (check.image ? "" : "PAGE") : "!"}
                    </span>
                    <div style={{ minWidth: 0 }}>
                      {check.host && <span className="dom">{check.host}</span>}
                      <b>{check.ok ? check.title || "Page opens" : check.error}</b>
                      <small>{check.ok ? check.description || "No description on this page." : "Creators would land on an error. Check the link."}</small>
                    </div>
                  </div>
                )}
                {linkOk && <div className="hint">Each creator shares their own link, e.g. {SAMPLE_LINK}</div>}
              </div>
              <label className="adm-toggle-row">
                <input type="checkbox" checked={r.enabled} onChange={(e) => set("enabled", e.target.checked)} />
                <div>
                  <b>Show the Refer &amp; Earn tab to creators</b>
                  <span>Off: the tab is hidden from the Creator menu.</span>
                </div>
              </label>
            </section>

            <section className="adm-form-section">
              <div className="adm-form-section-head">
                <h4>2 · Reward</h4>
                <p>What a creator gets for each friend who joins, and when.</p>
              </div>
              <div className="field">
                <label>Creator gets</label>
                <div className="pill-tabs">
                  {(
                    [
                      ["credits", "Credits"],
                      ["cash", "Money"],
                      ["days", "Free membership days"],
                    ] as [Refer["reward_type"], string][]
                  ).map(([k, l]) => (
                    <button type="button" key={k} className={`pill-tab${r.reward_type === k ? " active" : ""}`} onClick={() => set("reward_type", k)}>
                      {l}
                    </button>
                  ))}
                </div>
                <div className="hint">{r.reward_type === "credits" ? "Credits are added to the creator's wallet by themselves." : "You mark money and free days as given from the Results tab."}</div>
              </div>
              <div className="adm-fields-3">
                <div className="field">
                  <label htmlFor="re_rv">{r.reward_type === "cash" ? "Money per friend (AED)" : r.reward_type === "days" ? "Free days per friend" : "Credits per friend"}</label>
                  <input id="re_rv" type="number" min={1} value={r.reward_value} onChange={(e) => set("reward_value", Math.max(0, Number(e.target.value) || 0))} />
                </div>
                <div className="field">
                  <label htmlFor="re_fv">Friend gets (shown only)</label>
                  <input id="re_fv" type="number" min={0} value={r.friend_value} onChange={(e) => set("friend_value", Math.max(0, Number(e.target.value) || 0))} />
                </div>
                <div className="field">
                  <label htmlFor="re_max">Max friends per creator</label>
                  <input id="re_max" type="number" min={1} value={r.max_referrals} onChange={(e) => set("max_referrals", Math.max(1, Math.round(Number(e.target.value) || 1)))} />
                </div>
              </div>
              <div className="field">
                <label>Reward is given</label>
                <div className="pill-tabs">
                  <button type="button" className={`pill-tab${r.reward_when === "signup" ? " active" : ""}`} onClick={() => set("reward_when", "signup")}>
                    When the friend signs up
                  </button>
                  <button type="button" className={`pill-tab${r.reward_when === "paid" ? " active" : ""}`} onClick={() => set("reward_when", "paid")}>
                    On the friend&apos;s first paid plan
                  </button>
                </div>
                <div className="hint">{r.reward_when === "paid" ? "Safer: only friends who pay count, so fake accounts don't earn rewards." : "Faster growth. Keep the reward modest to avoid fake accounts."}</div>
              </div>
              <div className="adm-fields-2">
                <div className="field">
                  <label htmlFor="re_from">Runs from (optional)</label>
                  <input id="re_from" type="date" value={r.starts_on} onChange={(e) => set("starts_on", e.target.value)} />
                </div>
                <div className="field">
                  <label htmlFor="re_to">Until (optional)</label>
                  <input id="re_to" type="date" value={r.ends_on} min={r.starts_on || undefined} onChange={(e) => set("ends_on", e.target.value)} />
                </div>
              </div>
            </section>

            <section className="adm-form-section">
              <div className="adm-form-section-head">
                <h4>3 · What creators read</h4>
                <p>Start from a template or write your own.</p>
              </div>
              <div className="re-tpls">
                {TEMPLATES.map((t) => (
                  <button
                    type="button"
                    key={t.name}
                    className="re-tpl"
                    onClick={() => {
                      setR((x) => ({ ...x, title: t.title, text: t.text }));
                      flash(`${t.name} template applied`);
                    }}
                  >
                    <b>{t.name}</b>
                    <small>
                      {t.title}: {t.text}
                    </small>
                  </button>
                ))}
              </div>
              <div className="field">
                <label htmlFor="re_title">Heading</label>
                <input id="re_title" type="text" value={r.title} maxLength={60} onChange={(e) => set("title", e.target.value)} />
              </div>
              <div className="field">
                <label htmlFor="re_text">Short description</label>
                <textarea id="re_text" rows={3} value={r.text} maxLength={400} onChange={(e) => set("text", e.target.value)} />
                <FieldSuggest kind="refer_text" />
              </div>
            </section>

            <section className="adm-form-section">
              <div className="adm-form-section-head">
                <h4>4 · Share kit</h4>
                <p>Ready messages and a story image creators share in one tap. {"{name}"}, {"{link}"} and {"{reward}"} are filled in for each creator.</p>
              </div>
              {(
                [
                  ["msg_whatsapp", "WhatsApp message", 3],
                  ["msg_instagram", "Instagram caption", 2],
                  ["msg_email_subject", "E-mail subject", 0],
                ] as ["msg_whatsapp" | "msg_instagram" | "msg_email_subject", string, number][]
              ).map(([k, l, rows]) => (
                <div className="field" key={k}>
                  <label htmlFor={`re_${k}`}>{l}</label>
                  {rows ? <textarea id={`re_${k}`} rows={rows} value={r[k]} maxLength={600} onChange={(e) => set(k, e.target.value)} /> : <input id={`re_${k}`} type="text" value={r[k]} maxLength={120} onChange={(e) => set(k, e.target.value)} />}
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 6 }}>
                    {PLACEHOLDERS.map((p) => (
                      <button type="button" key={p} className="btn btn-ghost btn-sm" onClick={() => insertAt(k, p)}>
                        + {p}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
              <div className="field">
                <label>Story image background (1080 × 1920)</label>
                <div className="re-banner">
                  <span className="pv" style={r.banner_url ? { backgroundImage: `url(${r.banner_url})` } : undefined}>
                    {r.banner_url ? "" : "DEFAULT"}
                  </span>
                  <div style={{ display: "grid", gap: 6, minWidth: 0 }}>
                    <b style={{ fontSize: 13 }}>Optional background</b>
                    <small className="text-muted">The heading, reward, QR and link go on top. Under 3MB.</small>
                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                      <button type="button" className="btn btn-secondary btn-sm" disabled={uploading} onClick={() => fileRef.current?.click()}>
                        <Icon name="upload" size={13} /> {uploading ? "Uploading…" : "Upload image"}
                      </button>
                      {r.banner_url && (
                        <button type="button" className="btn btn-ghost btn-sm" onClick={() => set("banner_url", "")}>
                          Use default
                        </button>
                      )}
                    </div>
                    <input
                      ref={fileRef}
                      type="file"
                      accept="image/*"
                      hidden
                      onChange={async (e) => {
                        const f = e.target.files?.[0];
                        e.target.value = "";
                        if (!f) return;
                        setUploading(true);
                        const fd = new FormData();
                        fd.set("file", f);
                        const res = await uploadReferBanner(fd).catch(() => ({ ok: false as const, error: "Upload failed" }));
                        setUploading(false);
                        if (res.ok) set("banner_url", res.url);
                        else flash(res.error, true);
                      }}
                    />
                  </div>
                </div>
              </div>
              <label className="adm-toggle-row">
                <input type="checkbox" checked={r.show_qr} onChange={(e) => set("show_qr", e.target.checked)} />
                <div>
                  <b>Show a QR code of the creator&apos;s link</b>
                  <span>Handy at events and when meeting other creators.</span>
                </div>
              </label>
            </section>

            <section className="adm-form-section">
              <div className="adm-form-section-head">
                <h4>5 · Who sees it</h4>
                <p>Limit the tab to some creators if the offer isn&apos;t for everyone.</p>
              </div>
              <div className="field">
                <label>Creators</label>
                <div className="pill-tabs">
                  <button type="button" className={`pill-tab${r.audience === "all" ? " active" : ""}`} onClick={() => set("audience", "all")}>
                    All creators
                  </button>
                  <button type="button" className={`pill-tab${r.audience === "verified" ? " active" : ""}`} onClick={() => set("audience", "verified")}>
                    Verified only
                  </button>
                </div>
              </div>
              <div className="field">
                <label>Countries</label>
                <div style={{ maxWidth: 320 }}>
                  <CustomSelect value="" onChange={(v) => v && !r.countries.includes(v) && set("countries", [...r.countries, v])} options={[{ value: "", label: "Add a country…" }, ...countries.filter((c) => !r.countries.includes(c.value))]} ariaLabel="Add a country" icon="globe" />
                </div>
                {r.countries.length > 0 && (
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 8 }}>
                    {r.countries.map((c) => (
                      <button type="button" key={c} className="chip chip-select active" onClick={() => set("countries", r.countries.filter((x) => x !== c))} aria-label={`Remove ${c}`}>
                        {countries.find((x) => x.value === c)?.label ?? c} <Icon name="close" size={11} />
                      </button>
                    ))}
                  </div>
                )}
                <div className="hint">{r.countries.length ? "Only creators in these countries see the tab." : "No country picked = every country."}</div>
              </div>
            </section>

            <div className="adm-form-actions">
              <div className="adm-form-status">{msg ? <span className={`admin-form-msg ${msg.bad ? "error" : "success"}`}>{msg.text}</span> : dirty ? <span className="text-muted" style={{ fontSize: 12.5 }}>You have changes that aren&apos;t saved yet.</span> : null}</div>
              <button type="button" className="btn btn-secondary" disabled={!dirty || busy} onClick={() => (setR(JSON.parse(saved) as Refer), flash("Changes discarded"))}>
                Discard changes
              </button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={!dirty || busy}
                onClick={() =>
                  start(async () => {
                    if (r.enabled && r.url && check !== null && check !== "wait" && !check.ok) return flash("Fix the landing page link before saving.", true);
                    const res = await saveCreatorRefer(r);
                    if (res.ok) {
                      setSaved(JSON.stringify(r));
                      flash(res.message);
                      router.refresh();
                    } else flash(res.error, true);
                  })
                }
              >
                {busy ? "Saving…" : "Save Refer & Earn"}
              </button>
            </div>
          </div>

          <aside className="re-pv">
            <div className="re-pv-head">
              <span>Live preview · what a creator sees</span>
              <div className="pill-tabs">
                <button type="button" className={`pill-tab${device === "phone" ? " active" : ""}`} onClick={() => setDevice("phone")}>
                  Phone
                </button>
                <button type="button" className={`pill-tab${device === "desk" ? " active" : ""}`} onClick={() => setDevice("desk")}>
                  Desktop
                </button>
              </div>
            </div>
            <div className="re-stage">
              <div className={device === "phone" ? "re-phone" : "re-desk"}>
                <div>{preview}</div>
              </div>
            </div>
          </aside>
        </div>
      ) : (
        <ReferResultsView results={results} reward={r} onGiven={(m, bad) => (flash(m, bad), router.refresh())} />
      )}
    </div>
  );
}

function ReferResultsView({ results, reward, onGiven }: { results: ReferResults; reward: Refer; onGiven: (m: string, bad?: boolean) => void }) {
  const [busy, start] = useTransition();
  if (!results.migrated) {
    return (
      <div className="adm-form-card">
        <section className="adm-form-section">
          <div className="adm-form-section-head">
            <h4>Results aren&apos;t on yet</h4>
            <p>Run migration 0090_creator_referrals.sql in Supabase. Then clicks and friends who join are counted here.</p>
          </div>
        </section>
      </div>
    );
  }
  const F: [string, number][] = [
    ["Creators with a link", results.creatorsWithLink],
    ["Link opened (30 days)", results.clicks30],
    ["Friends joined (30 days)", results.joined30],
  ];
  const maxW = Math.max(1, ...results.weekly);
  return (
    <div style={{ display: "grid", gap: 16 }}>
      <div className="re-kpis">
        {(
          [
            ["Creators with a link", results.creatorsWithLink, "Opened their Refer & Earn page"],
            ["Link opened", results.clicks30, "Last 30 days"],
            ["Friends joined", results.joined30, "Last 30 days"],
            ["Rewards given", results.rewarded, `${rewardLabel(reward.reward_type, reward.reward_value)} each`],
          ] as [string, number, string][]
        ).map(([l, v, s]) => (
          <div className="metric-card" key={l}>
            <div className="m-top">
              <div className="m-title">
                <span className="m-label">{l}</span>
              </div>
            </div>
            <div className="m-row">
              <div className="m-value">{v.toLocaleString("en-US")}</div>
            </div>
            <div className="text-muted" style={{ fontSize: 12 }}>
              {s}
            </div>
          </div>
        ))}
      </div>
      <div className="re-split">
        <div className="adm-form-card">
          <section className="adm-form-section">
            <div className="adm-form-section-head">
              <h4>From link to friend</h4>
              <p>How many move on at each step</p>
            </div>
            <div className="re-funnel">
              {F.map(([l, n], i) => (
                <div className="re-fs" key={l}>
                  <span>{l}</span>
                  <span className="b">
                    <i style={{ width: `${Math.max(8, (n / Math.max(1, F[0][1], F[1][1])) * 100)}%` }}>{n}</i>
                  </span>
                  <em>{i && F[i - 1][1] ? `${Math.round((n / F[i - 1][1]) * 100)}%` : ""}</em>
                </div>
              ))}
            </div>
          </section>
        </div>
        <div className="adm-form-card">
          <section className="adm-form-section">
            <div className="adm-form-section-head">
              <h4>Friends joined per week</h4>
              <p>Last 8 weeks</p>
            </div>
            <div className="re-bars">
              {results.weekly.map((v, i) => (
                <div key={i} className={i === results.weekly.length - 1 ? "last" : ""}>
                  <em>{v}</em>
                  <i style={{ height: `${(v / maxW) * 110}px` }} />
                  <small>{i === results.weekly.length - 1 ? "This wk" : `W${i + 1}`}</small>
                </div>
              ))}
            </div>
          </section>
        </div>
      </div>
      <div className="re-split">
        <div className="adm-form-card">
          <section className="adm-form-section">
            <div className="adm-form-section-head">
              <h4>Top referrers</h4>
              <p>Creators who brought the most friends</p>
            </div>
            {results.top.length === 0 ? (
              <p className="text-muted" style={{ margin: 0, fontSize: 13 }}>
                Nobody has shared a link yet.
              </p>
            ) : (
              <div style={{ display: "grid", gap: 8 }}>
                {results.top.map((t, i) => (
                  <div key={t.id} style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: "4px 10px", minWidth: 0, fontSize: 13 }}>
                    <span className="badge badge-gold">{i + 1}</span>
                    <span style={{ flex: "1 1 160px", minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      <b>{t.name}</b> {t.code && <span className="text-muted">· {t.code}</span>}
                    </span>
                    <span className="text-muted" style={{ whiteSpace: "nowrap" }}>
                      {t.clicks} opened · <b>{t.joined} joined</b>
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
          {results.pending.length > 0 && (
            <section className="adm-form-section">
              <div className="adm-form-section-head">
                <h4>Rewards to give</h4>
                <p>Money and free days aren&apos;t added by themselves: give them, then mark them here.</p>
              </div>
              <div style={{ display: "grid", gap: 8 }}>
                {results.pending.map((p) => (
                  <div key={p.id} style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", fontSize: 13 }}>
                    <span style={{ flex: 1, minWidth: 180 }}>
                      <b>{p.referrer}</b> · {p.reward} <span className="text-muted">(brought {p.friend})</span>
                    </span>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      disabled={busy}
                      onClick={() =>
                        start(async () => {
                          const res = await markReferralGiven(p.id);
                          onGiven(res.ok ? res.message : res.error, !res.ok);
                        })
                      }
                    >
                      <Icon name="check" size={13} /> Mark as given
                    </button>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
        <div className="adm-form-card">
          <section className="adm-form-section">
            <div className="adm-form-section-head">
              <h4>Latest</h4>
              <p>What happened with the links</p>
            </div>
            {results.latest.length === 0 ? (
              <p className="text-muted" style={{ margin: 0, fontSize: 13 }}>
                Nothing yet.
              </p>
            ) : (
              <div style={{ display: "grid", gap: 8 }}>
                {results.latest.map((l, i) => (
                  <div key={i} style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 12.5 }}>
                    <span style={{ width: 8, height: 8, flex: "none", borderRadius: "50%", background: l.kind === "click" ? "var(--color-muted)" : l.kind === "reward" ? "#d9a856" : "var(--color-success)" }} />
                    <span style={{ flex: 1, minWidth: 0 }}>{l.text}</span>
                    <span className="text-muted" style={{ whiteSpace: "nowrap" }}>
                      {new Date(l.at).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
