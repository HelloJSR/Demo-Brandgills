import { Icon } from "@/components/icons/Icon";
import type { DeliverableAttachment } from "@/lib/deliverables";

function fmtSize(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${bytes} B`;
}

/** Thumbnails for images/videos, a file chip for anything else. */
export function DeliverableAttachments({ files }: { files: DeliverableAttachment[] }) {
  if (files.length === 0) return null;
  return (
    <div className="dl-files">
      {files.map((f) => (
        <a key={f.url} href={f.url} target="_blank" rel="noreferrer" className="dl-file" title={f.name}>
          {f.type.startsWith("image/") ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={f.url} alt={f.name} loading="lazy" />
          ) : f.type.startsWith("video/") ? (
            <span className="dl-file-video">
              <video src={f.url} muted playsInline preload="metadata" />
              <Icon name="play" size={14} />
            </span>
          ) : (
            <span className="dl-file-doc">
              <Icon name="paperclip" size={16} />
            </span>
          )}
          <span className="dl-file-meta">
            <b>{f.name}</b>
            <small>{fmtSize(f.size)}</small>
          </span>
        </a>
      ))}
    </div>
  );
}
