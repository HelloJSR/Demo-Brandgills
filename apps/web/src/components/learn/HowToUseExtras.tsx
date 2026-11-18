import Link from "next/link";
import { Icon, type IconName } from "@/components/icons/Icon";
import { PlainTextBody } from "@/components/public/PublicShell";

// "How to Use" (was Learn): quick links under the page header, then Getting
// Started steps for this portal, FAQs (Admin → Website Content → FAQs) and
// a way to reach support. The video tutorials sit in between.

export type HowToUsePanel = "creator" | "brand" | "sales";
export interface HowToUseFaq {
  id: string;
  title: string;
  body: string;
}


const STEPS: Record<HowToUsePanel, { title: string; text: string; path: string; icon: IconName }[]> = {
  creator: [
    { title: "Complete your profile", text: "Add your photo, niche, rates and location so brands can find you.", path: "/profile/edit", icon: "pen" },
    { title: "Connect your social accounts", text: "Link Instagram, YouTube and more to show your real reach.", path: "/social", icon: "social" },
    { title: "Find collaborations", text: "Browse campaigns, apply, and chat with brands about the deal.", path: "/campaigns", icon: "campaigns" },
    { title: "Deliver and get paid", text: "Sign the agreement, submit your content and track your earnings.", path: "/earnings", icon: "coin" },
  ],
  brand: [
    { title: "Complete your brand profile", text: "Add your logo, industry and location so creators trust your brand.", path: "/profile", icon: "building" },
    { title: "Create a campaign", text: "Write the brief, set the budget and choose the deliverables.", path: "/campaigns", icon: "campaigns" },
    { title: "Find the right creators", text: "Filter by niche, location and audience, then invite or review applications.", path: "/discovery", icon: "discovery" },
    { title: "Manage deals and payments", text: "Agree the deal in chat, sign the agreement and pay securely.", path: "/collaborations", icon: "collab" },
  ],
  sales: [
    { title: "Complete your profile", text: "Add your number, address and photo so BrandGills and your team can reach you.", path: "/profile", icon: "creators" },
    { title: "Share your referral link", text: "Send your link or QR code — everyone who signs up with it is yours.", path: "/referral", icon: "qr" },
    { title: "Track leads and clients", text: "Save leads, update their status, and watch them turn into clients.", path: "/leads", icon: "flag" },
    { title: "Earn and withdraw", text: "Follow your commissions and request a payout once they're approved.", path: "/payouts", icon: "wallet" },
  ],
};

/** The four quick links under the header. */
export function HowToUseLinks({ base }: { base: string }) {
  const links: { href: string; label: string; text: string; icon: IconName }[] = [
    { href: "#htu-videos", label: "Video Tutorials", text: "Short videos, step by step", icon: "video" },
    { href: "#htu-start", label: "Getting Started", text: "Your first steps here", icon: "flag" },
    { href: "#htu-faq", label: "FAQs", text: "Answers to common questions", icon: "info" },
    { href: `${base}/support`, label: "Contact Support", text: "Talk to the BrandGills team", icon: "chat" },
  ];
  return (
    <nav className="htu-links" aria-label="How to Use">
      {links.map((l) =>
        l.href.startsWith("#") ? (
          <a key={l.label} href={l.href} className="htu-link">
            <span className="htu-ic">
              <Icon name={l.icon} size={18} />
            </span>
            <span>
              <b>{l.label}</b>
              <small>{l.text}</small>
            </span>
          </a>
        ) : (
          <Link key={l.label} href={l.href} className="htu-link">
            <span className="htu-ic">
              <Icon name={l.icon} size={18} />
            </span>
            <span>
              <b>{l.label}</b>
              <small>{l.text}</small>
            </span>
          </Link>
        ),
      )}
    </nav>
  );
}

/** Getting Started, FAQs and Contact Support, below the videos. */
export function HowToUseSections({ base, panel, faqs }: { base: string; panel: HowToUsePanel; faqs: HowToUseFaq[] }) {
  return (
    <>
      <section className="htu-sec" id="htu-start">
        <div className="htu-head">
          <h3>Getting Started</h3>
          <span>Four steps to get going</span>
        </div>
        <ol className="htu-steps">
          {STEPS[panel].map((s, i) => (
            <li key={s.title}>
              <Link href={`${base}${s.path}`} className="htu-step">
                <span className="htu-no">{i + 1}</span>
                <span className="htu-ic">
                  <Icon name={s.icon} size={16} />
                </span>
                <span className="htu-step-t">
                  <b>{s.title}</b>
                  <small>{s.text}</small>
                </span>
                <Icon name="arrowRight" size={14} />
              </Link>
            </li>
          ))}
        </ol>
      </section>

      <section className="htu-sec" id="htu-faq">
        <div className="htu-head">
          <h3>FAQs</h3>
          <span>Quick answers to common questions</span>
        </div>
        {faqs.length === 0 ? (
          <p className="htu-muted">No FAQs yet. Ask the support team anything — they reply quickly.</p>
        ) : (
          <div className="htu-faqs">
            {faqs.map((f) => (
              <details key={f.id} className="htu-faq">
                <summary>
                  {f.title}
                  <Icon name="chevronDown" size={14} />
                </summary>
                <div className="htu-faq-a">
                  <PlainTextBody text={f.body} />
                </div>
              </details>
            ))}
          </div>
        )}
      </section>

      <section className="htu-sec htu-support" id="htu-support">
        <span className="htu-ic lg">
          <Icon name="chat" size={20} />
        </span>
        <div>
          <h3>Contact Support</h3>
          <p>Still stuck? Send the BrandGills team a message and we&apos;ll help you out.</p>
        </div>
        <Link href={`${base}/support`} className="btn btn-gold">
          <Icon name="chat" size={14} /> Contact support
        </Link>
      </section>
    </>
  );
}
