"use client";

import { useRef, useState, type DragEvent } from "react";
import Link from "next/link";
import { Icon, type IconName } from "@/components/icons/Icon";

// Building blocks for the profile editors (creator + brand): a live profile
// header for the photos, section titles with an icon, field counters and
// "tips" chips. Field names and the remove_* flags are the same ones the
// existing save actions already read.

const MAX_BYTES = 5 * 1024 * 1024;

// ---- Section title with an icon ----
export function FormSectionTitle({ icon, kicker, title, id, className = "" }: { icon: IconName; kicker: string; title: string; id?: string; className?: string }) {
  return (
    <div className={`form-section-title fs-head ${className}`.trim()} id={id}>
      <span className="section-kicker">{kicker}</span>
      <h4>
        <span className="fs-ico">
          <Icon name={icon} size={15} />
        </span>
        {title}
      </h4>
    </div>
  );
}

// ---- Live profile header: cover banner + overlapping photo ----
export function ProfileHeaderPhotos({
  coverName,
  photoName,
  removeCoverName,
  removePhotoName,
  coverUrl,
  photoUrl,
  displayName,
  subtitle,
  photoLabel,
  round = true,
}: {
  coverName: string;
  photoName: string;
  removeCoverName: string;
  removePhotoName: string;
  coverUrl?: string | null;
  photoUrl?: string | null;
  displayName: string;
  subtitle?: string;
  /** "Profile photo" / "Logo" */
  photoLabel: string;
  /** Round avatar (creators) or rounded square (brand logos). */
  round?: boolean;
}) {
  const [cover, setCover] = useState<string | null>(coverUrl ?? null);
  const [photo, setPhoto] = useState<string | null>(photoUrl ?? null);
  const [removeCover, setRemoveCover] = useState(false);
  const [removePhoto, setRemovePhoto] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [drag, setDrag] = useState<"cover" | "photo" | null>(null);
  const coverInput = useRef<HTMLInputElement>(null);
  const photoInput = useRef<HTMLInputElement>(null);

  function take(file: File | undefined, kind: "cover" | "photo") {
    if (!file) return;
    if (!file.type.startsWith("image/")) return setError(`${kind === "cover" ? "Cover" : photoLabel} must be an image file.`);
    if (file.size > MAX_BYTES) return setError(`${kind === "cover" ? "Cover" : photoLabel} must be under 5MB.`);
    setError(null);
    const reader = new FileReader();
    reader.onload = () => {
      if (kind === "cover") {
        setCover(reader.result as string);
        setRemoveCover(false);
      } else {
        setPhoto(reader.result as string);
        setRemovePhoto(false);
      }
    };
    reader.readAsDataURL(file);
  }

  // Dropping a file onto the cover / photo fills the real file input.
  function drop(e: DragEvent, kind: "cover" | "photo") {
    e.preventDefault();
    setDrag(null);
    const file = e.dataTransfer.files?.[0];
    const input = kind === "cover" ? coverInput.current : photoInput.current;
    if (!file || !input) return;
    const dt = new DataTransfer();
    dt.items.add(file);
    input.files = dt.files;
    take(file, kind);
  }
  const over = (kind: "cover" | "photo") => (e: DragEvent) => {
    e.preventDefault();
    setDrag(kind);
  };

  const hasCover = !!cover && !removeCover;
  const hasPhoto = !!photo && !removePhoto;
  const initial = displayName.trim().slice(0, 1).toUpperCase() || "?";
  const canRemove = hasCover || hasPhoto;

  return (
    <div className="ph">
      <div
        className={`ph-cover${hasCover ? "" : " is-empty"}${drag === "cover" ? " is-drag" : ""}`}
        style={hasCover ? { backgroundImage: `url('${cover}')` } : undefined}
        onDragOver={over("cover")}
        onDragLeave={() => setDrag(null)}
        onDrop={(e) => drop(e, "cover")}
      >
        {!hasCover && (
          <span className="ph-cover-empty">
            <Icon name="image" size={22} /> Drop a cover banner here
          </span>
        )}
        <span className="ph-recommend">Cover · 1500 × 500 recommended</span>
        <label className="ph-change">
          <Icon name="upload" size={13} /> {hasCover ? "Change cover" : "Add cover"}
          <input ref={coverInput} name={coverName} type="file" accept="image/*" className="visually-hidden" onChange={(e) => take(e.target.files?.[0], "cover")} />
        </label>
      </div>

      <div className="ph-row">
        <label
          className={`ph-photo${round ? " is-round" : ""}${hasPhoto ? "" : " is-empty"}${drag === "photo" ? " is-drag" : ""}`}
          style={hasPhoto ? { backgroundImage: `url('${photo}')` } : undefined}
          onDragOver={over("photo")}
          onDragLeave={() => setDrag(null)}
          onDrop={(e) => drop(e, "photo")}
          title={`Change ${photoLabel.toLowerCase()}`}
        >
          {!hasPhoto && <span>{initial}</span>}
          <span className="ph-cam">
            <Icon name="image" size={13} />
          </span>
          <input ref={photoInput} name={photoName} type="file" accept="image/*" className="visually-hidden" onChange={(e) => take(e.target.files?.[0], "photo")} />
        </label>
        <div className="ph-id">
          <b>{displayName || "Your name"}</b>
          {subtitle && <span>{subtitle}</span>}
          <small>
            {photoLabel}: square, up to 5MB · Cover: wide banner, up to 5MB
          </small>
        </div>
        {canRemove && (
          <div className="ph-remove">
            {hasPhoto && (
              <button type="button" onClick={() => setRemovePhoto(true)}>
                <Icon name="trash" size={12} /> Remove {photoLabel.toLowerCase()}
              </button>
            )}
            {hasCover && (
              <button type="button" onClick={() => setRemoveCover(true)}>
                <Icon name="trash" size={12} /> Remove cover
              </button>
            )}
          </div>
        )}
      </div>

      {/* The save actions read these flags exactly as the old checkboxes sent them. */}
      {removeCover && <input type="hidden" name={removeCoverName} value="on" />}
      {removePhoto && <input type="hidden" name={removePhotoName} value="on" />}
      {(removeCover || removePhoto) && (
        <div className="ph-note">
          {[removePhoto && photoLabel.toLowerCase(), removeCover && "cover"].filter(Boolean).join(" and ")} will be removed when you save.{" "}
          <button
            type="button"
            onClick={() => {
              setRemoveCover(false);
              setRemovePhoto(false);
            }}
          >
            Undo
          </button>
        </div>
      )}
      {error && <div className="ph-error">{error}</div>}
    </div>
  );
}

