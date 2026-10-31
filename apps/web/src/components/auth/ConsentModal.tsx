"use client";

import { useEffect, useState } from "react";
import { Icon } from "@/components/icons/Icon";
import type { LegalDoc, LegalKey } from "@/lib/legal-docs";

const TABS: { key: LegalKey; label: string; url: string }[] = [
  { key: "terms", label: "Terms of Service", url: "https://brandgills.ai/terms-of-service/" },
  { key: "privacy", label: "Privacy Policy", url: "https://brandgills.ai/privacy-policy/" },
];

/**
 * The consent step of sign-up: shows the Terms of Service and Privacy Policy;
 * ticking "I agree" closes it and carries on with creating the account.
 */
export function ConsentModal({
  open,
  docs,
  onAgree,
  onClose,
}: {
  open: boolean;
  /** null while loading; a missing document shows a link to read it on the website. */
  docs: Partial<Record<LegalKey, LegalDoc | null>> | null;
  onAgree: () => void;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<LegalKey>("terms");

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    // The page behind stays still while the documents scroll.
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
    };
  }, [open, onClose]);

  if (!open) return null;
  const doc = docs?.[tab];
  const current = TABS.find((t) => t.key === tab)!;

  return (
    <div className="overlay consent-overlay" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="consent-modal" role="dialog" aria-modal="true" aria-labelledby="consent-title">
        <div className="consent-head">
          <div>
            <h3 id="consent-title">Before you create your account</h3>
            <p>Please read and accept our Terms of Service and Privacy Policy.</p>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <Icon name="close" size={16} />
          </button>
        </div>

        <div className="consent-tabs" role="tablist">
          {TABS.map((t) => (
            <button key={t.key} type="button" role="tab" aria-selected={tab === t.key} className={tab === t.key ? "on" : ""} onClick={() => setTab(t.key)}>
              {t.label}
            </button>
          ))}
        </div>

        <div className="consent-doc" key={tab}>
          {docs === null ? (
            <div className="consent-loading">
              <span className="spinner" /> Loading {current.label}…
            </div>
          ) : doc ? (
            <>
              {doc.updated && <p className="consent-updated">Last updated {doc.updated}</p>}
              <div className="legal-doc" dangerouslySetInnerHTML={{ __html: doc.html }} />
            </>
          ) : (
            <div className="consent-loading">
              Couldn&apos;t load the {current.label} here.{" "}
              <a href={current.url} target="_blank" rel="noopener noreferrer">
                Read it on brandgills.ai
              </a>
              .
            </div>
          )}
        </div>

        <div className="consent-foot">
          <label className="checkbox-row consent-check">
            <input type="checkbox" onChange={(e) => e.target.checked && onAgree()} />
            <span>
              I have read and agree to the{" "}
              <a href={TABS[0].url} target="_blank" rel="noopener noreferrer">
                Terms of Service
              </a>{" "}
              and{" "}
              <a href={TABS[1].url} target="_blank" rel="noopener noreferrer">
                Privacy Policy
              </a>
            </span>
          </label>
        </div>
      </div>
    </div>
  );
}
