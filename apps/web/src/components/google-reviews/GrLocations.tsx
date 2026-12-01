"use client";

import { useEffect, useState, useTransition } from "react";
import QRCode from "qrcode";
import { Icon } from "@/components/icons/Icon";
import { Modal } from "@/components/ui/Modal";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { useGrFlash } from "@/components/google-reviews/ui";
import { GrPosterDesigner } from "@/components/google-reviews/GrPosterDesigner";
import { grDeleteLocation, grDisconnect, grSaveLocation, grSync } from "@/lib/actions/google-reviews";
import { ago, reviewPagePath, type GrConnection, type GrLocation } from "@/lib/google-reviews/types";

const NOTICE: Record<string, [string, "ok" | "bad"]> = {
  connected: ["Google Business Profile connected. Your locations and reviews are in.", "ok"],
  failed: ["Couldn't connect to Google. Please try again.", "bad"],
  cancelled: ["Google sign-in was cancelled.", "bad"],
  setup: ["Connecting Google isn't switched on yet. You can still add locations by hand.", "bad"],
};

export function GrLocations({
  brand,
  conn,
  configured,
  locations,
  counts,
  site,
  canEdit,
  notice,
  now,
}: {
  brand: string;
  conn: GrConnection | null;
  configured: boolean;
  locations: GrLocation[];
  counts: Record<string, number>;
  site: string;
  canEdit: boolean;
  notice: string | null;
  now: number;
}) {
  const [busy, start] = useTransition();
  const [flash, flashEl] = useGrFlash();
  const [edit, setEdit] = useState<GrLocation | "new" | null>(null);
  const [poster, setPoster] = useState<GrLocation | null>(null);
  const [confirm, confirmEl] = useConfirm();
  const connected = conn?.status === "connected";

  useEffect(() => {
    const n = notice && NOTICE[notice];
    if (!n) return;
    flash(n[0], n[1]);
    window.history.replaceState(null, "", window.location.pathname);
  }, [notice, flash]);

  const run = (fn: () => Promise<{ ok: true; message?: string } | { ok: false; error: string }>) =>
    start(async () => {
      const r = await fn();
      flash(r.ok ? (r.message ?? "Done") : r.error, r.ok ? "ok" : "bad");
    });

  return (
    <div className="gr-locs">
      <div className={`card gr-conn${connected ? " on" : ""}`}>
        <span className="gr-conn-ic">
          <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden>
            <path fill="#4285F4" d="M22.6 12.3c0-.8-.1-1.5-.2-2.2H12v4.2h5.9a5 5 0 0 1-2.2 3.3v2.7h3.6c2.1-1.9 3.3-4.8 3.3-8z" />
            <path fill="#34A853" d="M12 23c3 0 5.5-1 7.3-2.7l-3.6-2.7c-1 .7-2.2 1.1-3.7 1.1-2.9 0-5.3-1.9-6.2-4.5H2.1v2.8A11 11 0 0 0 12 23z" />
            <path fill="#FBBC05" d="M5.8 14.2a6.6 6.6 0 0 1 0-4.3V7.1H2.1a11 11 0 0 0 0 9.9z" />
            <path fill="#EA4335" d="M12 5.4c1.6 0 3.1.6 4.2 1.7l3.2-3.2A11 11 0 0 0 2.1 7.1l3.7 2.8C6.7 7.3 9.1 5.4 12 5.4z" />
          </svg>
        </span>
        <div className="gr-conn-t">
          <b>{connected ? "Google Business Profile connected" : conn?.status === "expired" ? "Google sign-in expired" : "Connect Google Business Profile"}</b>
          <small>
            {connected
              ? `${conn?.account_name || conn?.google_email || "Your account"} · last synced ${conn?.last_sync_at ? ago(conn.last_sync_at, now) : "never"}`
              : configured
                ? "Sign in with the Google account that manages your business. Locations and reviews come in automatically."
                : "Google connection is being switched on for BrandGills. Meanwhile add locations by hand and print their review QR."}
          </small>
          {conn?.last_error && <small className="gr-down">{conn.last_error}</small>}
        </div>
        {canEdit && (
          <div className="gr-conn-acts">
            {connected ? (
              <>
                <button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={() => run(grSync)}>
                  <Icon name="refresh" size={13} /> {busy ? "Syncing…" : "Sync now"}
                </button>
                <button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={async () => {
                    if (await confirm({ title: "Disconnect Google?", message: "New reviews stop coming in and replies can't be published. Reviews already here stay.", confirmLabel: "Disconnect", tone: "danger" })) run(grDisconnect);
                  }}>
                  Disconnect
                </button>
              </>
            ) : configured ? (
              <a href="/api/google-reviews/connect" className="btn btn-primary btn-sm">
                <Icon name="google" size={13} /> {conn?.status === "expired" ? "Connect again" : "Connect with Google"}
              </a>
            ) : (
              <span className="gr-chip gold">Coming soon</span>
            )}
          </div>
        )}
      </div>

      <div className="gr-card-h mt-16">
        <h3>Locations</h3>
        {canEdit && (
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setEdit("new")}>
            <Icon name="plus" size={13} /> Add location
          </button>
        )}
      </div>
      {locations.length ? (
        <div className="gr-loc-grid">
          {locations.map((l) => (
            <LocationCard
              key={l.id}
              l={l}
              count={counts[l.id] ?? 0}
              link={`${site}${reviewPagePath(l.id)}`}
              canEdit={canEdit}
              onEdit={() => setEdit(l)}
              onPoster={() => setPoster(l)}
              onDelete={async () => {
                if (await confirm({ title: "Remove this location?", message: `${l.title} and its review QR will stop working. Printed posters will show "not available".`, confirmLabel: "Remove", tone: "danger" })) run(() => grDeleteLocation(l.id));
              }}
              onCopied={() => flash("Review link copied")}
            />
          ))}
        </div>
      ) : (
        <div className="card gr-empty">
          <Icon name="building" size={22} />
          <p>No locations yet. {configured ? "Connect Google to bring them in, or add one by hand." : "Add your first location to get its review QR."}</p>
          {canEdit && (
            <button type="button" className="btn btn-primary btn-sm" onClick={() => setEdit("new")}>
              <Icon name="plus" size={13} /> Add location
            </button>
          )}
        </div>
      )}

      {edit && <LocationForm loc={edit === "new" ? null : edit} onClose={() => setEdit(null)} onSaved={(m) => (setEdit(null), flash(m))} />}
      {poster && <GrPosterDesigner location={poster} brand={brand} link={`${site}${reviewPagePath(poster.id)}`} canEdit={canEdit} onClose={() => setPoster(null)} onSaved={(m) => (setPoster(null), flash(m))} />}
      {confirmEl}
      {flashEl}
    </div>
  );
}

