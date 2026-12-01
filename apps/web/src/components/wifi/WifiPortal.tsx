"use client";

import { useState, useTransition } from "react";
import { submitWifiLogin, wifiForgetMe, wifiQuickConnect, type PortalResult } from "@/lib/actions/wifi-portal";
import type { WifiSettings } from "@/lib/wifi/types";
import { PortalFields, type PortalValues } from "@/components/wifi/PortalFields";
import { PIcon, PortalHero, PortalPerks } from "@/components/wifi/PortalHero";

const AFTER_LABEL: Record<WifiSettings["after_connect"], string> = {
  google_review: "Leave us a Google review",
  instagram: "Follow us on Instagram",
  website: "Visit our website",
  nothing: "",
};
const AFTER_ICON: Record<WifiSettings["after_connect"], string> = {
  google_review: "m12 2 3.1 6.3 6.9 1-5 4.9 1.2 6.8L12 17.8 5.8 21l1.2-6.8-5-4.9 6.9-1z",
  instagram: "M7 3h10a4 4 0 0 1 4 4v10a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V7a4 4 0 0 1 4-4zM12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM17.5 6.5h.01",
  website: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18",
  nothing: "",
};

export function WifiPortal({
  code,
  brandName,
  logoUrl,
  storeName,
  ssid,
  dial,
  settings,
  afterLink,
  known,
  continueUrl,
}: {
  code: string;
  brandName: string;
  logoUrl: string | null;
  storeName: string;
  ssid: string;
  dial: string;
  settings: WifiSettings;
  afterLink: string | null;
  known: { firstName: string } | null;
  continueUrl: string | null;
}) {
  const [values, setValues] = useState<PortalValues>({});
  const [consent, setConsent] = useState(false);
  const [terms, setTerms] = useState(false);
  const [error, setError] = useState<{ text: string; field?: string } | null>(null);
  const [done, setDone] = useState<Extract<PortalResult, { ok: true }> | null>(null);
  const [remembered, setRemembered] = useState(known);
  const [pending, start] = useTransition();

  const finish = (r: PortalResult) => {
    if (r.ok) {
      setDone(r);
      setError(null);
    } else setError({ text: r.error, field: r.field });
  };

  const hero = <PortalHero brandName={brandName} logoUrl={logoUrl} storeName={storeName} ssid={ssid} />;
  const hours = settings.session_hours;
  const foot = (
    <footer className="wp-foot">
      <PIcon d="shield" size={12} /> Secure login · Powered by <b>BrandGills</b>
    </footer>
  );

  if (done) {
    const first = done.firstName;
    const hasAfter = !!afterLink && settings.after_connect !== "nothing";
    return (
      <main className="wp-page">
        {hero}
        <div className="wp-card wp-center wp-success">
          <span className="wp-ok" aria-hidden>
            <svg viewBox="0 0 24 24">
              <path d="M20 6 9 17l-5-5" />
            </svg>
          </span>
          <h1>{done.returning && first ? `Welcome back, ${first}` : first ? `You're online, ${first}` : "You're online"}</h1>
          <p>Enjoy the free WiFi at {storeName}.</p>
          <div className="wp-stats">
            <div>
              <b>{hours >= 24 ? "All day" : `${hours} h`}</b>
              <small>Free WiFi</small>
            </div>
            <div>
              <b>{done.visits > 1 ? `#${done.visits}` : "1st"}</b>
              <small>Visit</small>
            </div>
            <div>
              <b>{ssid.length > 12 ? `${ssid.slice(0, 11)}…` : ssid}</b>
              <small>Network</small>
            </div>
          </div>
          {hasAfter && (
            <a className="wp-cta" href={afterLink!} target="_blank" rel="noopener noreferrer">
              <span className="wp-cta-ic">
                <PIcon d={AFTER_ICON[settings.after_connect]} size={18} />
              </span>
              <span>
                <b>{AFTER_LABEL[settings.after_connect]}</b>
                <small>Takes less than a minute</small>
              </span>
              <span className="wp-cta-go" aria-hidden>
                ›
              </span>
            </a>
          )}
          {continueUrl && (
            <a className={`wp-btn${hasAfter ? " ghost" : ""}`} href={continueUrl}>
              Continue browsing <span className="wp-arrow" aria-hidden>→</span>
            </a>
          )}
        </div>
        {foot}
      </main>
    );
  }

  if (remembered) {
    return (
      <main className="wp-page">
        {hero}
        <div className="wp-card wp-center">
          <span className="wp-avatar">{(remembered.firstName || brandName).slice(0, 1).toUpperCase()}</span>
          <h1>{remembered.firstName ? `Welcome back, ${remembered.firstName}` : "Welcome back"}</h1>
          <p>We remember you on this phone. One tap and you are online at {storeName}.</p>
          {error && (
            <div className="wp-err" role="alert">
              {error.text}
            </div>
          )}
          <button type="button" className="wp-btn" disabled={pending} onClick={() => start(async () => finish(await wifiQuickConnect(code)))}>
            {pending ? <span className="wp-spin" aria-hidden /> : <PIcon d="wifi" size={18} />}
            {pending ? "Connecting…" : "Connect"}
          </button>
          <button
            type="button"
            className="wp-link"
            disabled={pending}
            onClick={() =>
              start(async () => {
                await wifiForgetMe(code);
                setRemembered(null);
                setError(null);
              })
            }
          >
            Not you? Fill in the form
          </button>
        </div>
        {foot}
      </main>
    );
  }

  return (
    <main className="wp-page">
      {hero}
      <form
        className="wp-card"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          start(async () => finish(await submitWifiLogin(code, values, consent, terms)));
        }}
      >
        <div className="wp-head">
          <h1>{settings.welcome_title || "Free WiFi"}</h1>
          <p>{settings.welcome_text || `Fill in a few details to connect to ${ssid}.`}</p>
          <PortalPerks hours={hours} />
        </div>
        <PortalFields fields={settings.fields} dial={dial} values={values} errorField={error?.field} onChange={(id, v) => setValues((s) => ({ ...s, [id]: v }))} />
        <div className="wp-checks">
          <label className={`wp-check${consent ? " on" : ""}`}>
            <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
            <span>Send me offers from {brandName} (you can stop them any time)</span>
          </label>
          <label className={`wp-check${terms ? " on" : ""}${error?.field === "terms" ? " bad" : ""}`}>
            <input type="checkbox" checked={terms} onChange={(e) => setTerms(e.target.checked)} />
            <span>I accept the WiFi terms and agree that {brandName} saves these details to run its WiFi and offers.</span>
          </label>
        </div>
        {error && (
          <div className="wp-err" role="alert">
            {error.text}
          </div>
        )}
        <button type="submit" className="wp-btn" disabled={pending}>
          {pending ? <span className="wp-spin" aria-hidden /> : <PIcon d="wifi" size={18} />}
          {pending ? "Connecting…" : "Connect to WiFi"}
          {!pending && (
            <span className="wp-arrow" aria-hidden>
              →
            </span>
          )}
        </button>
      </form>
      {foot}
    </main>
  );
}
