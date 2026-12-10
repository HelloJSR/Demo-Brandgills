"use client";

import { useEffect, useState, useTransition } from "react";
import { Icon } from "@/components/icons/Icon";
import { Modal } from "@/components/ui/Modal";
import { checkWifiOutletLogin, saveWifiOutletSetup } from "@/lib/actions/wifi";
import { ROUTERS, type WifiOutlet } from "@/lib/wifi/types";
import { ROUTER_GUIDES, SETUP_STEPS, routerGuide, type RouterStep } from "@/lib/wifi/upgrades";

const STEPS = ["Choose router", "Follow the steps", "Test it"];

function Mock({ router, step, store, link, garden }: { router: string; step: RouterStep; store: string; link: string; garden: string }) {
  const m = step.mock;
  const fill = (v: string) => v.replace("{link}", link).replace("{garden}", garden);
  return (
    <div className="wf-mock" aria-hidden="true">
      <div className="wf-mock-bar">
        <i />
        <i />
        <i />
        <span>{router}</span>
      </div>
      <div className="wf-mock-body">
        <div className="wf-mock-side">
          {m.menu.map((s) => (
            <span key={s} className={s === m.active ? "on" : ""}>
              {s}
            </span>
          ))}
        </div>
        <div className="wf-mock-main">
          <div className="wf-mock-crumb">{m.crumb.replace("{store}", store)}</div>
          {m.kind === "btn" ? (
            <span className="wf-mock-btn">{m.label}</span>
          ) : (
            <div className="wf-mock-field">
              <label>{m.label}</label>
              <div className="wf-mock-in">{fill(m.value ?? "")}</div>
            </div>
          )}
          <span className="wf-mock-hint">
            <Icon name="chevronUp" size={12} />
            {m.kind === "btn" ? "Click here" : (m.value ?? "").startsWith("{") ? "Paste the copied text here" : "Choose this"}
          </span>
        </div>
      </div>
    </div>
  );
}

/**
 * Router setup for one store: pick the router, follow its 4 steps (ticks are
 * saved), then wait for a real guest login at this store.
 */
