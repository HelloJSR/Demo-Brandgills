"use client";

import { useState, type FormEvent } from "react";
import { Icon } from "@/components/icons/Icon";
import { ME, type Member } from "./data";

// Temporary prototype — the "login details sent" view and the new agent's
// first sign-in with a forced password reset.

export function SentView({ member, sponsorName, onClose, onPreviewLogin }: { member: Member; sponsorName: string; onClose: () => void; onPreviewLogin: () => void }) {
  return (
    <div className="stx-sent">
      <div className="stx-sent-head">
        <span className="stx-sent-ok">
          <Icon name="check" size={22} />
        </span>
        <div>
          <b>{member.name} is in your team</b>
          <small>Reporting to {sponsorName}. Their login e-mail is on its way.</small>
        </div>
      </div>
      <div className="stx-mail">
        <div className="stx-mail-meta">
          <span>
            <b>From</b> BrandGills &lt;team@brandgills.com&gt;
          </span>
          <span>
            <b>To</b> {member.email}
          </span>
          <span>
            <b>Subject</b> Welcome to the BrandGills sales team — your login
          </span>
        </div>
        <div className="stx-mail-body">
          <div className="stx-mail-brand">
            BrandGills<i>.</i>
          </div>
          <p>Hi {member.name.split(" ")[0]},</p>
          <p>{ME.name} has added you to their BrandGills sales team. Use the details below to sign in — you&apos;ll set your own password straight away.</p>
          <div className="stx-mail-creds">
            <div>
              <small>Login</small>
              <b>brandgills.com/login</b>
            </div>
            <div>
              <small>E-mail</small>
              <b>{member.email}</b>
            </div>
            <div>
              <small>One-time password</small>
              <b className="otp">{member.otp}</b>
            </div>
          </div>
          <span className="stx-mail-btn">Sign in to BrandGills</span>
          <p className="stx-mail-small">This password works once and expires in 72 hours. BrandGills will never ask you for it.</p>
        </div>
      </div>
      <div className="stx-wiz-foot">
        <button type="button" className="btn btn-secondary" onClick={onClose}>
          Done
        </button>
        <button type="button" className="btn btn-gold" onClick={onPreviewLogin}>
          <Icon name="eye" size={14} /> Preview their first login
        </button>
      </div>
    </div>
  );
}

