"use client";

import { useMemo, useState, useTransition } from "react";
import { Icon } from "@/components/icons/Icon";
import { Modal } from "@/components/ui/Modal";
import { sendWifiOffer } from "@/lib/actions/wifi";
import { fillMessage, firstName, type QuickOffer, type WifiSend } from "@/lib/wifi/upgrades";
import type { WifiGuest } from "@/lib/wifi/types";

const DUP_DAYS = 30;

/** Send an offer to a group of guests (or one guest). Each guest gets their own code. */
export function WifiSendOffer({
  title,
  guests,
  offers,
  sends,
  brandName,
  startWith,
  now,
  onClose,
  onSent,
}: {
  title: string;
  guests: WifiGuest[];
  offers: QuickOffer[];
  sends: WifiSend[];
  brandName: string;
  startWith?: string;
  now: number;
  onClose: () => void;
  onSent: (message: string) => void;
}) {
  const ok = useMemo(() => guests.filter((g) => g.consent_offers), [guests]);
  const recent = useMemo(() => {
    const since = now - DUP_DAYS * 86400000;
    const m = new Map<string, Set<string>>();
    for (const s of sends) {
      if (!s.guest_id || new Date(s.created_at).getTime() < since) continue;
      if (!m.has(s.offer_key)) m.set(s.offer_key, new Set());
      m.get(s.offer_key)!.add(s.guest_id);
    }
    return m;
  }, [sends, now]);
  const firstUnsent = guests.length === 1 ? offers.find((o) => !recent.get(o.key)?.has(guests[0].id))?.key : undefined;
  const [pick, setPick] = useState(startWith && offers.some((o) => o.key === startWith) ? startWith : (firstUnsent ?? offers[0]?.key ?? ""));
  const [skipDup, setSkipDup] = useState(true);
  const [error, setError] = useState("");
  const [busy, start] = useTransition();

  const offer = offers.find((o) => o.key === pick) ?? offers[0];
  const had = recent.get(offer?.key ?? "") ?? new Set<string>();
  const dups = ok.filter((g) => had.has(g.id)).length;
  const list = skipDup ? ok.filter((g) => !had.has(g.id)) : ok;
  const g0 = list[0] ?? ok[0];

  return (
    <Modal open onClose={onClose} title={title} wide>
      <div className="wf-send">
        <div>
          <p className="wf-note mb-12">
            Goes to <b>{list.length}</b> guest{list.length === 1 ? "" : "s"} who allowed offers. Each gets their own code, so you can see who used it.
            {ok.length < guests.length && ` ${guests.length - ok.length} didn't allow offers and are left out.`}
          </p>
          <div className="wf-olist">
            {offers.map((o) => (
              <button type="button" key={o.key} className={`wf-oo${o.key === pick ? " on" : ""}`} onClick={() => setPick(o.key)}>
                <span className="wf-tile">
                  <Icon name={o.icon} size={15} />
                </span>
                <span>
                  <b>{o.name}</b>
                  <small>{o.message.length > 70 ? `${o.message.slice(0, 70)}…` : o.message}</small>
                </span>
              </button>
            ))}
          </div>
          {dups > 0 && (
            <label className="wf-dup">
              <span>
                {dups} of them already got &quot;{offer?.name}&quot; in the last {DUP_DAYS} days. Skip them
              </span>
              <button type="button" role="switch" aria-checked={skipDup} className={`wf-switch${skipDup ? " on" : ""}`} onClick={() => setSkipDup((v) => !v)} />
            </label>
          )}
          {error && <div className="form-err mt-8">{error}</div>}
        </div>
        <div>
          <div className="wf-wa">
            <div className="wf-wa-h">
              <span>{brandName.slice(0, 2).toUpperCase()}</span>
              {brandName}
            </div>
            <div className="wf-wa-bub">
              {offer && g0 ? fillMessage(offer.message, g0.name) : "—"}
              <span className="wf-wa-code">CODE {(/^[a-z]+$/.test(offer?.key ?? "") ? offer!.key : "offer").toUpperCase().slice(0, 6)}-XXXX</span>
            </div>
          </div>
          <p className="wf-note mt-8">Preview of what {g0 ? firstName(g0.name) : "a guest"} sees. The code is different for every guest.</p>
        </div>
      </div>
      <div className="wf-modal-acts">
        <button type="button" className="btn btn-secondary" onClick={onClose}>
          Cancel
        </button>
        <button
          type="button"
          className="btn btn-primary"
          disabled={busy || !list.length || !offer}
          onClick={() =>
            start(async () => {
              setError("");
              const r = await sendWifiOffer({ guestIds: list.map((g) => g.id), offerKey: offer!.key, skipDuplicates: skipDup });
              if (r.ok) onSent(r.message ?? "Sent");
              else setError(r.error);
            })
          }
        >
          <Icon name="send" size={14} />
          {busy ? " Sending…" : list.length ? ` Send to ${list.length} guest${list.length === 1 ? "" : "s"}` : " Everyone already has it"}
        </button>
      </div>
    </Modal>
  );
}
