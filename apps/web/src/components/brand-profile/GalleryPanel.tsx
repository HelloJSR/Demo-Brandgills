"use client";

import { useActionState, useTransition, type ChangeEvent } from "react";
import Image from "next/image";
import { addGalleryImage, removeGalleryImage, type ActionState } from "@/app/brand/profile/actions";
import { Icon } from "@/components/icons/Icon";

export function GalleryPanel({ urls }: { urls: string[] }) {
  const [state, formAction, pending] = useActionState<ActionState, FormData>(addGalleryImage, undefined);
  const [removing, startRemove] = useTransition();

  function onFileChange(e: ChangeEvent<HTMLInputElement>) {
    if (e.target.files?.length) e.target.form?.requestSubmit();
  }

  return (
    <div className="card">
      <div className="card-header">
        <div className="brand-card-header-title">
          <span className="brand-card-header-icon">
            <Icon name="image" size={15} />
          </span>
          <h3>Media Gallery</h3>
        </div>
      </div>
      {state?.error && <div className="auth-error mb-8">{state.error}</div>}
      <div className="brand-gallery-grid">
        {urls.map((url) => (
          <div className="brand-gallery-item" key={url}>
            <Image src={url} alt="" fill sizes="180px" style={{ objectFit: "cover" }} />
            <button
              type="button"
              className="brand-gallery-remove"
              disabled={removing}
              onClick={() => startRemove(() => removeGalleryImage(url))}
              aria-label="Remove image"
            >
              <Icon name="close" size={12} />
            </button>
          </div>
        ))}
        <form action={formAction} className="brand-gallery-add">
          <label htmlFor="gallery_photo" className="brand-gallery-add-label">
            <Icon name="plus" size={20} />
            <span>{pending ? "Uploading…" : "Add Media"}</span>
          </label>
          <input id="gallery_photo" name="gallery_photo" type="file" accept="image/*" className="visually-hidden" onChange={onFileChange} />
        </form>
      </div>
    </div>
  );
}
