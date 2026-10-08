"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Icon } from "@/components/icons/Icon";
import { Modal } from "@/components/ui/Modal";
import { isGeneralPath, membershipPathFor } from "@/lib/brand-membership";
import { BRAND_VERIFICATION_PATH, VERIFICATION_PATH, isGatePathAllowed, type GateStatus } from "@/lib/creator-gate";
import { isAgencyPath, toAgencyPath, toBrandPath } from "@/lib/portal-path";

type Portal = "creator" | "brand";

type Popup = "welcome" | "lock" | null;

/**
 * Shown for a creator who isn't verified yet. Every link to another creator
 * section stays clickable but opens a polite popup instead of navigating (the
 * server also blocks the pages, so typing the address doesn't get around it),
 * and a welcome popup greets them the first time they come in.
 */
export function VerificationGate({ status, name, portal = "creator", kind = "verification" }: { status: GateStatus; name: string; portal?: Portal; kind?: "verification" | "membership" }) {
  const brand = portal === "brand";
  const membership = kind === "membership";
  const WELCOME_KEY = `bg_${portal}_welcome_seen`;
  const verificationPath = brand ? BRAND_VERIFICATION_PATH : VERIFICATION_PATH;
  const router = useRouter();
  // Agencies browse the Brand Portal at /agency/… — compare as Brand Portal routes.
  const rawPathname = usePathname();
  const onAgency = isAgencyPath(rawPathname);
  const pathname = toBrandPath(rawPathname);
  const [popup, setPopup] = useState<Popup>(null);
  const underReview = status === "pending";

  // Welcome once per browser session, only while documents are still to be sent.
  useEffect(() => {
    if (underReview || membership) return;
    try {
      if (sessionStorage.getItem(WELCOME_KEY)) return;
      sessionStorage.setItem(WELCOME_KEY, "1");
    } catch {
      /* storage blocked — greet on every load instead */
    }
    setPopup("welcome");
  }, [underReview, membership, WELCOME_KEY]);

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
      const target = toBrandPath(url.pathname);
      if (!target.startsWith(`/${portal}`) || (membership ? isGeneralPath(portal, target) : isGatePathAllowed(portal, target))) return;
      e.preventDefault();
      e.stopPropagation();
      setPopup("lock");
    }
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, [portal, membership]);

  function goToVerification() {
    setPopup(null);
    if (membership) {
      router.push(onAgency ? toAgencyPath(membershipPathFor(portal)) : membershipPathFor(portal));
      return;
    }
    if (!isGatePathAllowed(portal, pathname)) router.push(onAgency ? toAgencyPath(verificationPath) : verificationPath);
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
          <p>
            We&apos;re glad to have you. To keep brands and creators safe, every {brand ? "brand" : "creator"} is verified before getting started.
          </p>
          <p>
            You&apos;ll be able to access <b>all sections</b> once you submit your verification documents and our team approves your profile.
          </p>
          <ul className="vg-steps">
            <li>
              <span>1</span> Upload the {brand ? "business " : ""}documents listed for your country
            </li>
            <li>
              <span>2</span> {brand ? "Our team reviews them" : "Submit them for review"}
            </li>
            <li>
              <span>3</span> {brand ? "We unlock your panel as soon as you're approved" : "We review within 2 working days and unlock your panel"}
            </li>
          </ul>
          <div className="vg-popup-actions">
            <button type="button" className="btn btn-gold" onClick={goToVerification}>
              Submit documents <Icon name="arrowRight" size={15} />
            </button>
          </div>
        </div>
      </Modal>

      <Modal open={popup === "lock" && membership} onClose={() => setPopup(null)} title="Choose a membership plan">
        <div className="vg-popup">
          <span className="vg-popup-icon">
            <Icon name="loyalty" size={26} />
          </span>
          <h3>Pick a plan to unlock this section</h3>
          <p>
            {brand
              ? "Campaigns, creator discovery, collaborations, AI tools and more are part of our membership plans. Choose the one that suits your brand and everything opens right away."
              : "Finding collaborations, chats, agreements, deliverables, AI tools and more are part of our membership plans. Choose the one that suits you and everything opens right away."}
          </p>
          <p>{brand ? "Your profile, wallet, notifications, events and support stay open for you." : "Your profile, social accounts, wallet, notifications, events and support stay open for you."}</p>
          <div className="vg-popup-actions">
            <button type="button" className="btn btn-secondary" onClick={() => setPopup(null)}>
              Close
            </button>
            <button type="button" className="btn btn-gold" onClick={goToVerification}>
              View membership plans
            </button>
          </div>
        </div>
      </Modal>

      <Modal open={popup === "lock" && !membership} onClose={() => setPopup(null)} title={underReview ? "Your profile is under review" : "Complete your verification"}>
        <div className="vg-popup">
          <span className="vg-popup-icon">
            <Icon name={underReview ? "clock" : "lock"} size={26} />
          </span>
          {underReview ? (
            <>
              <h3>Your profile is under review</h3>
              <p>
                {brand
                  ? "Thank you for sending your business documents. The BrandGills team is reviewing them and usually gets back to you in under 24 hours."
                  : "Thank you for submitting your documents. The BrandGills team will review your profile within 2 working days and get back to you."}
              </p>
              <p>This section opens as soon as your profile is approved. You&apos;ll be notified right away.</p>
            </>
          ) : (
            <>
              <h3>This section is locked for now</h3>
              <p>
                {status === "rejected"
                  ? brand
                    ? "Our team needs a little more information before approving your brand. Please check the Verification section."
                    : "Your documents need a quick fix before we can approve your profile. Please update them and submit again."
                  : brand
                    ? "Upload your business documents to unlock every section. It only takes a couple of minutes."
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