function LocationCard({ l, count, link, canEdit, onEdit, onPoster, onDelete, onCopied }: { l: GrLocation; count: number; link: string; canEdit: boolean; onEdit: () => void; onPoster: () => void; onDelete: () => void; onCopied: () => void }) {
  const [qr, setQr] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    QRCode.toDataURL(link, { width: 240, margin: 1, color: { dark: "#111111", light: "#ffffff" } }).then(
      (u) => live && setQr(u),
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [link]);
  return (
    <div className="card gr-loc">
      <div className="gr-loc-top">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <span className="gr-loc-qr">{qr && <img src={qr} alt={`Review QR for ${l.title}`} />}</span>
        <div className="gr-loc-t">
          <b>{l.title}</b>
          {l.address && <small>{l.address}</small>}
          <span className="gr-item-tags">
            <span className={`gr-chip ${l.google_name ? "ok" : ""}`}>{l.google_name ? "From Google" : "Added by hand"}</span>
            {l.rating ? <span className="gr-chip gold">{l.rating.toFixed(1)} ★</span> : null}
            <span className="gr-chip">{(l.total_reviews || count).toLocaleString("en-US")} reviews</span>
          </span>
        </div>
      </div>
      {!l.review_url && <p className="gr-note">Add this location&apos;s Google review link so customers land on the right Google page.</p>}
      <div className="gr-loc-link">
        <input type="text" readOnly value={link} aria-label="Review page link" onFocus={(e) => e.target.select()} />
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() => {
            void navigator.clipboard?.writeText(link).then(onCopied, () => undefined);
          }}
        >
          <Icon name="copy" size={13} /> Copy
        </button>
      </div>
      <div className="gr-loc-acts">
        <button type="button" className="btn btn-primary btn-sm" onClick={onPoster}>
          <Icon name="print" size={13} /> Poster
        </button>
        <a href={link} target="_blank" rel="noreferrer" className="btn btn-secondary btn-sm">
          <Icon name="eye" size={13} /> Open page
        </a>
        {canEdit && (
          <button type="button" className="btn btn-secondary btn-sm" onClick={onEdit}>
            <Icon name="edit" size={13} /> Edit
          </button>
        )}
        {canEdit && !l.google_name && (
          <button type="button" className="btn btn-secondary btn-sm gr-icon-btn" aria-label={`Remove ${l.title}`} onClick={onDelete}>
            <Icon name="trash" size={13} />
          </button>
        )}
      </div>
    </div>
  );
}

function LocationForm({ loc, onClose, onSaved }: { loc: GrLocation | null; onClose: () => void; onSaved: (m: string) => void }) {
  const [title, setTitle] = useState(loc?.title ?? "");
  const [address, setAddress] = useState(loc?.address ?? "");
  const [link, setLink] = useState(loc?.review_url ?? "");
  const [error, setError] = useState("");
  const [busy, start] = useTransition();
  const fromGoogle = !!loc?.google_name;
  return (
    <Modal open onClose={onClose} title={loc ? `Edit ${loc.title}` : "Add a location"}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          start(async () => {
            setError("");
            const r = await grSaveLocation({ id: loc?.id, title, address, link });
            if (r.ok) onSaved(r.message ?? "Saved");
            else setError(r.error);
          });
        }}
      >
        <div className="field">
          <label htmlFor="grl_t">Location name</label>
          <input id="grl_t" type="text" value={title} maxLength={120} required placeholder="e.g. Downtown" onChange={(e) => setTitle(e.target.value)} disabled={fromGoogle} />
        </div>
        <div className="field">
          <label htmlFor="grl_a">Address (optional)</label>
          <input id="grl_a" type="text" value={address} maxLength={200} onChange={(e) => setAddress(e.target.value)} disabled={fromGoogle} />
        </div>
        <div className="field">
          <label htmlFor="grl_l">Google review link or Place ID</label>
          <input id="grl_l" type="text" value={link} maxLength={500} placeholder="https://g.page/r/… or ChIJ…" onChange={(e) => setLink(e.target.value)} />
          <small className="gr-muted">On Google Maps open your business → Share → &quot;Ask for reviews&quot; and copy the link.</small>
        </div>
        {fromGoogle && <p className="gr-note">Name and address come from Google. Change them on your Google Business Profile.</p>}
        {error && <div className="form-err">{error}</div>}
        <div className="gr-compose-acts">
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={busy || !title.trim()}>
            {busy ? "Saving…" : loc ? "Save" : "Add location"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
