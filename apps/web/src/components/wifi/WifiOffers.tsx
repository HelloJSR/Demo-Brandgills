"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Icon, type IconName } from "@/components/icons/Icon";
import { Modal } from "@/components/ui/Modal";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { createWifiOffer, deleteWifiOffer, setWifiOfferActive } from "@/lib/actions/wifi";
import { OFFER_CHANNELS, OFFER_TRIGGERS, offerWhen, type OfferChannel, type OfferTrigger, type WifiOffer } from "@/lib/wifi/types";
import { useFlash } from "@/components/wifi/useFlash";
import { FieldSuggest } from "@/components/ui/FieldSuggest";

const ICON: Record<OfferTrigger, IconName> = { first_visit: "star", no_visit: "refresh", nth_visit: "loyalty", birthday: "heart" };
const CHANNEL: Record<OfferChannel, string> = { whatsapp: "WhatsApp", sms: "SMS", email: "E-mail" };

/** Dashboard → Offers: what goes to guests and when, with on/off and New offer. */
export function WifiOffers({ offers, reach, canEdit }: { offers: WifiOffer[]; reach: Record<string, number>; canEdit: boolean }) {
  const router = useRouter();
  const [flash, flashEl] = useFlash();
  const [confirm, confirmEl] = useConfirm();
  const [open, setOpen] = useState(false);
  const [busy, start] = useTransition();

  const run = (fn: () => Promise<{ ok: boolean; message?: string; error?: string }>) =>
    start(async () => {
      const r = await fn();
      if (r.ok) {
        if (r.message) flash(r.message);
        router.refresh();
      } else flash(r.error ?? "Something went wrong.", "bad");
    });

  return (
    <div className="card wf-card">
      <div className="wf-card-h">
        <div>
          <h3>Offers</h3>
          <p>Messages that bring guests back</p>
        </div>
      </div>
      <div className="wf-list">
        {offers.length === 0 && <div className="wf-empty">No offers yet. A birthday offer is a good first one.</div>}
        {offers.map((o) => (
          <div className={`wf-row${o.active ? "" : " off"}`} key={o.id}>
            <span className="wf-tile">
              <Icon name={ICON[o.trigger]} size={16} />
            </span>
            <span className="wf-row-main">
              <b>{o.name}</b>
              <small>
                {offerWhen(o)} · {CHANNEL[o.channel]} · reaches {reach[o.id] ?? 0} guest{reach[o.id] === 1 ? "" : "s"} now{o.active ? "" : " · paused"}
              </small>
            </span>
            {canEdit && (
              <>
                <button
                  type="button"
                  role="switch"
                  aria-checked={o.active}
                  aria-label={`${o.active ? "Pause" : "Turn on"} ${o.name}`}
                  className={`wf-switch${o.active ? " on" : ""}`}
                  disabled={busy}
                  onClick={() => run(() => setWifiOfferActive(o.id, !o.active))}
                />
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={`Delete ${o.name}`}
                  disabled={busy}
                  onClick={async () => {
                    if (await confirm({ title: "Delete this offer?", message: `"${o.name}" stops going to guests.`, confirmLabel: "Delete", tone: "danger", icon: "trash" })) run(() => deleteWifiOffer(o.id));
                  }}
                >
                  <Icon name="trash" size={14} />
                </button>
              </>
            )}
          </div>
        ))}
      </div>
      <p className="wf-note">Offers are saved now. Sending them on WhatsApp, SMS or e-mail is switched on in a later update.</p>
      {canEdit && (
        <button type="button" className="btn btn-secondary btn-block" onClick={() => setOpen(true)}>
          <Icon name="plus" size={14} /> New offer
        </button>
      )}
      <OfferModal
        open={open}
        onClose={() => setOpen(false)}
        onSaved={(m) => {
          setOpen(false);
          flash(m);
          router.refresh();
        }}
      />
      {flashEl}
      {confirmEl}
    </div>
  );
}

function OfferModal({ open, onClose, onSaved }: { open: boolean; onClose: () => void; onSaved: (msg: string) => void }) {
  const [name, setName] = useState("");
  const [trigger, setTrigger] = useState<OfferTrigger>("birthday");
  const [n, setN] = useState("30");
  const [channel, setChannel] = useState<OfferChannel>("whatsapp");
  const [message, setMessage] = useState("Hi {name}, happy birthday! Enjoy 20% off your next visit. Show this message at the counter.");
  const [error, setError] = useState("");
  const [busy, start] = useTransition();
  const trig = OFFER_TRIGGERS.find((t) => t.value === trigger)!;

  return (
    <Modal open={open} onClose={onClose} title="New offer">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          start(async () => {
            const r = await createWifiOffer({ name, trigger, trigger_n: trig.needsN ? Number(n) : null, channel, message });
            if (r.ok) {
              setName("");
              setError("");
              onSaved(r.message ?? "Offer created");
            } else setError(r.error);
          });
        }}
      >
        <div className="field">
          <label htmlFor="wfo_name">Offer name</label>
          <input id="wfo_name" type="text" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} placeholder="e.g. Birthday treat" autoFocus />
        </div>
        <div className="wf-two">
          <div className="field">
            <label>Send it</label>
            <CustomSelect value={trigger} onChange={(v) => setTrigger(v as OfferTrigger)} options={OFFER_TRIGGERS.map((t) => ({ value: t.value, label: t.label }))} ariaLabel="When the offer goes out" />
          </div>
          {trig.needsN && (
            <div className="field">
              <label htmlFor="wfo_n">{trig.needsN === "days" ? "Days without a visit" : "Every which visit"}</label>
              <input id="wfo_n" type="number" min={1} max={365} value={n} onChange={(e) => setN(e.target.value)} />
            </div>
          )}
        </div>
        <div className="field">
          <label>Send by</label>
          <div className="pill-tabs">
            {OFFER_CHANNELS.map((c) => (
              <button type="button" key={c.value} className={`pill-tab${channel === c.value ? " active" : ""}`} onClick={() => setChannel(c.value)}>
                {c.label}
              </button>
            ))}
          </div>
        </div>
        <div className="field">
          <label htmlFor="wfo_msg">Message</label>
          <textarea id="wfo_msg" rows={4} value={message} onChange={(e) => setMessage(e.target.value)} maxLength={1000} />
          <FieldSuggest kind="wifi_offer" />
          <div className="hint">{"{name}"} becomes the guest&apos;s first name. Only guests who allowed offers get it.</div>
        </div>
        {error && <div className="form-err mb-12">{error}</div>}
        <div className="wf-modal-acts">
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {busy ? "Saving…" : "Create offer"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
