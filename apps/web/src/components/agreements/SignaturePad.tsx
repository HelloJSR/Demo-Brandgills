"use client";

import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { Icon } from "@/components/icons/Icon";

const CANVAS_W = 600;
const CANVAS_H = 180;

const UPLOAD_TYPES = ["image/png", "image/jpeg", "image/webp"];
const UPLOAD_MAX_BYTES = 3 * 1024 * 1024;

const SIGNATURE_STYLES = [
  { key: "elegant", label: "Elegant", cssVar: "--font-sig-elegant" },
  { key: "casual", label: "Casual", cssVar: "--font-sig-casual" },
  { key: "formal", label: "Formal", cssVar: "--font-sig-formal" },
  { key: "classic", label: "Classic", cssVar: "--font-sig-classic" },
  { key: "bold", label: "Bold", cssVar: "--font-sig-bold" },
  { key: "playful", label: "Playful", cssVar: "--font-sig-playful" },
] as const;

/** Adobe-Sign-style signature capture: type your name in a script font,
 *  draw it by hand, or upload a picture of your signature — all three render
 *  onto the same canvas, which is what gets exported as the signature PNG
 *  attached to the agreement. White
 *  background + black ink regardless of app theme, since this image is
 *  embedded into a printed legal document. */
export function SignaturePad({ signerName, onChange }: { signerName: string; onChange: (file: File | null) => void }) {
  const [mode, setMode] = useState<"type" | "draw" | "upload">("type");
  const [uploadName, setUploadName] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [typedName, setTypedName] = useState(signerName);
  const [styleKey, setStyleKey] = useState<(typeof SIGNATURE_STYLES)[number]["key"]>("elegant");
  const [fontsReady, setFontsReady] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawingRef = useRef(false);
  const hasDrawnRef = useRef(false);
  const lastPointRef = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    document.fonts.ready.then(() => setFontsReady(true));
  }, []);

  function fontFamilyFor(key: (typeof SIGNATURE_STYLES)[number]["key"]) {
    const cssVar = SIGNATURE_STYLES.find((s) => s.key === key)!.cssVar;
    const resolved = getComputedStyle(document.documentElement).getPropertyValue(cssVar).trim();
    return resolved || "cursive";
  }

  function emitCanvas() {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.toBlob((blob) => {
      if (!blob) return onChange(null);
      onChange(new File([blob], "signature.png", { type: "image/png" }));
    }, "image/png");
  }

  function clearCanvas() {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }

  // Re-render the typed name onto the canvas whenever the text/style
  // changes (or once fonts finish loading, so it never paints the fallback
  // serif first and quietly ships that in the exported PNG).
  useEffect(() => {
    if (mode !== "type" || !fontsReady) return;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    clearCanvas();
    const name = typedName.trim();
    if (!name) {
      onChange(null);
      return;
    }
    ctx.fillStyle = "#111111";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    let fontSize = 64;
    ctx.font = `${fontSize}px ${fontFamilyFor(styleKey)}`;
    while (ctx.measureText(name).width > canvas.width - 40 && fontSize > 20) {
      fontSize -= 2;
      ctx.font = `${fontSize}px ${fontFamilyFor(styleKey)}`;
    }
    ctx.fillText(name, canvas.width / 2, canvas.height / 2);
    emitCanvas();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, typedName, styleKey, fontsReady]);

  // Switching to Draw mode starts from a blank sheet — the typed rendering
  // isn't a valid starting point for hand-drawn strokes.
  function switchMode(next: "type" | "draw" | "upload") {
    setMode(next);
    hasDrawnRef.current = false;
    setUploadName(null);
    setUploadError(null);
    clearCanvas();
    onChange(null);
  }

  // An uploaded picture is fitted onto the same white canvas (never stretched
  // or cropped) and exported as the usual PNG, so it's stored and printed
  // exactly like a drawn or typed signature.
  function handleUpload(file: File | undefined) {
    if (!file) return;
    setUploadError(null);
    if (!UPLOAD_TYPES.includes(file.type)) {
      setUploadError("Upload a PNG, JPG or WebP picture of your signature.");
      return;
    }
    if (file.size > UPLOAD_MAX_BYTES) {
      setUploadError("That picture is too large — keep it under 3MB.");
      return;
    }
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext("2d");
      if (!canvas || !ctx || !img.naturalWidth || !img.naturalHeight) {
        setUploadError("Couldn't read that picture. Try another one.");
        return;
      }
      clearCanvas();
      const pad = 16;
      const scale = Math.min((canvas.width - pad * 2) / img.naturalWidth, (canvas.height - pad * 2) / img.naturalHeight, 1.5);
      const w = img.naturalWidth * scale;
      const h = img.naturalHeight * scale;
      ctx.drawImage(img, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h);
      setUploadName(file.name);
      emitCanvas();
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      setUploadError("Couldn't read that picture. Try another one.");
    };
    img.src = url;
  }

  function pointFromEvent(e: ReactPointerEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * canvas.width,
      y: ((e.clientY - rect.top) / rect.height) * canvas.height,
    };
  }

  function handlePointerDown(e: ReactPointerEvent<HTMLCanvasElement>) {
    if (mode !== "draw") return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drawingRef.current = true;
    lastPointRef.current = pointFromEvent(e);
  }

  function handlePointerMove(e: ReactPointerEvent<HTMLCanvasElement>) {
    if (mode !== "draw" || !drawingRef.current) return;
    const ctx = canvasRef.current?.getContext("2d");
    if (!ctx || !lastPointRef.current) return;
    const point = pointFromEvent(e);
    ctx.strokeStyle = "#111111";
    ctx.lineWidth = 3;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(lastPointRef.current.x, lastPointRef.current.y);
    ctx.lineTo(point.x, point.y);
    ctx.stroke();
    lastPointRef.current = point;
    hasDrawnRef.current = true;
  }

  function handlePointerUp() {
    if (mode !== "draw") return;
    drawingRef.current = false;
    lastPointRef.current = null;
    if (hasDrawnRef.current) emitCanvas();
  }

  function handleClearDrawing() {
    clearCanvas();
    hasDrawnRef.current = false;
    onChange(null);
  }

  return (
    <div className="sigpad">
      <div className="sigpad-tabs">
        <button type="button" className={mode === "type" ? "active" : ""} onClick={() => switchMode("type")}>
          <Icon name="edit" size={12} /> Type
        </button>
        <button type="button" className={mode === "draw" ? "active" : ""} onClick={() => switchMode("draw")}>
          <Icon name="pen" size={12} /> Draw
        </button>
        <button type="button" className={mode === "upload" ? "active" : ""} onClick={() => switchMode("upload")}>
          <Icon name="upload" size={12} /> Upload
        </button>
      </div>

      {mode === "type" && (
        <>
          <input
            type="text"
            className="sigpad-name-input"
            placeholder="Type your full name"
            value={typedName}
            onChange={(e) => setTypedName(e.target.value)}
            maxLength={60}
          />
          <div className="sigpad-style-row">
            {SIGNATURE_STYLES.map((s) => (
              <button
                key={s.key}
                type="button"
                className={`sigpad-style-btn${styleKey === s.key ? " active" : ""}`}
                style={{ fontFamily: `var(${s.cssVar})` }}
                onClick={() => setStyleKey(s.key)}
              >
                {s.label}
              </button>
            ))}
          </div>
        </>
      )}

      {mode === "draw" && (
        <div className="sigpad-draw-toolbar">
          <span>Draw your signature below</span>
          <button type="button" className="btn btn-secondary btn-sm" onClick={handleClearDrawing}>
            Clear
          </button>
        </div>
      )}

      {mode === "upload" && (
        <div className="sigpad-upload">
          <label className="btn btn-secondary btn-sm sigpad-upload-btn">
            <Icon name="upload" size={13} /> {uploadName ? "Choose another picture" : "Upload signature picture"}
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="visually-hidden"
              onChange={(e) => {
                handleUpload(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
          </label>
          <span className="sigpad-upload-hint">{uploadName ?? "PNG, JPG or WebP, up to 3MB. Sign in black ink on white paper and take a clear, straight photo."}</span>
          {uploadError && <div className="sigpad-upload-error">{uploadError}</div>}
        </div>
      )}

      <canvas
        ref={canvasRef}
        width={CANVAS_W}
        height={CANVAS_H}
        className="sigpad-canvas"
        style={{ touchAction: mode === "draw" ? "none" : undefined, cursor: mode === "draw" ? "crosshair" : "default" }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={handlePointerUp}
      />
    </div>
  );
}
