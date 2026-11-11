"use client";

import { useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { createPortal } from "react-dom";
import { Icon } from "@/components/icons/Icon";
import { Modal } from "@/components/ui/Modal";
import { CAMPAIGN_BANNER, BANNER_MAX_UPLOAD_MB } from "@/lib/campaign-banner";

// Campaign banner: the brand uploads any photo; a crop window opens at once,
// already fitted to the 2:1 banner frame, with how it looks on a desktop,
// tablet and phone. Saving draws the chosen area at 1200 × 600 and puts that
// file into the form, so the banner always fits every screen.

const ACCEPT = ["image/png", "image/jpeg", "image/webp"];

interface Source {
  url: string;
  width: number;
  height: number;
  img: HTMLImageElement;
}

/** The visible area of the photo (in photo pixels) for a zoom level, keeping the 2:1 frame. */
function viewSize(src: Source, zoom: number) {
  const wide = src.width / src.height > 2;
  const viewH = (wide ? src.height : src.width / 2) / zoom;
  return { viewW: viewH * 2, viewH };
}
const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

export function BannerCropField({
  name,
  label,
  currentUrl,
  removeName,
  onPreviewChange,
}: {
  name: string;
  label: string;
  currentUrl?: string | null;
  removeName?: string;
  onPreviewChange?: (url: string | null) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const croppedRef = useRef<File | null>(null);
  const dragRef = useRef<{ x: number; y: number; cx: number; cy: number } | null>(null);
  const [preview, setPreviewState] = useState<string | null>(currentUrl ?? null);
  const [remove, setRemove] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [source, setSource] = useState<Source | null>(null);
  const [cropOpen, setCropOpen] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [center, setCenter] = useState({ x: 0, y: 0 });
  const [saving, setSaving] = useState(false);
  const hasImage = !!preview && !remove;

  function setPreview(url: string | null) {
    setPreviewState(url);
    onPreviewChange?.(url);
  }

  /** Put a file (or nothing) back into the real file input the form submits. */
  function putFile(file: File | null) {
    const input = inputRef.current;
    if (!input) return;
    if (!file) {
      input.value = "";
      return;
    }
    const dt = new DataTransfer();
    dt.items.add(file);
    input.files = dt.files;
  }

  function openCrop(src: Source) {
    setSource(src);
    setZoom(1);
    setCenter({ x: src.width / 2, y: src.height / 2 });
    setCropOpen(true);
  }

  function onPick(file: File | undefined) {
    if (!file) return;
    setNote(null);
    if (!ACCEPT.includes(file.type)) {
      putFile(croppedRef.current);
      setError("Upload a PNG, JPG or WebP image.");
      return;
    }
    if (file.size > BANNER_MAX_UPLOAD_MB * 1024 * 1024) {
      putFile(croppedRef.current);
      setError(`This image is ${(file.size / 1024 / 1024).toFixed(1)} MB. Upload one up to ${BANNER_MAX_UPLOAD_MB} MB.`);
      return;
    }
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      setError(null);
      if (img.naturalWidth < CAMPAIGN_BANNER.width / 2) setNote("This photo is quite small, so the banner may look soft on big screens.");
      openCrop({ url, width: img.naturalWidth, height: img.naturalHeight, img });
    };
    img.onerror = () => {
      putFile(croppedRef.current);
      setError("That file couldn't be read as an image. Try a PNG, JPG or WebP.");
    };
    img.src = url;
  }

  function cancelCrop() {
    setCropOpen(false);
    // The raw photo never stays in the form: back to the last cropped banner, or nothing.
    putFile(croppedRef.current);
  }

  function saveCrop() {
    if (!source) return;
    setSaving(true);
    const { viewW, viewH } = viewSize(source, zoom);
    const canvas = document.createElement("canvas");
    canvas.width = CAMPAIGN_BANNER.width;
    canvas.height = CAMPAIGN_BANNER.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      setSaving(false);
      setError("Your browser couldn't crop this image. Try another browser.");
      return;
    }
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(source.img, center.x - viewW / 2, center.y - viewH / 2, viewW, viewH, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(
      (blob) => {
        setSaving(false);
        if (!blob) {
          setError("Couldn't save the banner. Try again.");
          return;
        }
        const file = new File([blob], "campaign-banner.jpg", { type: "image/jpeg" });
        croppedRef.current = file;
        putFile(file);
        setRemove(false);
        setPreview(URL.createObjectURL(blob));
        setCropOpen(false);
      },
      "image/jpeg",
      0.9,
    );
  }

  // Dragging the photo inside the frame.
  function onPointerDown(e: ReactPointerEvent<HTMLDivElement>) {
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = { x: e.clientX, y: e.clientY, cx: center.x, cy: center.y };
  }
  function onPointerMove(e: ReactPointerEvent<HTMLDivElement>) {
    const start = dragRef.current;
    if (!start || !source) return;
    const { viewW, viewH } = viewSize(source, zoom);
    const perPx = viewW / e.currentTarget.getBoundingClientRect().width;
    setCenter({
      x: clamp(start.cx - (e.clientX - start.x) * perPx, viewW / 2, source.width - viewW / 2),
      y: clamp(start.cy - (e.clientY - start.y) * perPx, viewH / 2, source.height - viewH / 2),
    });
  }
  function onPointerUp() {
    dragRef.current = null;
  }
  function changeZoom(z: number) {
    if (!source) return;
    const { viewW, viewH } = viewSize(source, z);
    setZoom(z);
    setCenter((c) => ({ x: clamp(c.x, viewW / 2, source.width - viewW / 2), y: clamp(c.y, viewH / 2, source.height - viewH / 2) }));
  }

  // The photo placed inside a 2:1 frame (percentages, so every frame size shows the same crop).
  const imgStyle = (() => {
    if (!source) return undefined;
    const { viewW, viewH } = viewSize(source, zoom);
    return {
      width: `${(source.width / viewW) * 100}%`,
      left: `${(-(center.x - viewW / 2) / viewW) * 100}%`,
      top: `${(-(center.y - viewH / 2) / viewH) * 100}%`,
    };
  })();
  const framed = (cls: string) => (
    <div className={`bcrop-frame ${cls}`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {source && <img src={source.url} alt="" style={imgStyle} draggable={false} />}
    </div>
  );

  return (
    <div className="photo-upload-field">
      <span>{label}</span>
      <label htmlFor={name} className={`photo-dropzone cover-preview${hasImage ? " has-image" : ""}`} style={hasImage ? { backgroundImage: `url('${preview}')` } : undefined}>
        <span className="photo-dropzone-hint">
          <Icon name="upload" size={hasImage ? 16 : 18} />
          {hasImage ? "Change" : "Upload banner"}
        </span>
        <input
          ref={inputRef}
          id={name}
          name={name}
          type="file"
          accept={ACCEPT.join(",")}
          className="visually-hidden"
          onChange={(e) => onPick(e.currentTarget.files?.[0])}
        />
      </label>
      {hasImage && source && (
        <button type="button" className="btn btn-secondary btn-sm bcrop-recrop" onClick={() => setCropOpen(true)}>
          <Icon name="edit" size={12} /> Adjust crop
        </button>
      )}
      {error && (
        <div className="photo-field-error" role="alert">
          <Icon name="warning" size={13} /> {error}
        </div>
      )}
      {note && !error && <div className="hint">{note}</div>}
      <div className="hint">Any photo works: PNG, JPG or WebP up to {BANNER_MAX_UPLOAD_MB} MB. You crop it to fit right after uploading.</div>
      {removeName && currentUrl && (
        <label className="checkbox-row">
          <input
            type="checkbox"
            name={removeName}
            checked={remove}
            onChange={(e) => {
              setRemove(e.target.checked);
              setPreview(e.target.checked ? null : (currentUrl ?? null));
            }}
          />
          Remove current photo
        </label>
      )}

      {/* On the page itself: the form column is a size container, which would trap a fixed overlay. */}
      {cropOpen &&
        createPortal(
      <Modal open onClose={cancelCrop} title="Crop your banner" wide>
        <p className="text-sm text-muted bcrop-intro">Drag the photo to choose what shows, and zoom in if you like. The same banner is used on every screen.</p>
        <div
          className="bcrop-stage"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          role="application"
          aria-label="Drag to move the photo inside the banner"
        >
          {framed("stage")}
          <span className="bcrop-grid" aria-hidden="true" />
        </div>
        <label className="bcrop-zoom">
          <Icon name="zoomOut" size={14} />
          <input type="range" min={1} max={3} step={0.01} value={zoom} onChange={(e) => changeZoom(Number(e.target.value))} aria-label="Zoom" />
          <Icon name="zoomIn" size={14} />
        </label>
        <div className="bcrop-devices">
          <div>
            {framed("desktop")}
            <span>
              <Icon name="grid" size={11} /> Desktop
            </span>
          </div>
          <div>
            {framed("tablet")}
            <span>
              <Icon name="grid" size={11} /> Tablet
            </span>
          </div>
          <div>
            {framed("phone")}
            <span>
              <Icon name="phone" size={11} /> Phone
            </span>
          </div>
        </div>
        <div className="bcrop-actions">
          <button type="button" className="btn btn-secondary" onClick={cancelCrop}>
            Cancel
          </button>
          <button type="button" className="btn btn-gold" onClick={saveCrop} disabled={saving}>
            {saving ? "Saving…" : "Use this banner"}
          </button>
        </div>
      </Modal>,
          document.body,
        )}
    </div>
  );
}
