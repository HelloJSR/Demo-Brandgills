"use client";

import { useState } from "react";
import { Icon } from "@/components/icons/Icon";

export function PhotoField({
  label,
  hint,
  name,
  removeName,
  currentUrl,
  previewClassName,
  onPreviewChange,
  validateSize,
}: {
  label: string;
  hint: string;
  name: string;
  removeName?: string;
  currentUrl?: string | null;
  previewClassName: string;
  onPreviewChange?: (url: string | null) => void;
  /** Pixel-size check for a picked image; return an error to reject it. */
  validateSize?: (width: number, height: number) => string | null;
}) {
  const [preview, setPreviewState] = useState<string | null>(currentUrl ?? null);
  const [error, setError] = useState<string | null>(null);
  function setPreview(url: string | null) {
    setPreviewState(url);
    onPreviewChange?.(url);
  }
  const [remove, setRemove] = useState(false);
  const hasImage = !!preview && !remove;

  return (
    <div className="photo-upload-field">
      <span>{label}</span>
      <label
        htmlFor={name}
        className={`photo-dropzone ${previewClassName}${hasImage ? " has-image" : ""}`}
        style={hasImage ? { backgroundImage: `url('${preview}')` } : undefined}
      >
        {hasImage ? (
          <span className="photo-dropzone-hint">
            <Icon name="upload" size={16} />
            Change
          </span>
        ) : (
          <span className="photo-dropzone-hint">
            <Icon name="upload" size={18} />
            Upload
          </span>
        )}
        <input
          id={name}
          name={name}
          type="file"
          accept="image/*"
          className="visually-hidden"
          onChange={(e) => {
            const input = e.currentTarget;
            const file = input.files?.[0];
            if (!file) return;
            const reader = new FileReader();
            reader.onload = () => {
              const url = reader.result as string;
              if (!validateSize) {
                setError(null);
                setRemove(false);
                setPreview(url);
                return;
              }
              const img = new Image();
              img.onload = () => {
                const problem = validateSize(img.naturalWidth, img.naturalHeight);
                if (problem) {
                  // Reject: clear the picked file so it can't be submitted; keep the old preview.
                  input.value = "";
                  setError(problem);
                  return;
                }
                setError(null);
                setRemove(false);
                setPreview(url);
              };
              img.onerror = () => {
                input.value = "";
                setError("That file couldn't be read as an image. Try a PNG, JPG or WebP.");
              };
              img.src = url;
            };
            reader.readAsDataURL(file);
          }}
        />
      </label>
      {error && (
        <div className="photo-field-error" role="alert">
          <Icon name="warning" size={13} /> {error}
        </div>
      )}
      <div className="hint">{hint}</div>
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
    </div>
  );
}
