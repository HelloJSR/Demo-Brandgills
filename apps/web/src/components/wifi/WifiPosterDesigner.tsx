"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import QRCode from "qrcode";
import { Icon } from "@/components/icons/Icon";
import { Modal } from "@/components/ui/Modal";
import { saveWifiOutletPoster } from "@/lib/actions/wifi";
import { wifiQrText, type WifiOutlet } from "@/lib/wifi/types";
import { DEFAULT_POSTER, POSTER_SIZES, POSTER_TPLS, posterSvg, type PosterDesign, type PosterSize, type PosterTpl } from "@/lib/wifi/upgrades";

const svgUrl = (svg: string) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;

/** Poster designer for one store: size, design and text; save, download as PNG, or print. */
export function WifiPosterDesigner({
  outlet,
  brandName,
  canEdit,
  onClose,
  onSaved,
}: {
  outlet: WifiOutlet;
  brandName: string;
  canEdit: boolean;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const [d, setD] = useState<PosterDesign>(outlet.poster ?? DEFAULT_POSTER);
  const [qr, setQr] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [busy, start] = useTransition();
  const set = <K extends keyof PosterDesign>(k: K, v: PosterDesign[K]) => setD((p) => ({ ...p, [k]: v }));

  useEffect(() => {
    let live = true;
    QRCode.toDataURL(wifiQrText(outlet), { width: 720, margin: 1, errorCorrectionLevel: "M", color: { dark: "#111111", light: "#ffffff" } }).then(
      (u) => live && setQr(u),
      () => live && setQr(null),
    );
    return () => {
      live = false;
    };
  }, [outlet]);

  const svg = useMemo(() => posterSvg(d, { brand: brandName, ssid: outlet.ssid, code: outlet.code, qr }), [d, brandName, outlet.ssid, outlet.code, qr]);
  const { w, h } = POSTER_SIZES[d.size];

  // Print quality: the same drawing, 3× bigger.
  const png = async () => {
    const img = new Image();
    img.src = svgUrl(svg);
    await img.decode();
    const sc = 3;
    const c = document.createElement("canvas");
    c.width = w * sc;
    c.height = h * sc;
    c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
    const a = document.createElement("a");
    a.href = c.toDataURL("image/png");
    a.download = `wifi-poster-${outlet.code}-${d.size}.png`;
    a.click();
  };
  const print = () => {
    const win = window.open("", "_blank");
    if (!win) return;
    const page = d.size === "a4" ? "A4" : d.size === "a5" ? "A5" : "auto";
    win.document.write(
      `<!doctype html><title>WiFi poster · ${outlet.code}</title><style>@page{size:${page};margin:0}html,body{margin:0;height:100%}body{display:grid;place-items:center;background:#fff}img{width:${d.size === "a4" || d.size === "a5" ? "100vw" : "70vw"};max-height:100vh;object-fit:contain}</style><img src="${svgUrl(svg)}" alt=""><script>window.onload=()=>setTimeout(()=>print(),300)<\/script>`,
    );
    win.document.close();
  };

  return (
    <Modal open onClose={onClose} title={`Poster designer · ${outlet.name}`} wide>
      <div className="wf-designer">
        <div className="wf-ctrls">
          <div className="wf-ctrl">
            <span className="wf-ctrl-t">Size</span>
            <div className="wf-opts">
              {(Object.keys(POSTER_SIZES) as PosterSize[]).map((k) => (
                <button type="button" key={k} className={`wf-opt${d.size === k ? " on" : ""}`} onClick={() => set("size", k)}>
                  <b>{POSTER_SIZES[k].label}</b>
                  <small>{POSTER_SIZES[k].sub}</small>
                </button>
              ))}
            </div>
          </div>
          <div className="wf-ctrl">
            <span className="wf-ctrl-t">Design</span>
            <div className="wf-tpls">
              {(Object.keys(POSTER_TPLS) as PosterTpl[]).map((k) => (
                <button type="button" key={k} className={`wf-tpl${d.tpl === k ? " on" : ""}`} onClick={() => set("tpl", k)}>
                  <i style={{ background: POSTER_TPLS[k].swatch }} />
                  {POSTER_TPLS[k].label}
                </button>
              ))}
            </div>
          </div>
          <div className="field">
            <label htmlFor="wfp_head">Headline</label>
            <input id="wfp_head" type="text" value={d.head} maxLength={28} onChange={(e) => set("head", e.target.value)} />
          </div>
          {(
            [
              ["arabic", "Arabic line (واي فاي مجاني)"],
              ["logo", "Brand logo"],
              ["ssid", "WiFi name"],
              ["steps", '"Scan · Join · Enjoy" steps'],
            ] as [keyof PosterDesign, string][]
          ).map(([k, label]) => (
            <label className="wf-dup" key={k}>
              <span>{label}</span>
              <button type="button" role="switch" aria-checked={!!d[k]} className={`wf-switch${d[k] ? " on" : ""}`} onClick={() => set(k, !d[k] as never)} />
            </label>
          ))}
        </div>
        <div className="wf-stage">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={svgUrl(svg)} alt={`Poster preview for ${outlet.name}`} style={{ aspectRatio: `${w} / ${h}`, width: d.size === "tent" ? "100%" : d.size === "sticker" ? "78%" : "72%" }} />
        </div>
      </div>
      {error && <div className="form-err mt-8">{error}</div>}
      <div className="wf-modal-acts">
        <span className="wf-note wf-left wf-mid">
          Each store&apos;s QR is different. This one is only for {outlet.name} ({outlet.code}).
        </span>
        {canEdit && (
          <button
            type="button"
            className="btn btn-secondary"
            disabled={busy}
            onClick={() =>
              start(async () => {
                setError("");
                const r = await saveWifiOutletPoster(outlet.id, d);
                if (r.ok) onSaved(r.message ?? "Saved");
                else setError(r.error);
              })
            }
          >
            <Icon name="check" size={14} /> Save design
          </button>
        )}
        <button type="button" className="btn btn-secondary" disabled={!qr} onClick={() => void png()}>
          <Icon name="download" size={14} /> Download PNG
        </button>
        <button type="button" className="btn btn-primary" disabled={!qr} onClick={print}>
          <Icon name="print" size={14} /> Print / Save PDF
        </button>
      </div>
    </Modal>
  );
}
