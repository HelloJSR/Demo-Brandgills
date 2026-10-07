"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Icon } from "@/components/icons/Icon";
import { Modal } from "@/components/ui/Modal";
import { VERIFICATION_PATH, isGateAllowedPath, type GateStatus } from "@/lib/creator-gate";

const WELCOME_KEY = "bg_creator_welcome_seen";

type Popup = "welcome" | "lock" | null;

/**
 * Shown for a creator who isn't verified yet. Every link to another creator
 * section stays clickable but opens a polite popup instead of navigating (the
 * server also blocks the pages, so typing the address doesn't get around it),
 * and a welcome popup greets them the first time they come in.
 */
export function VerificationGate({ status, name }: { status: GateStatus; name: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const [popup, setPopup] = useState<Popup>(null);
  const underReview = status === "pending";

  // Welcome once per browser session, only while documents are still to be sent.
  useEffect(() => {
    if (underReview) return;
    try {
      if (sessionStorage.getItem(WELCOME_KEY)) return;
      sessionStorage.setItem(WELCOME_KEY, "1");
    } catch {
      /* storage blocked — greet on every load instead */
    }
    setPopup("welcome");
  }, [underReview]);

  // Any click on a link to another creator section opens the "locked" popup.
  useEffect(() => {
    function onClick(e: MouseEvent) {
      if (e.defaultPrevented || e.button !== 0) return;
      const a = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a || (a.target && a.target !== "_self")) return;
      let url: URL;
      try {
        url = new URL(a.href, window.location.href);
      } catch {
        return;
      }
      if (url.origin !== window.location.origin) return;
      if (!url.pathname.startsWith("/creator") || isGateAllowedPath(url.pathname)) return;
      e.preventDefault();
      e.stopPropagation();
      setPopup("lock");
    }
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, []);

  function goToVerification() {
    setPopup(null);
    if (!isGateAllowedPath(pathname)) router.push(VERIFICATION_PATH);
  }

  const first = name.split(" ")[0] || "there";

  return (
    <>
      <Modal open={popup === "welcome"} onClose={() => setPopup(null)} title="Welcome to BrandGills">
        <div className="vg-popup">
          <span className="vg-popup-icon">
            <Icon name="shield" size={26} />
          </span>
          <h3>Welcome, {first}!</h3>
          <p>We&apos;re glad to have you. To keep brands and creators safe, every creator is verified before getting started.</p>
          <p>
            You&apos;ll be able to access <b>all sections</b> once you submit your verification documents and our team approves your profile.
          </p>
          <ul className="vg-steps">
            <li>
              <span>1</span> Upload the documents listed for your country
            </li>
            <li>
              <span>2</span> Submit them for review
            </li>
            <li>
              <span>3</span> We review within 2 working days and unlock your panel
            </li>
          </ul>
          <div className="vg-popup-actions">
            <button type="button" className="btn btn-gold" onClick={goToVerification}>
              Submit documents <Icon name="arrowRight" size={15} />
            </button>
          </div>
        </div>
      </Modal>

      <Modal open={popup === "lock"} onClose={() => setPopup(null)} title={underReview ? "Your profile is under review" : "Complete your verification"}>
        <div className="vg-popup">
          <span className="vg-popup-icon">
            <Icon name={underReview ? "clock" : "lock"} size={26} />
          </span>
          {underReview ? (
            <>
              <h3>Your profile is under review</h3>
              <p>Thank you for submitting your documents. The BrandGills team will review your profile within 2 working days and get back to you.</p>
              <p>This section opens as soon as your profile is approved. You&apos;ll be notified right away.</p>
            </>
          ) : (
            <>
              <h3>This section is locked for now</h3>
              <p>
                {status === "rejected"
                  ? "Your documents need a quick fix before we can approve your profile. Please update them and submit again."
                  : "Submit your verification documents to unlock every section. It only takes a couple of minutes."}
              </p>
            </>
          )}
          <div className="vg-popup-actions">
            <button type="button" className="btn btn-secondary" onClick={() => setPopup(null)}>
              Close
            </button>
            <button type="button" className="btn btn-gold" onClick={goToVerification}>
              {underReview ? "View status" : "Go to verification"}
            </button>
          </div>
        </div>
      </Modal>
    </>
  );
}