/** The new agent's first sign-in: one-time password, then a reset they can't skip. */
export function FirstLoginPreview({ member, onDone, onClose }: { member: Member; onDone: () => void; onClose: () => void }) {
  const [step, setStep] = useState<"login" | "reset" | "done">("login");
  const [otp, setOtp] = useState("");
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [show, setShow] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const rules = [
    { ok: pw.length >= 8, label: "8+ characters" },
    { ok: /[A-Z]/.test(pw), label: "A capital letter" },
    { ok: /\d/.test(pw), label: "A number" },
    { ok: pw.length > 0 && pw !== member.otp, label: "Not the one-time password" },
  ];
  const score = rules.filter((r) => r.ok).length + (pw.length >= 12 ? 1 : 0) + (/[^A-Za-z0-9]/.test(pw) ? 1 : 0);
  const strength = score >= 6 ? "Strong" : score >= 4 ? "Good" : score >= 2 ? "Weak" : "Too weak";
  const signIn = (e: FormEvent) => {
    e.preventDefault();
    if (otp.trim() !== member.otp) return setError("That one-time password isn't right. Check the e-mail and try again.");
    setError(null);
    setStep("reset");
  };
  const save = (e: FormEvent) => {
    e.preventDefault();
    if (!rules.every((r) => r.ok)) return setError("Choose a password that meets every rule.");
    if (pw !== pw2) return setError("The two passwords don't match.");
    setError(null);
    setStep("done");
  };
  return (
    <div className="stx-fl" role="dialog" aria-label="First login preview">
      <div className="stx-fl-frame">
        <div className="stx-fl-bar">
          <span>
            <Icon name="eye" size={12} /> Preview — what {member.name.split(" ")[0]} sees
          </span>
          <button type="button" className="icon-btn" aria-label="Close preview" onClick={onClose}>
            <Icon name="close" size={15} />
          </button>
        </div>
        <div className="stx-fl-split">
          <aside className="stx-fl-side">
            <div className="stx-fl-logo">
              BrandGills<i>.</i>
            </div>
            <h3>Welcome to the sales team</h3>
            <p>Your referral link, customers, commissions and team — all in one place.</p>
            <ol>
              <li className={step === "login" ? "is-now" : "is-done"}>
                <span>{step === "login" ? 1 : <Icon name="check" size={11} />}</span> Sign in with your one-time password
              </li>
              <li className={step === "reset" ? "is-now" : step === "done" ? "is-done" : ""}>
                <span>{step === "done" ? <Icon name="check" size={11} /> : 2}</span> Set your own password
              </li>
              <li className={step === "done" ? "is-now" : ""}>
                <span>3</span> Start selling
              </li>
            </ol>
          </aside>
          <div className="stx-fl-main">
            {step === "login" && (
              <form onSubmit={signIn} className="stx-fl-form">
                <h3>Sign in</h3>
                {error && <div className="auth-error">{error}</div>}
                <div className="field">
                  <label htmlFor="fl_email">E-mail</label>
                  <input id="fl_email" type="email" value={member.email ?? ""} readOnly />
                </div>
                <div className="field">
                  <label htmlFor="fl_otp">One-time password</label>
                  <input id="fl_otp" type="text" value={otp} onChange={(e) => setOtp(e.target.value)} placeholder="From your welcome e-mail" autoComplete="off" />
                  <button type="button" className="stx-fl-fill" onClick={() => setOtp(member.otp ?? "")}>
                    Fill from e-mail (prototype)
                  </button>
                </div>
                <button type="submit" className="btn btn-gold btn-block">
                  Sign in
                </button>
              </form>
            )}
            {step === "reset" && (
              <form onSubmit={save} className="stx-fl-form">
                <div className="stx-fl-lock">
                  <Icon name="lock" size={16} />
                  <span>
                    <b>Set your own password to continue</b>
                    <small>Your one-time password has expired now. Nothing else opens until you choose a new one.</small>
                  </span>
                </div>
                {error && <div className="auth-error">{error}</div>}
                <div className="field">
                  <label htmlFor="fl_pw">New password</label>
                  <div className="stx-pw">
                    <input id="fl_pw" type={show ? "text" : "password"} value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="new-password" />
                    <button type="button" onClick={() => setShow(!show)} aria-label={show ? "Hide password" : "Show password"}>
                      <Icon name={show ? "eyeOff" : "eye"} size={14} />
                    </button>
                  </div>
                  <div className={`stx-meter s-${Math.min(score, 6)}`}>
                    <i />
                    <small>{pw ? strength : "Strength"}</small>
                  </div>
                </div>
                <div className="field">
                  <label htmlFor="fl_pw2">Confirm new password</label>
                  <input id="fl_pw2" type={show ? "text" : "password"} value={pw2} onChange={(e) => setPw2(e.target.value)} autoComplete="new-password" />
                </div>
                <ul className="stx-rules">
                  {rules.map((r) => (
                    <li key={r.label} className={r.ok ? "ok" : ""}>
                      <Icon name={r.ok ? "check" : "close"} size={11} /> {r.label}
                    </li>
                  ))}
                </ul>
                <button type="submit" className="btn btn-gold btn-block">
                  Save password &amp; continue
                </button>
                <p className="stx-fl-note">There&apos;s no skip — every other page stays locked until this is done.</p>
              </form>
            )}
            {step === "done" && (
              <div className="stx-fl-done">
                <span className="stx-sent-ok big">
                  <Icon name="check" size={26} />
                </span>
                <h3>You&apos;re all set</h3>
                <p>From now on {member.name.split(" ")[0]} signs in with the password they just chose and lands on the Sales dashboard.</p>
                <button type="button" className="btn btn-gold" onClick={onDone}>
                  Finish preview
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
