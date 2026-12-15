"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import QRCode from "qrcode";
import { Icon } from "@/components/icons/Icon";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { saveCardDesign, sendCardUpdate } from "@/lib/actions/loyalty";
import { CARD_COLORS, nextTier, stampsOn, tierOf, type CardDesign, type LoyaltyProgram, type Reward } from "@/lib/loyalty/types";
import { useFlash } from "@/components/wifi/useFlash";
import { FieldSuggest } from "@/components/ui/FieldSuggest";

const lum = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  return ((n >> 16) * 299 + ((n >> 8) & 255) * 587 + (n & 255) * 114) / 1000;
};

export function WalletDesigner({
  program,
  rewards,
  brandName,
  logoUrl,
  sample,
  holders,
  audiences,
  updates,
  canEdit,
}: {
  program: LoyaltyProgram;
  rewards: Reward[];
  brandName: string;
  logoUrl: string | null;
  sample: { name: string; mobile: string; points: number; lifetime: number; stamps: number; visits: number };
  holders: { apple: number; google: number; none: number };
  audiences: { value: string; label: string }[];
  updates: { id: string; title: string; body: string; audience: string; recipients: number; created_at: string }[];
  canEdit: boolean;
}) {
  const router = useRouter();
  const [flash, flashEl] = useFlash();
  const [card, setCard] = useState<CardDesign>(program.card);
  const [dirty, setDirty] = useState(false);
  const [qr, setQr] = useState<string | null>(null);
  const [title, setTitle] = useState("Double points this weekend");
  const [body, setBody] = useState(`Earn 2× points on every order Fri–Sun at ${brandName}.`);
  const [to, setTo] = useState("all");
  const [busy, start] = useTransition();
  const set = <K extends keyof CardDesign>(k: K, v: CardDesign[K]) => {
    setCard((c) => ({ ...c, [k]: v }));
    setDirty(true);
  };
  useEffect(() => {
    QRCode.toDataURL(`BG-MEMBER-${sample.mobile}`, { width: 220, margin: 0 }).then(setQr, () => setQr(null));
  }, [sample.mobile]);

  const t = tierOf(program, sample.lifetime), nt = nextTier(program, sample.lifetime);
  const next = rewards.filter((r) => r.active).sort((a, b) => a.points - b.points).find((r) => r.points > sample.points);
  const big: [string, string] = card.show === "points" ? [sample.points.toLocaleString("en-US"), "Points"] : card.show === "tier" ? [t.name, "Level"] : next ? [String(next.points - sample.points), `Points to ${next.name}`] : ["0", "Reward ready"];
  const fg = lum(card.color) > 150 ? "#18181b" : "#ffffff";
  const strip = card.strip === "gold" ? `linear-gradient(120deg, ${card.accent}55, ${card.accent}11 60%), ${card.color}` : card.strip === "plain" ? card.color : `radial-gradient(circle at 85% 30%, ${card.accent}88, transparent 55%), ${card.color}`;
  const logo = logoUrl ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={logoUrl} alt="" style={{ width: "100%", height: "100%", objectFit: "cover", borderRadius: "inherit" }} />
  ) : (
    brandName.slice(0, 2).toUpperCase()
  );
  const stampRow = stampsOn(program) && (
    <div className="wst">
      {Array.from({ length: program.stamps_need }, (_, i) => (
        <span key={i} className={i < sample.stamps ? "on" : ""} />
      ))}
    </div>
  );
  const total = holders.apple + holders.google + holders.none;

  return (
    <div className="ly-wallet">
      <div className="ly-stack">
        <div className="card wf-card">
          <div className="wf-card-h">
            <div>
              <h3>Card design</h3>
              <p>Saved changes reach every card on members&apos; phones by themselves</p>
            </div>
          </div>
          <div className="field">
            <label htmlFor="wd_t">Card name</label>
            <input id="wd_t" type="text" value={card.title} maxLength={28} disabled={!canEdit} onChange={(e) => set("title", e.target.value)} />
          </div>
          <div className="field">
            <label>Colours</label>
            <div className="ly-swatches">
              {CARD_COLORS.map(([bg, ac]) => (
                <button
                  type="button"
                  key={bg}
                  className={`ly-sw${card.color === bg ? " on" : ""}`}
                  style={{ background: `linear-gradient(135deg, ${bg} 55%, ${ac} 55%)` }}
                  aria-label={`Colour ${bg}`}
                  disabled={!canEdit}
                  onClick={() => {
                    setCard((c) => ({ ...c, color: bg, accent: ac }));
                    setDirty(true);
                  }}
                />
              ))}
              <input type="color" value={card.color} disabled={!canEdit} aria-label="Own colour" title="Own colour" onChange={(e) => set("color", e.target.value)} style={{ width: 34, height: 34, padding: 0, border: 0, background: "none" }} />
            </div>
          </div>
          <div className="field">
            <label>Big number on the card</label>
            <div className="pill-tabs">
              {(
                [
                  ["points", "Points"],
                  ["tier", "Level"],
                  ["next", "To next reward"],
                ] as [CardDesign["show"], string][]
              ).map(([k, l]) => (
                <button type="button" key={k} className={`pill-tab${card.show === k ? " active" : ""}`} disabled={!canEdit} onClick={() => set("show", k)}>
                  {l}
                </button>
              ))}
            </div>
          </div>
          <div className="field">
            <label>Background</label>
            <div className="pill-tabs">
              {(
                [
                  ["gold", "Soft shine"],
                  ["glow", "Glow"],
                  ["plain", "Plain"],
                ] as [CardDesign["strip"], string][]
              ).map(([k, l]) => (
                <button type="button" key={k} className={`pill-tab${card.strip === k ? " active" : ""}`} disabled={!canEdit} onClick={() => set("strip", k)}>
                  {l}
                </button>
              ))}
            </div>
          </div>
          {canEdit && (
            <button
              type="button"
              className="btn btn-primary"
              disabled={!dirty || busy}
              onClick={() =>
                start(async () => {
                  const r = await saveCardDesign(card);
                  if (r.ok) {
                    setDirty(false);
                    flash(r.message ?? "Saved");
                    router.refresh();
                  } else flash(r.error, "bad");
                })
              }
            >
              <Icon name="check" size={14} /> {dirty ? "Save card design" : "Card design saved"}
            </button>
          )}
        </div>

        <div className="card wf-card">
          <div className="wf-card-h">
            <div>
              <h3>Cards on phones</h3>
              <p>Members who saved the card</p>
            </div>
          </div>
          {(
            [
              ["Apple Wallet", holders.apple],
              ["Google Wallet", holders.google],
              ["Not saved yet", holders.none],
            ] as [string, number][]
          ).map(([l, n]) => (
            <div key={l} style={{ display: "grid", gap: 6 }}>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13 }}>
                <span>{l}</span>
                <b>{n}</b>
              </div>
              <div className="ly-meter">
                <i style={{ width: `${total ? (n / total) * 100 : 0}%` }} />
              </div>
            </div>
          ))}
        </div>

        <div className="card wf-card">
          <div className="wf-card-h">
            <div>
              <h3>Send a card update</h3>
              <p>Shows on the phone&apos;s lock screen, like an app notification</p>
            </div>
          </div>
          <div className="field">
            <label htmlFor="wd_nt">Title</label>
            <input id="wd_nt" type="text" value={title} maxLength={60} onChange={(e) => setTitle(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="wd_nb">Message</label>
            <textarea id="wd_nb" rows={3} value={body} maxLength={200} onChange={(e) => setBody(e.target.value)} />
            <FieldSuggest kind="loyalty_message" />
          </div>
          <div className="field">
            <label>Send to</label>
            <CustomSelect value={to} onChange={setTo} options={audiences} ariaLabel="Send to" />
          </div>
          {canEdit && (
            <button
              type="button"
              className="btn btn-primary"
              disabled={busy}
              onClick={() =>
                start(async () => {
                  const r = await sendCardUpdate({ title, body, audience: to });
                  if (r.ok) {
                    flash(r.message ?? "Sent");
                    router.refresh();
                  } else flash(r.error, "bad");
                })
              }
            >
              <Icon name="send" size={14} /> Send update
            </button>
          )}
          <p className="wf-note">Updates are saved now and reach phones once Apple and Google Wallet are connected for your brand.</p>
          {updates.length > 0 && (
            <div className="wf-list">
              {updates.map((u) => (
                <div className="wf-row" key={u.id}>
                  <span className="wf-tile">
                    <Icon name="bell" size={14} />
                  </span>
                  <span className="wf-row-main">
                    <b>{u.title}</b>
                    <small>
                      {new Date(u.created_at).toLocaleDateString("en-GB", { day: "numeric", month: "short" })} · {u.audience} · {u.recipients} cards
                    </small>
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="ly-phones">
        <div>
          <div className="ly-phone">
            <div className="lbl">Apple Wallet</div>
            <div className="ly-pass" style={{ background: card.color, color: fg }}>
              <div className="ph">
                <span className="lg" style={{ background: card.accent }}>
                  {logo}
                </span>
                <b>{card.title}</b>
                <span className="rt">
                  <small>Level</small>
                  <b>{t.name}</b>
                </span>
              </div>
              <div className="strip" style={{ background: strip }}>
                <div>
                  <small>{big[1]}</small>
                  <span className="big">{big[0]}</span>
                </div>
                <span style={{ fontSize: 22, color: card.accent }}>★</span>
              </div>
              {stampRow}
              <div className="fields">
                <div>
                  <small>Member</small>
                  <b>{sample.name.split(" ")[0]}</b>
                </div>
                <div>
                  <small>Visits</small>
                  <b>{sample.visits}</b>
                </div>
                <div>
                  <small>{nt ? `To ${nt.name}` : "Level"}</small>
                  <b>{nt ? nt.min - sample.lifetime : "Top"}</b>
                </div>
              </div>
              <div className="bc">
                <div className="q">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {qr && <img src={qr} alt="Member QR" />}
                </div>
                <small style={{ opacity: 0.8 }}>Show at the counter · {sample.mobile.slice(-4)}</small>
              </div>
            </div>
            <div className="ly-notif">
              <span className="lg" style={{ background: card.accent }}>
                {brandName.slice(0, 2).toUpperCase()}
              </span>
              <div>
                <b>{title || "Title"}</b>
                <small>{body || "Message"}</small>
              </div>
            </div>
          </div>
        </div>
        <div>
          <div className="ly-phone">
            <div className="lbl">Google Wallet</div>
            <div className="ly-pass" style={{ background: card.color, color: fg, borderRadius: 18 }}>
              <div className="ph">
                <span className="lg" style={{ background: card.accent, borderRadius: "50%" }}>
                  {logo}
                </span>
                <b>{brandName}</b>
              </div>
              <div style={{ padding: "0 14px 6px", fontSize: 20, fontWeight: 600 }}>{card.title}</div>
              <div className="fields">
                <div>
                  <small>{big[1]}</small>
                  <b>{big[0]}</b>
                </div>
                <div>
                  <small>Level</small>
                  <b>{t.name}</b>
                </div>
                <div>
                  <small>Member</small>
                  <b>{sample.name.split(" ")[0]}</b>
                </div>
              </div>
              {stampRow}
              <div className="bc" style={{ margin: "0 14px 14px", borderRadius: 14, background: "#fff", color: "#111" }}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {qr && <img src={qr} alt="Member QR" style={{ width: 110, height: 110 }} />}
                <small style={{ color: "#555", textTransform: "none", letterSpacing: 0 }}>Member {sample.mobile.slice(-4)}</small>
              </div>
            </div>
          </div>
        </div>
      </div>
      {flashEl}
    </div>
  );
}
