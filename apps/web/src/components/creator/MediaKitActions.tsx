"use client";

import { useState } from "react";
import { Icon } from "@/components/icons/Icon";
import { MediaKitPdfPreview, type MediaKitPdfData } from "./MediaKitPdfPreview";

export function MediaKitActions({ pdfData }: { pdfData: MediaKitPdfData }) {
  const [previewOpen, setPreviewOpen] = useState(false);

  return (
    <>
      <button
        className="btn btn-secondary"
        type="button"
        onClick={() => {
          navigator.clipboard.writeText(window.location.href);
        }}
      >
        <Icon name="link" size={15} /> Copy Share Link
      </button>
      <button className="btn btn-gold" type="button" onClick={() => setPreviewOpen(true)}>
        <Icon name="download" size={15} /> Export PDF
      </button>
      {previewOpen && <MediaKitPdfPreview data={pdfData} onClose={() => setPreviewOpen(false)} />}
    </>
  );
}
