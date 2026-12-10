"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import QRCode from "qrcode";
import { Icon } from "@/components/icons/Icon";
import { Modal } from "@/components/ui/Modal";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { CopyLinkButton } from "@/components/ui/CopyLinkButton";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { deleteWifiOutlet, saveWifiOutlet, type OutletInput } from "@/lib/actions/wifi";
import { ROUTERS, portalPath, wifiQrText, type WifiOutlet } from "@/lib/wifi/types";
import { useFlash } from "@/components/wifi/useFlash";
import { WifiRouterWizard } from "@/components/wifi/WifiRouterWizard";
import { WifiPosterDesigner } from "@/components/wifi/WifiPosterDesigner";
import { POSTER_SIZES, POSTER_TPLS, QUIET_HOURS, SETUP_STEPS, agoText, outletState, type OutletHealth } from "@/lib/wifi/upgrades";

const STATE_LABEL = { ok: "Connected", warn: "No recent logins", new: "Not set up yet", paused: "Paused" } as const;
const STATE_BADGE = { ok: "badge-success", warn: "badge-warning", new: "badge-neutral", paused: "badge-neutral" } as const;

function useQr(text: string, size: number) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    QRCode.toDataURL(text, { width: size, margin: 1, errorCorrectionLevel: "M", color: { dark: "#111111", light: "#ffffff" } }).then(
      (url) => live && setSrc(url),
      () => live && setSrc(null),
    );
    return () => {
      live = false;
    };
  }, [text, size]);
  return src;
}

function MiniQr({ outlet }: { outlet: WifiOutlet }) {
  const src = useQr(wifiQrText(outlet), 160);
  return (
    <span className="wf-mq">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {src ? <img src={src} alt={`WiFi QR for ${outlet.name}`} /> : null}
    </span>
  );
}

