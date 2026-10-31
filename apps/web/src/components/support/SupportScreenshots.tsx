import type { SupportAttachment } from "@/lib/support-attachments";

/** The file picker for screenshots, used in the new-ticket form and in every reply form (user and support). */
export function ScreenshotField() {
  return (
    <div className="field">
      <label htmlFor="support-screenshots">Attach screenshots (optional)</label>
      <input id="support-screenshots" name="screenshots" type="file" accept="image/*" multiple />
      <div className="hint">Up to 4 images, 5 MB each. A screenshot of the problem helps us fix it faster.</div>
    </div>
  );
}

/** The screenshots shown under a message. Each opens full size in a new tab. */
export function MessageScreenshots({ items }: { items?: SupportAttachment[] | null }) {
  if (!items || items.length === 0) return null;
  return (
    <div className="support-shots">
      {items.map((a) => (
        <a key={a.url} href={a.url} target="_blank" rel="noreferrer" title={a.name}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={a.url} alt={a.name} loading="lazy" />
        </a>
      ))}
    </div>
  );
}