// ---- "38 / 80" counter ----
export function FieldCount({ value, max, aim }: { value: string; max?: number; aim?: number }) {
  const n = value.trim().length;
  const over = max !== undefined && n > max;
  const low = aim !== undefined && n > 0 && n < aim;
  return (
    <em className={`fc${over ? " is-over" : ""}`}>
      {n}
      {max !== undefined && ` / ${max}`}
      {low && aim !== undefined && ` · aim for ${aim}+`}
    </em>
  );
}

// ---- Tips chips under a text box ----
export function TipChips({ text, checks }: { text: string; checks: { label: string; test: RegExp }[] }) {
  return (
    <div className="tc">
      {checks.map((c) => {
        const ok = c.test.test(text);
        return (
          <span key={c.label} className={ok ? "is-ok" : undefined}>
            {ok ? "✓" : "○"} {c.label}
          </span>
        );
      })}
    </div>
  );
}

// ---- A value that can't be edited here (name, registration location) ----
export function LockedField({ label, value, hint, requestHref, requestLabel = "Request a change" }: { label: string; value: string; hint?: string; requestHref?: string; requestLabel?: string }) {
  return (
    <div className="field lockf">
      <label className="fl">
        {label}
        <em className="fc">
          <Icon name="lock" size={11} /> Locked
        </em>
      </label>
      <div className="lockf-box">
        <span className={value ? "" : "is-empty"}>{value || "Not set"}</span>
        {requestHref && (
          <Link href={requestHref} className="lockf-req">
            {requestLabel}
          </Link>
        )}
      </div>
      {hint && <div className="hint">{hint}</div>}
    </div>
  );
}