export function WifiOutlets({
  outlets,
  stats,
  health,
  now,
  garden,
  initialSetup,
  brandName,
  portalBase,
  sessionHours,
  canEdit,
}: {
  outlets: WifiOutlet[];
  stats: Record<string, { today: number; guests: number; online: number }>;
  health: Record<string, OutletHealth>;
  now: number;
  /** Addresses the router must allow before login. */
  garden: string;
  /** Opens the router setup for this store (from a dashboard tip). */
  initialSetup?: string;
  brandName: string;
  portalBase: string;
  sessionHours: number;
  canEdit: boolean;
}) {
  const router = useRouter();
  const [flash, flashEl] = useFlash();
  const [confirm, confirmEl] = useConfirm();
  const [editing, setEditing] = useState<WifiOutlet | "new" | null>(null);
  const [poster, setPoster] = useState<WifiOutlet | null>(null);
  const [wizard, setWizard] = useState<WifiOutlet | null>(() => outlets.find((o) => o.id === initialSetup) ?? null);
  const [designer, setDesigner] = useState<WifiOutlet | null>(null);
  const [busy, start] = useTransition();

  const toggle = (o: WifiOutlet) =>
    start(async () => {
      const r = await saveWifiOutlet({ id: o.id, name: o.name, city: o.city ?? "", ssid: o.ssid, wifi_password: o.wifi_password ?? "", router: o.router, active: !o.active });
      if (r.ok) {
        flash(o.active ? `${o.name}'s login page is paused` : `${o.name}'s login page is on`);
        router.refresh();
      } else flash(r.error, "bad");
    });

  return (
    <>
      <div className="wf-ogrid">
        {outlets.map((o) => {
          const h = health[o.id];
          const st = outletState(o, h, now);
          const quietFor = h?.last_at ? Math.round((now - new Date(h.last_at).getTime()) / 3600000) : 0;
          return (
          <div className={`card wf-oc${o.active ? "" : " paused"}`} key={o.id}>
            <div className="wf-oc-h">
              <span className="wf-tile">
                <Icon name="building" size={17} />
              </span>
              <div>
                <b>{o.name}</b>
                <small>
                  {[o.city, o.router].filter(Boolean).join(" · ")}
                </small>
              </div>
              <span className={`badge ${STATE_BADGE[st]}`}>{st === "warn" ? `No logins for ${quietFor} h` : STATE_LABEL[st]}</span>
            </div>
            <div className="wf-health">
              <div>
                <span>Last guest login</span>
                <b className={st === "warn" ? "wf-warnline" : ""}>{agoText(h?.last_at ?? null, now)}</b>
              </div>
              <div>
                <span>Router setup</span>
                <b>
                  {o.setup_steps ?? 0}/{SETUP_STEPS} steps
                </b>
              </div>
              <div className="wf-prog">
                <i style={{ width: `${((o.setup_steps ?? 0) / SETUP_STEPS) * 100}%` }} />
              </div>
              {st === "warn" && (
                <div className="wf-warnline">
                  <Icon name="warning" size={13} /> No guest has logged in here for over {QUIET_HOURS} hours. Guests may not be reaching the login page. Run the router check.
                </div>
              )}
            </div>
            <div className="wf-ostats three">
              <div>
                <b>{stats[o.id]?.online ?? 0}</b>
                <small>Online now</small>
              </div>
              <div>
                <b>{stats[o.id]?.today ?? 0}</b>
                <small>Visits today</small>
              </div>
              <div>
                <b>{stats[o.id]?.guests ?? 0}</b>
                <small>Guests</small>
              </div>
            </div>
            <div className="wf-oqr">
              <MiniQr outlet={o} />
              <dl>
                <dt>Store code</dt>
                <dd className="wf-code">{o.code}</dd>
                <dt>WiFi name</dt>
                <dd>
                  {o.ssid}
                  {o.wifi_password ? (
                    <span className="wf-lock" title="Has a password">
                      <Icon name="lock" size={11} />
                    </span>
                  ) : null}
                </dd>
              </dl>
            </div>
            <div className="wf-oacts">
              <button type="button" className={`btn btn-sm ${st === "ok" || st === "paused" ? "btn-secondary" : "btn-primary"}`} onClick={() => setWizard(o)}>
                <Icon name="wifi" size={14} /> {st === "new" ? "Set up router" : st === "warn" ? "Check router" : "Router setup"}
              </button>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setDesigner(o)}>
                <Icon name="image" size={14} /> {o.poster ? "Edit poster" : "Design poster"}
              </button>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setPoster(o)}>
                <Icon name="qr" size={14} /> QR &amp; link
              </button>
              {canEdit && (
                <>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => setEditing(o)}>
                    <Icon name="edit" size={14} /> Edit
                  </button>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={o.active}
                    aria-label={o.active ? `Pause ${o.name}'s login page` : `Turn on ${o.name}'s login page`}
                    title={o.active ? "Pause this store's login page" : "Turn this store's login page on"}
                    className={`wf-switch${o.active ? " on" : ""}`}
                    disabled={busy}
                    onClick={() => toggle(o)}
                  />
                </>
              )}
            </div>
            {o.poster && (
              <span className="wf-saved-design">
                Saved poster: {POSTER_SIZES[o.poster.size].label} · {POSTER_TPLS[o.poster.tpl].label}
                {o.poster.arabic ? " · with Arabic" : ""}
              </span>
            )}
          </div>
          );
        })}
        {canEdit && (
          <button type="button" className="card wf-oc wf-oc-add" onClick={() => setEditing("new")}>
            <span className="wf-tile">
              <Icon name="plus" size={18} />
            </span>
            Add a store
          </button>
        )}
      </div>

      <OutletModal
        key={editing === "new" ? "new" : editing?.id ?? "none"}
        outlet={editing}
        onClose={() => setEditing(null)}
        onDelete={async (o) => {
          if (
            await confirm({
              title: `Remove ${o.name}?`,
              message: "Its QR poster and login page stop working. Its visits stay in your numbers.",
              confirmLabel: "Remove store",
              tone: "danger",
              icon: "trash",
            })
          ) {
            const r = await deleteWifiOutlet(o.id);
            if (r.ok) {
              setEditing(null);
              flash(r.message ?? "Removed");
              router.refresh();
            } else flash(r.error, "bad");
          }
        }}
        onSaved={(m) => {
          setEditing(null);
          flash(m);
          router.refresh();
        }}
      />
      {wizard && (
        <WifiRouterWizard
          outlet={wizard}
          link={`${portalBase}${portalPath(wizard.code)}`}
          garden={garden}
          canEdit={canEdit}
          onClose={() => setWizard(null)}
          onSaved={(m) => {
            setWizard(null);
            flash(m);
            router.refresh();
          }}
        />
      )}
      {designer && (
        <WifiPosterDesigner
          outlet={designer}
          brandName={brandName}
          canEdit={canEdit}
          onClose={() => setDesigner(null)}
          onSaved={(m) => {
            setDesigner(null);
            flash(m);
            router.refresh();
          }}
        />
      )}
      {poster && <PosterModal outlet={poster} brandName={brandName} portalBase={portalBase} sessionHours={sessionHours} onClose={() => setPoster(null)} />}
      {flashEl}
      {confirmEl}
    </>
  );
}

