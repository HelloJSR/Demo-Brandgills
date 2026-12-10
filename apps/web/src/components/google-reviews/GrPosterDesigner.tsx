"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import QRCode from "qrcode";
import { Icon } from "@/components/icons/Icon";
import { Modal } from "@/components/ui/Modal";
import { GrSwitch } from "@/components/google-reviews/ui";
import { grSavePoster } from "@/lib/actions/google-reviews";
import { DEFAULT_POSTER, POSTER_SIZES, POSTER_TPLS, reviewPosterSvg, type GrLocation, type PosterDesign, type PosterSize, type PosterTpl } from "@/lib/google-reviews/types";

const svgUrl = (svg: string) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "location";

/** Review poster for one location: size, design and text; save, download as PNG, or print. */
export function GrPosterDesigner({ location, brand, link, canEdit, onClose, onSaved }: { location: GrLocation; brand: string; link: string; canEdit: boolean; onClose: () => void; onSaved: (m: string) => void }) {
  const [d, setD] = useState<PosterDesign>(location.poster ?? DEFAULT_POSTER);
  const [qr, setQr] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [busy, start] = useTransition();
  const set = <K extends keyof PosterDesign>(k: K, v: PosterDesign[K]) => setD((p) => ({ ...p, [k]: v }));

  useEffect(() => {
    let live = true;
    QRCode.toDataURL(link, { width: 720, margin: 1, errorCorrectionLevel: "M", color: { dark: "#111111", light: "#ffffff" } }).then(
      (u) => live && setQr(u),
      () => live && setQr(null),
    );
    return () => {
      live = false;
    };
  }, [link]);

  const svg = useMemo(() => reviewPosterSvg(d, { brand, location: location.title, qr }), [d, brand, location.title, qr]);
  const { w, h } = POSTER_SIZES[d.size];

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
    a.download = `review-poster-${slug(location.title)}-${d.size}.png`;
    a.click();
  };
  const print = () => {
    const win = window.open("", "_blank");
    if (!win) return;
    const page = d.size === "a4" ? "A4" : d.size === "a5" ? "A5" : "auto";
    win.document.write(
      `<!doctype html><title>Review poster</title><style>@page{size:${page};margin:0}html,body{margin:0;height:100%}body{display:grid;place-items:center;background:#fff}img{width:${d.size === "a4" || d.size === "a5" ? "100vw" : "70vw"};max-height:100vh;object-fit:contain}</style><img src="${svgUrl(svg)}" alt=""><script>window.onload=()=>setTimeout(()=>print(),300)<\/script>`,
    );
    win.document.close();
  };

  return (
    <Modal open onClose={onClose} title={`Review poster · ${location.title}`} wide>
      <div className="gr-designer">
        <div className="gr-ctrls">
          <span className="gr-ctrl-t">Size</span>
          <div className="gr-opts2">
            {(Object.keys(POSTER_SIZES) as PosterSize[]).map((k) => (
              <button type="button" key={k} className={`gr-tone${d.size === k ? " on" : ""}`} onClick={() => set("size", k)}>
                <b>{POSTER_SIZES[k].label}</b>
                <small>{POSTER_SIZES[k].sub}</small>
              </button>
            ))}
          </div>
          <span className="gr-ctrl-t">Design</span>
          <div className="gr-tpls">
            {(Object.keys(POSTER_TPLS) as PosterTpl[]).map((k) => (
              <button type="button" key={k} className={`gr-tpl${d.tpl === k ? " on" : ""}`} onClick={() => set("tpl", k)}>
                <i style={{ background: POSTER_TPLS[k].swatch }} />
                {POSTER_TPLS[k].label}
              </button>
            ))}
          </div>
          <div className="field">
            <label htmlFor="grp_head">Headline</label>
            <input id="grp_head" type="text" value={d.head} maxLength={26} onChange={(e) => set("head", e.target.value)} />
          </div>
          {d.size !== "sticker" && (
            <div className="field">
              <label htmlFor="grp_sub">Line under it</label>
              <input id="grp_sub" type="text" value={d.sub} maxLength={40} onChange={(e) => set("sub", e.target.value)} />
            </div>
          )}
          <label className="gr-toggle">
            <span>
              <b>Five stars</b>
            </span>
            <GrSwitch on={d.stars} label="Five stars" onChange={(v) => set("stars", v)} />
          </label>
          {d.size !== "sticker" && (
            <label className="gr-toggle">
              <span>
                <b>Google badge</b>
              </span>
              <GrSwitch on={d.google} label="Google badge" onChange={(v) => set("google", v)} />
            </label>
          )}
        </div>
        <div className="gr-stage">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={svgUrl(svg)} alt={`Poster preview for ${location.title}`} style={{ aspectRatio: `${w} / ${h}`, width: d.size === "tent" ? "100%" : d.size === "sticker" ? "78%" : "70%" }} />
        </div>
      </div>
      {error && <div className="form-err mt-8">{error}</div>}
      <div className="gr-modal-acts">
        <span className="gr-muted gr-left">The QR opens this location&apos;s review page.</span>
        {canEdit && (
          <button
            type="button"
            className="btn btn-secondary"
            disabled={busy}
            onClick={() =>
              start(async () => {
                setError("");
                const r = await grSavePoster(location.id, d);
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
