"use client";

import { useActionState, useState, type ChangeEvent } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { Icon, type IconName } from "@/components/icons/Icon";
import { AnnouncementCard } from "./AnnouncementCard";
import { ANNOUNCEMENT_TZ_LABEL, isoToUae, uaeToIso } from "@/lib/announcements";
import { saveAnnouncement } from "@/app/admin/announcements/actions";
import type { AdminActionState } from "@/components/admin/ActionForm";
import {
  ANNOUNCEMENT_KINDS,
  ANNOUNCEMENT_KIND_META,
  AUDIENCE_ACCOUNT_TYPES,
  type Announcement,
  type AnnouncementKind,
  type AnnouncementLocationMode,
  type AnnouncementScheduleMode,
} from "@brandgills/shared";
import { AiTextarea } from "@/components/ai/AiTextarea";
import { FieldSuggest } from "@/components/ui/FieldSuggest";

const KIND_ICON: Record<AnnouncementKind, IconName> = {
  announcement: "marketing",
  event: "calendar",
  promotion: "star",
  feature: "rocket",
  maintenance: "warning",
};
const AUDIENCE_LABEL: Record<string, string> = { creator: "Creators", brand: "Brands", agency: "Agencies", sales: "Sales team" };
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

// Create / edit form for the announcement drawer, with a live preview of
// exactly how the banner will look in the Creator and Brand portals.
export function AnnouncementForm({ announcement }: { announcement?: Announcement }) {
  const a = announcement;
  const [state, formAction, pending] = useActionState<AdminActionState, FormData>(saveAnnouncement.bind(null, a?.id ?? null), undefined);

  const [kind, setKind] = useState<AnnouncementKind>(a?.kind ?? "announcement");
  const [title, setTitle] = useState(a?.title ?? "");
  const [body, setBody] = useState(a?.body ?? "");
  const [imageUrl, setImageUrl] = useState(a?.image_url ?? "");
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [ctaLabel, setCtaLabel] = useState(a?.cta_label ?? "");
  const [ctaUrl, setCtaUrl] = useState(a?.cta_url ?? "");

  const start = isoToUae(a?.event_starts_at);
  const end = isoToUae(a?.event_ends_at);
  const [mode, setMode] = useState<AnnouncementScheduleMode>(a?.schedule_mode ?? "none");
  const [singleDate, setSingleDate] = useState(a?.schedule_mode === "single" ? start.date : "");
  const [singleStart, setSingleStart] = useState(a?.schedule_mode === "single" ? start.time : "");
  const [singleEnd, setSingleEnd] = useState(a?.schedule_mode === "single" ? end.time : "");
  const [rangeStartDate, setRangeStartDate] = useState(a?.schedule_mode === "range" ? start.date : "");
  const [rangeStartTime, setRangeStartTime] = useState(a?.schedule_mode === "range" ? start.time : "");
  const [rangeEndDate, setRangeEndDate] = useState(a?.schedule_mode === "range" ? end.date : "");
  const [rangeEndTime, setRangeEndTime] = useState(a?.schedule_mode === "range" ? end.time : "");

  const [locationMode, setLocationMode] = useState<AnnouncementLocationMode>(a?.location_mode ?? "none");
  const [onlineUrl, setOnlineUrl] = useState(a?.online_url ?? "");
  const [onlineCode, setOnlineCode] = useState(a?.online_code ?? "");
  const [venueName, setVenueName] = useState(a?.venue_name ?? "");
  const [venueAddress, setVenueAddress] = useState(a?.venue_address ?? "");
  const [venueMap, setVenueMap] = useState(a?.venue_map_url ?? "");

  const [publishMode, setPublishMode] = useState<"now" | "later">("now");

  async function onPickImage(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setUploadError(null);
    if (!file.type.startsWith("image/")) return setUploadError("Choose an image file (JPG, PNG or WebP).");
    if (file.size > MAX_IMAGE_BYTES) return setUploadError("Image must be 5 MB or smaller.");

    setUploading(true);
    const ext = (file.name.split(".").pop() || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "") || "jpg";
    const path = `${crypto.randomUUID()}.${ext}`;
    const supabase = createClient();
    const { error } = await supabase.storage.from("announcement-media").upload(path, file, { contentType: file.type, upsert: false });
    if (error) {
      setUploadError(`Upload failed: ${error.message}`);
    } else {
      setImageUrl(supabase.storage.from("announcement-media").getPublicUrl(path).data.publicUrl);
    }
    setUploading(false);
  }

  // Live preview uses the same card the portals render.
  const previewStart = mode === "single" ? uaeToIso(singleDate, singleStart) : mode === "range" ? uaeToIso(rangeStartDate, rangeStartTime) : null;
  const previewEnd =
    mode === "single" ? (singleEnd ? uaeToIso(singleDate, singleEnd) : null) : mode === "range" ? uaeToIso(rangeEndDate, rangeEndTime || "23:59") : null;

  return (
    <form action={formAction} className="ann-form">
      <div className="ann-preview">
        <div className="ann-preview-label">
          <Icon name="eye" size={13} /> Live preview
        </div>
        <AnnouncementCard
          a={{
            kind,
            title,
            body: body || "Your message will appear here.",
            image_url: imageUrl || null,
            cta_label: ctaLabel || null,
            cta_url: ctaUrl || null,
            schedule_mode: previewStart ? mode : "none",
            event_starts_at: previewStart,
            event_ends_at: previewEnd,
            venue_name: venueName || null,
            venue_address: venueAddress || null,
            venue_map_url: venueMap || null,
            location_mode: locationMode,
            online_url: onlineUrl || null,
            online_code: onlineCode || null,
          }}
        />
      </div>

      <section className="ann-form-section">
        <h4 className="ann-form-heading">
          <span>1</span> Type
        </h4>
        <div className="ann-kind-grid">
          {ANNOUNCEMENT_KINDS.map((k) => (
            <label key={k} className={`ann-kind-option${kind === k ? " selected" : ""}`}>
              <input type="radio" name="kind" value={k} checked={kind === k} onChange={() => setKind(k)} className="visually-hidden" />
              <Icon name={KIND_ICON[k]} size={16} />
              <b>{ANNOUNCEMENT_KIND_META[k].label}</b>
              <small>{ANNOUNCEMENT_KIND_META[k].sub}</small>
            </label>
          ))}
        </div>
      </section>

      <section className="ann-form-section">
        <h4 className="ann-form-heading">
          <span>2</span> Content
        </h4>
        <div className="field">
          <label>Title</label>
          <input name="title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={150} placeholder="e.g. Creator Meetup — Dubai Edition" required />
          <FieldSuggest kind="announcement_title" starters />
        </div>
        <div className="field">
          <label>Message</label>
          <AiTextarea name="body" suggest="announcement_body" value={body} onChange={(e) => setBody(e.target.value)} rows={4} maxLength={2000} placeholder="What should creators and brands know?" required />
          <div className="hint">{body.length}/2000</div>
        </div>

        <div className="field">
          <label>Banner / photo (optional)</label>
          <input type="hidden" name="image_url" value={imageUrl} />
          {imageUrl ? (
            <div className="ann-upload-preview" style={{ backgroundImage: `url('${imageUrl}')` }}>
              <div className="ann-upload-actions">
                <label className="btn btn-secondary btn-sm">
                  <Icon name="upload" size={13} /> Replace
                  <input type="file" accept="image/*" className="visually-hidden" onChange={onPickImage} />
                </label>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setImageUrl("")}>
                  <Icon name="trash" size={13} /> Remove
                </button>
              </div>
            </div>
          ) : (
            <label className={`ann-upload-drop${uploading ? " busy" : ""}`}>
              <input type="file" accept="image/*" className="visually-hidden" onChange={onPickImage} disabled={uploading} />
              <Icon name={uploading ? "refresh" : "image"} size={22} />
              <b>{uploading ? "Uploading…" : "Click to upload a banner"}</b>
              <small>JPG, PNG or WebP · up to 5 MB · wide images (e.g. 1600×600) look best</small>
            </label>
          )}
          {uploadError && <div className="admin-form-msg error mt-8">{uploadError}</div>}
        </div>

        <div className="field-grid admin-compact-grid">
          <div className="field">
            <label>Button label (optional)</label>
            <input name="cta_label" value={ctaLabel} onChange={(e) => setCtaLabel(e.target.value)} maxLength={40} placeholder="e.g. Register now" />
          </div>
          <div className="field">
            <label>Button link</label>
            <input name="cta_url" value={ctaUrl} onChange={(e) => setCtaUrl(e.target.value)} placeholder="https://…" />
          </div>
        </div>
      </section>

      <section className="ann-form-section">
        <h4 className="ann-form-heading">
          <span>3</span> Date &amp; time <small className="text-muted">({ANNOUNCEMENT_TZ_LABEL})</small>
        </h4>
        <input type="hidden" name="schedule_mode" value={mode} />
        <div className="pill-tabs mb-12">
          {(
            [
              ["none", "No date"],
              ["single", "Single day"],
              ["range", "Start → End"],
            ] as const
          ).map(([m, label]) => (
            <button type="button" key={m} className={`pill-tab${mode === m ? " active" : ""}`} onClick={() => setMode(m)}>
              {label}
            </button>
          ))}
        </div>

        {mode === "single" && (
          <div className="ann-datetime-grid">
            <div className="field">
              <label>Date</label>
              <input type="date" name="single_date" value={singleDate} onChange={(e) => setSingleDate(e.target.value)} required />
            </div>
            <div className="field">
              <label>Start time</label>
              <input type="time" name="single_start_time" value={singleStart} onChange={(e) => setSingleStart(e.target.value)} />
            </div>
            <div className="field">
              <label>End time</label>
              <input type="time" name="single_end_time" value={singleEnd} onChange={(e) => setSingleEnd(e.target.value)} />
            </div>
          </div>
        )}
        {mode === "range" && (
          <div className="ann-datetime-grid two">
            <div className="field">
              <label>Start date</label>
              <input type="date" name="range_start_date" value={rangeStartDate} onChange={(e) => setRangeStartDate(e.target.value)} required />
            </div>
            <div className="field">
              <label>Start time</label>
              <input type="time" name="range_start_time" value={rangeStartTime} onChange={(e) => setRangeStartTime(e.target.value)} />
            </div>
            <div className="field">
              <label>End date</label>
              <input type="date" name="range_end_date" value={rangeEndDate} min={rangeStartDate || undefined} onChange={(e) => setRangeEndDate(e.target.value)} required />
            </div>
            <div className="field">
              <label>End time</label>
              <input type="time" name="range_end_time" value={rangeEndTime} onChange={(e) => setRangeEndTime(e.target.value)} />
            </div>
          </div>
        )}
        {mode === "none" ? (
          <div className="field">
            <label>Show until (optional)</label>
            <input type="date" name="show_until" defaultValue={a?.schedule_mode === "none" ? isoToUae(a?.ends_at).date : ""} />
            <div className="hint">Leave empty to keep it up until you hide it.</div>
          </div>
        ) : (
          <div className="hint">The banner hides automatically once this ends.</div>
        )}
      </section>

      <section className="ann-form-section">
        <h4 className="ann-form-heading">
          <span>4</span> Location
        </h4>
        <input type="hidden" name="location_mode" value={locationMode} />
        <div className="ann-location-grid">
          {(
            [
              ["none", "No location", "Nothing to attend", "close"],
              ["venue", "Venue", "In-person address", "building"],
              ["online", "Online link", "Meeting / share link", "video"],
            ] as const
          ).map(([m, label, sub, icon]) => (
            <button type="button" key={m} className={`ann-kind-option${locationMode === m ? " selected" : ""}`} onClick={() => setLocationMode(m)}>
              <Icon name={icon} size={16} />
              <b>{label}</b>
              <small>{sub}</small>
            </button>
          ))}
        </div>

        {locationMode === "online" && (
          <div className="mt-12">
            <div className="field">
              <label>Link to share</label>
              <input name="online_url" value={onlineUrl} onChange={(e) => setOnlineUrl(e.target.value)} placeholder="https://meet.google.com/… or Zoom / Teams / YouTube Live link" required />
            </div>
            <div className="field">
              <label>Code / passcode (optional)</label>
              <input name="online_code" value={onlineCode} onChange={(e) => setOnlineCode(e.target.value)} maxLength={100} placeholder="e.g. Meeting ID 845 221 903 · Passcode BG2026" />
              <div className="hint">Only if people need a meeting ID, passcode or promo code to join.</div>
            </div>
          </div>
        )}

        {locationMode === "venue" ? (
          <div className="mt-12">
            <div className="field">
              <label>Venue name</label>
              <input name="venue_name" value={venueName} onChange={(e) => setVenueName(e.target.value)} placeholder="e.g. Dubai World Trade Centre, Hall 4" />
            </div>
            <div className="field">
              <label>Address</label>
              <input name="venue_address" value={venueAddress} onChange={(e) => setVenueAddress(e.target.value)} placeholder="Street, area, city" />
            </div>
            <div className="field">
              <label>Google Maps link (optional)</label>
              <input name="venue_map_url" value={venueMap} onChange={(e) => setVenueMap(e.target.value)} placeholder="https://maps.google.com/…" />
            </div>
          </div>
        ) : locationMode === "none" ? (
          <div className="hint mt-8">Pick Venue for meetups, workshops or shoots, or Online link for webinars and live sessions.</div>
        ) : null}
      </section>

      <section className="ann-form-section">
        <h4 className="ann-form-heading">
          <span>5</span> Audience &amp; publishing
        </h4>
        <div className="field">
          <label>Who sees it (none selected = everyone)</label>
          <div className="ann-audience-row">
            {AUDIENCE_ACCOUNT_TYPES.map((r) => (
              <label key={r} className="chip-opt ann-audience-chip">
                <input type="checkbox" name="audience" value={r} defaultChecked={a?.audience.includes(r)} /> {AUDIENCE_LABEL[r]}
              </label>
            ))}
          </div>
        </div>
        <input type="hidden" name="publish_mode" value={publishMode} />
        <div className="pill-tabs mb-12">
          <button type="button" className={`pill-tab${publishMode === "now" ? " active" : ""}`} onClick={() => setPublishMode("now")}>
            {a ? "Keep live now" : "Publish now"}
          </button>
          <button type="button" className={`pill-tab${publishMode === "later" ? " active" : ""}`} onClick={() => setPublishMode("later")}>
            Schedule for later
          </button>
        </div>
        {publishMode === "later" && (
          <div className="ann-datetime-grid two">
            <div className="field">
              <label>Go live on</label>
              <input type="date" name="publish_date" required />
            </div>
            <div className="field">
              <label>At</label>
              <input type="time" name="publish_time" defaultValue="09:00" />
            </div>
          </div>
        )}
        {!a?.notified_at && (
          <label className="checkbox-row mb-8">
            <input type="checkbox" name="notify" /> Also send it as an in-app notification
          </label>
        )}
      </section>

      <div className="ann-form-footer">
        <div className="adm-form-status">{state?.error && <span className="admin-form-msg error">{state.error}</span>}</div>
        <Link href="/admin/announcements" className="btn btn-secondary">
          Cancel
        </Link>
        <button type="submit" className="btn btn-gold" disabled={pending || uploading}>
          {pending ? "Saving…" : a ? "Save changes" : "Publish announcement"}
        </button>
      </div>
    </form>
  );
}
