"use client";

import { useEffect, useState, type ReactNode } from "react";
import QRCode from "qrcode";
import { Icon, type IconName } from "@/components/icons/Icon";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { PortalFields } from "@/components/wifi/PortalFields";
import { PIcon, PhoneStatus, PortalHero, PortalPerks } from "@/components/wifi/PortalHero";
import { portalPath, wifiQrText, type WifiOutlet, type WifiSettings } from "@/lib/wifi/types";

type Store = Pick<WifiOutlet, "code" | "name" | "ssid" | "wifi_password">;

const STEPS: { title: string; sub: string; icon: IconName }[] = [
  { title: "Scan the QR", sub: "The phone camera offers to join the WiFi", icon: "qr" },
  { title: "Join the WiFi", sub: "One tap on Join, no password to type", icon: "wifi" },
  { title: "Fill the form", sub: "Your login page opens on its own", icon: "edit" },
  { title: "Online", sub: "Internet is on, plus your link", icon: "checkCircle" },
  { title: "Saved for you", sub: "The visit shows in your dashboard", icon: "users" },
];

/**
 * WiFi Marketing → Customer flow: what a guest sees, step by step, with this
 * brand's real QR, login form and after-connect link.
 */
export function WifiFlow({
  stores,
  brandName,
  logoUrl,
  dial,
  settings,
  afterLabel,
  sessionLabel,
}: {
  stores: Store[];
  brandName: string;
  logoUrl: string | null;
  dial: string;
  settings: WifiSettings;
  afterLabel: string | null;
  sessionLabel: string;
}) {
  const [step, setStep] = useState(0);
  const [returning, setReturning] = useState(false);
  const [code, setCode] = useState(stores[0]?.code ?? "");
  const [qr, setQr] = useState<string | null>(null);
  const store = stores.find((s) => s.code === code) ?? stores[0] ?? null;
  const canRemember = settings.remember_days > 0;
  const skip = (i: number) => returning && i === 2;

  useEffect(() => {
    if (!store) return;
    let live = true;
    QRCode.toDataURL(wifiQrText(store), { width: 360, margin: 1, color: { dark: "#111111", light: "#ffffff" } }).then(
      (u) => live && setQr(u),
      () => live && setQr(null),
    );
    return () => {
      live = false;
    };
  }, [store]);

  const go = (n: number) => setStep(Math.max(0, Math.min(STEPS.length - 1, returning && n === 2 ? (n > step ? 3 : 1) : n)));
  const ssid = store?.ssid ?? "Your store WiFi";
  const storeName = store?.name ?? "Your store";

  const explain: { title: string; body: ReactNode }[] = [
    { title: "What's on the table", body: <p>A small poster with your store&apos;s <b>WiFi QR code</b>. The phone camera offers to join straight away. Every store has its own QR, so you always know where the guest is.</p> },
    { title: "Joining", body: <p>The WiFi needs no password from the guest{store?.wifi_password ? " (it is inside the QR)" : ""}. The store router sends every new phone to your BrandGills login page.</p> },
    {
      title: "Your login page",
      body: (
        <p>
          It opens <b>on its own</b> with your logo and the questions you set in <b>WiFi login page</b>.
          {canRemember ? ` Guests who filled it in the last ${settings.remember_days} days skip it.` : ""}
        </p>
      ),
    },
    { title: "Online", body: <p>BrandGills lets this phone online for <b>{sessionLabel}</b>.{afterLabel ? <> Then the page shows <b>{afterLabel}</b>.</> : null}</p> },
    {
      title: "Saved for you",
      body: (
        <ul className="wf-flow-list">
          <li><Icon name="check" size={13} /> Guest added, or matched by mobile number</li>
          <li><Icon name="check" size={13} /> Answers to every question saved</li>
          <li><Icon name="check" size={13} /> Visit saved: store, date, time and visit number</li>
          <li><Icon name="check" size={13} /> Shows in Dashboard, Customers and Statistics</li>
        </ul>
      ),
    },
  ];

  return (
    <div className="wf-flow">
      <div className="wf-flow-side">
        {stores.length > 1 && (
          <div className="field">
            <label>Store</label>
            <CustomSelect value={code} onChange={(v) => (setCode(v), setStep(0))} options={stores.map((s) => ({ value: s.code, label: s.name }))} ariaLabel="Store" icon="building" />
          </div>
        )}
        <div className="wf-fsteps">
          {STEPS.map((s, i) => (
            <button type="button" key={s.title} className={`wf-fstep${i === step ? " on" : ""}${i < step ? " done" : ""}${skip(i) ? " skip" : ""}`} onClick={() => !skip(i) && setStep(i)} disabled={skip(i)}>
              <span className="n">{i < step ? <Icon name="check" size={12} /> : i + 1}</span>
              <span>
                <b>{s.title}</b>
                <small>{skip(i) ? "Skipped: phone remembered" : s.sub}</small>
              </span>
            </button>
          ))}
        </div>
        {canRemember && (
          <label className="wf-dup">
            <span>
              <b>Returning guest</b>
              <br />
              Filled the form before
            </span>
            <button type="button" role="switch" aria-checked={returning} className={`wf-switch${returning ? " on" : ""}`} onClick={() => (setReturning((v) => !v), setStep(0))} />
          </label>
        )}
        <div className="wf-flow-nav">
          <button type="button" className="btn btn-secondary" disabled={step === 0} onClick={() => go(step - 1)}>
            Back
          </button>
          <button type="button" className="btn btn-primary" onClick={() => (step === STEPS.length - 1 ? setStep(0) : go(step + 1))}>
            {step === STEPS.length - 1 ? "Start again" : "Next"}
          </button>
        </div>
      </div>

      <div className="wf-phone wf-flow-phone" aria-label="What the guest sees">
        <div className="wf-screen">
        <PhoneStatus />
        {step <= 1 ? (
          <div className="wf-cam">
            <div className="wf-cam-card">
              <b>Free WiFi</b>
              <small>Scan to connect</small>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <span className="wf-cam-qr">{qr ? <img src={qr} alt="" /> : null}</span>
              <small>
                {brandName} · {storeName}
              </small>
            </div>
            {step === 0 ? (
              <button type="button" className="wf-cam-banner" onClick={() => go(1)}>
                <Icon name="wifi" size={18} />
                <span>
                  <b>Wi-Fi QR code</b>
                  Join &quot;{ssid}&quot; network
                </span>
              </button>
            ) : (
              <div className="wf-cam-dim">
                <div className="wf-cam-alert">
                  <div>
                    <b>Join Wi-Fi Network</b>
                    <p>Join &quot;{ssid}&quot;?</p>
                  </div>
                  <div className="acts">
                    <button type="button" onClick={() => go(0)}>
                      Cancel
                    </button>
                    <button type="button" onClick={() => go(2)}>
                      Join
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        ) : (
          <>
            <div className="wf-prev">
              <PortalHero brandName={brandName} logoUrl={logoUrl} storeName={storeName} ssid={ssid} />
              {step === 2 ? (
                <div className="wp-card">
                  <div className="wp-head">
                    <h1>{settings.welcome_title || "Free WiFi"}</h1>
                    <p>{settings.welcome_text || "Fill in a few details to connect."}</p>
                    <PortalPerks hours={settings.session_hours} />
                  </div>
                  <PortalFields fields={settings.fields} dial={dial} values={{}} preview />
                  <div className="wp-checks">
                    <label className="wp-check">
                      <input type="checkbox" disabled />
                      <span>Send me offers from {brandName}</span>
                    </label>
                    <label className="wp-check">
                      <input type="checkbox" disabled />
                      <span>I accept the WiFi terms</span>
                    </label>
                  </div>
                  <button type="button" className="wp-btn" onClick={() => go(3)}>
                    <PIcon d="wifi" size={18} />
                    Connect to WiFi
                    <span className="wp-arrow" aria-hidden>
                      →
                    </span>
                  </button>
                </div>
              ) : step === 3 ? (
                <div className="wp-card wp-center wp-success">
                  <span className="wp-ok" aria-hidden>
                    <svg viewBox="0 0 24 24">
                      <path d="M20 6 9 17l-5-5" />
                    </svg>
                  </span>
                  <h1>{returning ? "Welcome back" : "You're online"}</h1>
                  <p>Enjoy {sessionLabel} of free WiFi at {brandName}.</p>
                  {afterLabel && (
                    <span className="wp-cta">
                      <span className="wp-cta-ic">
                        <Icon name="star" size={17} />
                      </span>
                      <span>
                        <b>{afterLabel}</b>
                        <small>Takes less than a minute</small>
                      </span>
                      <span className="wp-cta-go" aria-hidden>
                        ›
                      </span>
                    </span>
                  )}
                </div>
              ) : (
                <div className="wp-card wp-center">
                  <span className="wp-avatar">
                    <Icon name="checkCircle" size={22} />
                  </span>
                  <h1>Visit saved</h1>
                  <p>
                    This visit is now in your WiFi dashboard under {storeName}
                    {store ? ` (${store.code})` : ""}.
                  </p>
                </div>
              )}
            </div>
          </>
        )}
        </div>
      </div>

      <div className="card wf-card wf-flow-explain">
        <div className="wf-card-h">
          <div>
            <h3>{explain[step].title}</h3>
            <p>
              Step {step + 1} of {STEPS.length}
            </p>
          </div>
        </div>
        <div className="wf-note wf-flow-body">{explain[step].body}</div>
        {store && (
          <a className="btn btn-secondary btn-block" href={portalPath(store.code)} target="_blank" rel="noopener noreferrer">
            <Icon name="external" size={14} /> Try the real login page
          </a>
        )}
      </div>
    </div>
  );
}