function OutletModal({ outlet, onClose, onSaved, onDelete }: { outlet: WifiOutlet | "new" | null; onClose: () => void; onSaved: (msg: string) => void; onDelete: (o: WifiOutlet) => void }) {
  const o = outlet && outlet !== "new" ? outlet : null;
  const [form, setForm] = useState<OutletInput>({ name: o?.name ?? "", city: o?.city ?? "", ssid: o?.ssid ?? "", wifi_password: o?.wifi_password ?? "", router: o?.router ?? ROUTERS[0] });
  const [error, setError] = useState("");
  const [busy, start] = useTransition();
  const set = (k: keyof OutletInput, v: string) => setForm((f) => ({ ...f, [k]: v }));

  return (
    <Modal open={!!outlet} onClose={onClose} title={o ? `Edit ${o.name}` : "Add a store"}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          start(async () => {
            const r = await saveWifiOutlet({ ...form, id: o?.id });
            if (r.ok) onSaved(r.message ?? "Saved");
            else setError(r.error);
          });
        }}
      >
        <div className="field">
          <label htmlFor="wfo_store">Store name</label>
          <input id="wfo_store" type="text" value={form.name} onChange={(e) => set("name", e.target.value)} maxLength={80} placeholder="e.g. Marina Walk" autoFocus />
        </div>
        <div className="wf-two">
          <div className="field">
            <label htmlFor="wfo_city">City</label>
            <input id="wfo_city" type="text" value={form.city} onChange={(e) => set("city", e.target.value)} maxLength={60} placeholder="e.g. Dubai" />
          </div>
          <div className="field">
            <label>Router</label>
            <CustomSelect value={form.router} onChange={(v) => set("router", v)} options={ROUTERS.map((r) => ({ value: r, label: r }))} ariaLabel="Router" />
          </div>
        </div>
        <div className="wf-two">
          <div className="field">
            <label htmlFor="wfo_ssid">WiFi name</label>
            <input id="wfo_ssid" type="text" value={form.ssid} onChange={(e) => set("ssid", e.target.value)} maxLength={32} placeholder="e.g. BrewCo Marina WiFi" />
          </div>
          <div className="field">
            <label htmlFor="wfo_pass">
              WiFi password <span className="text-muted">(optional)</span>
            </label>
            <input id="wfo_pass" type="text" value={form.wifi_password} onChange={(e) => set("wifi_password", e.target.value)} maxLength={63} placeholder="Empty for open WiFi" autoComplete="off" />
          </div>
        </div>
        <p className="wf-note">
          Each store needs its own WiFi name, so every store&apos;s QR is different and you always know which store a guest is in.
          {o ? (
            <>
              {" "}
              Store code: <b className="wf-code">{o.code}</b>
            </>
          ) : (
            " A store code is made for you."
          )}
        </p>
        {error && <div className="form-err mb-12">{error}</div>}
        <div className="wf-modal-acts">
          {o && (
            <button type="button" className="btn btn-outline-danger wf-left" onClick={() => onDelete(o)}>
              <Icon name="trash" size={14} /> Remove
            </button>
          )}
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {busy ? "Saving…" : o ? "Save" : "Add store"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

function PosterModal({ outlet, brandName, portalBase, sessionHours, onClose }: { outlet: WifiOutlet; brandName: string; portalBase: string; sessionHours: number; onClose: () => void }) {
  const qr = useQr(wifiQrText(outlet), 720);
  const link = `${portalBase}${portalPath(outlet.code)}`;

  const print = () => {
    if (!qr) return;
    const w = window.open("", "_blank");
    if (!w) return;
    const esc = (s: string) => s.replace(/[&<>"]/g, (m) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[m]!);
    w.document.write(`<!doctype html><title>WiFi QR · ${esc(outlet.name)}</title><style>
      @page{size:A5;margin:0}body{margin:0;display:grid;place-items:center;min-height:100vh;font-family:Arial,Helvetica,sans-serif;background:#fff}
      .p{display:grid;justify-items:center;gap:12px;width:360px;padding:40px 36px;border-radius:20px;background:#111;color:#fff;text-align:center;-webkit-print-color-adjust:exact;print-color-adjust:exact}
      h1{margin:0;color:#d9a856;font-size:34px}p{margin:0;color:#ccc;font-size:15px}img{width:240px;height:240px;padding:14px;border-radius:14px;background:#fff}
      .s{font-size:16px;color:#fff;font-weight:700}.c{padding:4px 14px;border:1px solid rgba(217,168,86,.5);border-radius:999px;color:#d9a856;font-family:monospace;letter-spacing:.12em}
    </style><div class="p"><h1>Free WiFi</h1><p>Scan with your phone camera to connect</p><img src="${qr}" alt=""><div class="s">${esc(brandName)} · ${esc(outlet.name)}</div><p>WiFi: ${esc(outlet.ssid)}</p><span class="c">${esc(outlet.code)}</span></div><script>window.onload=()=>setTimeout(()=>print(),200)<\/script>`);
    w.document.close();
  };

  return (
    <Modal open onClose={onClose} title={`QR poster · ${outlet.name}`}>
      <div className="wf-poster">
        <b>Free WiFi</b>
        <small>Scan with your phone camera to connect</small>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <span className="wf-poster-qr">{qr ? <img src={qr} alt={`WiFi QR for ${outlet.name}`} /> : null}</span>
        <small>
          {brandName} · {outlet.name}
        </small>
        <span className="wf-poster-code">{outlet.code}</span>
      </div>
      <dl className="wf-kv mb-12">
        <dt>WiFi name</dt>
        <dd>{outlet.ssid}</dd>
        <dt>Password</dt>
        <dd>{outlet.wifi_password ? "Inside the QR, guests don't type it" : "None (open WiFi)"}</dd>
        <dt>Guests stay online</dt>
        <dd>{sessionHours === 24 ? "All day" : `${sessionHours} hour${sessionHours === 1 ? "" : "s"}`}</dd>
      </dl>
      <div className="field">
        <label>Login page link for this store&apos;s router</label>
        <div className="wf-linkrow">
          <code>{link}</code>
          <CopyLinkButton path={link} label="Copy" />
        </div>
        <div className="hint">
          Put this link in the {outlet.router} &quot;external portal&quot; setting at {outlet.name}. Guests who join the WiFi here see your login form, and their visit is saved under this store.
        </div>
      </div>
      {!outlet.active && <div className="alert-banner mb-12">This store&apos;s login page is paused. Turn it on before you put the poster up.</div>}
      <div className="wf-modal-acts">
        <a className="btn btn-secondary wf-left" href={portalPath(outlet.code)} target="_blank" rel="noopener noreferrer">
          <Icon name="external" size={14} /> Open login page
        </a>
        {qr && (
          <a className="btn btn-secondary" href={qr} download={`wifi-qr-${outlet.code}.png`}>
            <Icon name="download" size={14} /> Download QR
          </a>
        )}
        <button type="button" className="btn btn-primary" onClick={print} disabled={!qr}>
          <Icon name="print" size={14} /> Print poster
        </button>
      </div>
    </Modal>
  );
}