export function WifiRouterWizard({
  outlet,
  link,
  garden,
  canEdit,
  onClose,
  onSaved,
}: {
  outlet: WifiOutlet;
  link: string;
  garden: string;
  canEdit: boolean;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const known = ROUTERS.includes(outlet.router) ? outlet.router : "Other";
  const [step, setStep] = useState((outlet.setup_steps ?? 0) > 0 ? 1 : 0);
  const [router, setRouter] = useState(known);
  const [done, setDone] = useState(outlet.setup_steps ?? 0);
  const [found, setFound] = useState<string | null>(null);
  const [copied, setCopied] = useState("");
  const [error, setError] = useState("");
  const [busy, start] = useTransition();
  // Logins from 5 minutes before the guide was opened count as the test.
  const [since] = useState(() => new Date(Date.now() - 5 * 60000).toISOString());
  const guide = routerGuide(router);

  // Step 3: look for a real login at this store every few seconds.
  useEffect(() => {
    if (step !== 2 || found) return;
    let live = true;
    const tick = async () => {
      const r = await checkWifiOutletLogin(outlet.id, since).catch(() => ({ found: false as const }));
      if (live && r.found && "at" in r) setFound(r.at ?? new Date().toISOString());
    };
    void tick();
    const t = setInterval(tick, 5000);
    return () => {
      live = false;
      clearInterval(t);
    };
  }, [step, found, outlet.id, since]);

  const copy = (text: string) => {
    void navigator.clipboard?.writeText(text);
    setCopied(text);
    setTimeout(() => setCopied(""), 1500);
  };
  const persist = (close: boolean) =>
    start(async () => {
      setError("");
      if (!canEdit) return close ? onClose() : undefined;
      const r = await saveWifiOutletSetup(outlet.id, router, found ? SETUP_STEPS : done);
      if (!r.ok) return setError(r.error);
      if (close) onSaved(found ? `${outlet.name} is connected` : (r.message ?? "Saved"));
    });

  return (
    <Modal open onClose={onClose} title={`Router setup · ${outlet.name}`} wide>
      <div className="wf-steps">
        {STEPS.map((t, i) => (
          <div key={t} className={`wf-st${i === step ? " on" : ""}${i < step ? " done" : ""}`}>
            <span className="n">{i < step ? <Icon name="check" size={11} /> : i + 1}</span>
            <span>{t}</span>
          </div>
        ))}
      </div>

      {step === 0 && (
        <>
          <p className="wf-note mb-12">Which router is at {outlet.name}? You&apos;ll get the exact steps for it.</p>
          <div className="wf-routers">
            {ROUTERS.map((n) => {
              const g = ROUTER_GUIDES[n] ?? ROUTER_GUIDES.Other;
              return (
                <button type="button" key={n} className={`wf-rt${router === n ? " on" : ""}`} onClick={() => setRouter(n)}>
                  <span className="wf-tile">
                    <Icon name="wifi" size={16} />
                  </span>
                  <b>{n}</b>
                  <small>{g.sub}</small>
                  <span className="wf-lv">{g.level}</span>
                </button>
              );
            })}
          </div>
        </>
      )}

      {step === 1 && (
        <>
          <div className="wf-checks">
            {guide.steps.map((s, i) => {
              const on = i < done;
              return (
                <div className={`wf-ck${on ? " done" : ""}`} key={s.title}>
                  <label className="wf-ck-h">
                    <input type="checkbox" checked={on} onChange={(e) => setDone(e.target.checked ? Math.max(done, i + 1) : i)} />
                    <b>
                      {i + 1}. {s.title}
                    </b>
                  </label>
                  <small>{s.text}</small>
                  {s.copy && (
                    <div className="wf-copyrow">
                      <code>{s.copy === "portal" ? link : garden}</code>
                      <button type="button" className="btn btn-secondary btn-sm" onClick={() => copy(s.copy === "portal" ? link : garden)}>
                        <Icon name={copied === (s.copy === "portal" ? link : garden) ? "check" : "copy"} size={13} /> {copied === (s.copy === "portal" ? link : garden) ? "Copied" : "Copy"}
                      </button>
                    </div>
                  )}
                  <Mock router={router} step={s} store={outlet.name} link={link} garden={garden} />
                </div>
              );
            })}
          </div>
          <p className="wf-note mt-8">Stuck? BrandGills support can do this with you on a call.</p>
        </>
      )}

      {step === 2 && (
        <div className="wf-testbox">
          {found ? (
            <>
              <div className="wf-radar ok">
                <Icon name="check" size={26} />
              </div>
              <h4>{outlet.name} is connected</h4>
              <p>
                A guest just logged in through the BrandGills page. From now on every visit at this store is saved under <b className="wf-code">{outlet.code}</b>.
              </p>
            </>
          ) : (
            <>
              <div className="wf-radar">
                <Icon name="wifi" size={26} />
              </div>
              <h4>Waiting for the first login…</h4>
              <p>
                Join <b>{outlet.ssid}</b> on your phone. The BrandGills page should open by itself. Fill it in, and this screen turns green.
              </p>
              <a className="btn btn-secondary btn-sm" href={link} target="_blank" rel="noopener noreferrer">
                <Icon name="external" size={13} /> Open the login page
              </a>
            </>
          )}
        </div>
      )}

      {error && <div className="form-err mt-8">{error}</div>}
      <div className="wf-modal-acts">
        {step > 0 && (
          <button type="button" className="btn btn-secondary wf-left" onClick={() => setStep(step - 1)}>
            Back
          </button>
        )}
        {step === 1 && (
          <span className="wf-note wf-mid">
            {done}/{SETUP_STEPS} done
          </span>
        )}
        {step < 2 ? (
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              if (step === 1) persist(false);
              setStep(step + 1);
            }}
          >
            Next
          </button>
        ) : (
          <button type="button" className="btn btn-primary" disabled={busy} onClick={() => persist(true)}>
            {found ? "Done" : "Save and close"}
          </button>
        )}
      </div>
    </Modal>
  );
}
