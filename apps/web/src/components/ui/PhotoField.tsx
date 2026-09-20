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
}: {
  label: string;
  hint: string;
  name: string;
  removeName?: string;
  currentUrl?: string | null;
  previewClassName: string;
  onPreviewChange?: (url: string | null) => void;
}) {
  const [preview, setPreviewState] = useState<string | null>(currentUrl ?? null);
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
            const file = e.target.files?.[0];
            if (!file) return;
            setRemove(false);
            const reader = new FileReader();
            reader.onload = () => setPreview(reader.result as string);
            reader.readAsDataURL(file);
          }}
        />
      </label>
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
