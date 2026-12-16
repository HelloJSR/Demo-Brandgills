import Link from "next/link";
import { BrandLogo } from "@/components/brand/BrandLogo";
import { Icon, type IconName } from "@/components/icons/Icon";
import { getLegalDoc, type LegalKey } from "@/lib/legal-docs";
import { legalSections, type LegalSection } from "@/lib/legal-additions";
import { LegalSide } from "./LegalSide";
import { LegalCopyLink, LegalProgress } from "./LegalBits";

const SITE = "https://brandgills.ai";

type KeyPoint = { icon: IconName; head: string; text: string; section: string };

/** "In short": the main points in plain words, each taken from the section it links to. */
const DOCS: Record<LegalKey, { title: [string, string]; sub: string; href: string; contactHead: string; keys: KeyPoint[] }> = {
  terms: {
    title: ["Terms of", "Service"],
    sub: "The rules for using BrandGills, whether you’re a creator or a brand.",
    href: "/terms",
    contactHead: "Questions about these terms?",
    keys: [
      { icon: "agreement", head: "Agreements are binding", text: "Deliverables, dates and fee are agreed on BrandGills. Changes need both sides.", section: "campaigns, applications" },
      { icon: "wallet", head: "Payment is held safely", text: "The brand’s payment is held until the content is approved, then released to the creator.", section: "payments and secured" },
      { icon: "flag", head: "Fair disputes", text: "Either side can open a dispute. We review the agreement, chat and content.", section: "approvals, revisions" },
      { icon: "building", head: "Keep it on BrandGills", text: "A collaboration that started here is paid here, not outside the Platform.", section: "payments and secured" },
    ],
  },
  privacy: {
    title: ["Privacy", "Policy"],
    sub: "What we collect, why we collect it and the choices you have.",
    href: "/privacy",
    contactHead: "Questions about this policy?",
    keys: [
      { icon: "shield", head: "We never sell your data", text: "Your details are shared only to run the Platform, never sold.", section: "who we share" },
      { icon: "lock", head: "No social media passwords", text: "Connected accounts share public stats. We never see your password.", section: "what we collect" },
      { icon: "link", head: "Disconnect any time", text: "Remove a connected account from Social Accounts whenever you like.", section: "disconnecting" },
      { icon: "trash", head: "Delete everything", text: "Ask by email and we delete your data within 30 days.", section: "disconnecting" },
    ],
  },
};

const findSection = (sections: LegalSection[], start: string) => sections.find((s) => s.title.toLowerCase().startsWith(start));

/** /terms and /privacy: the text from brandgills.ai (WordPress), in the website's legal-page look. */
export async function LegalPage({ docKey }: { docKey: LegalKey }) {
  const meta = DOCS[docKey];
  const doc = await getLegalDoc(docKey);
  const all = doc ? legalSections(doc.html) : [];
  const sections = all.filter((s) => s.num);
  const contact = all.find((s) => !s.num && /^contact/i.test(s.title));
  const minutes = doc ? Math.max(1, Math.round(doc.html.replace(/<[^>]+>/g, " ").split(/\s+/).filter(Boolean).length / 200)) : 0;
  const articleId = `lgp-${docKey}`;
  // The text is from our own site, already reduced to plain headings, lists and links (lib/legal-docs.ts).
  const contactDetails = contact?.html.match(/<dl>[\s\S]*<\/dl>/)?.[0];

  return (
    <div className="lgp">
      <header className="lgp-top">
        <div className="lgp-in lgp-top-in">
          <Link href="/login" className="lgp-logo" aria-label="BrandGills home">
            <BrandLogo />
          </Link>
          <nav className="lgp-site">
            <a href={SITE}>brandgills.ai</a>
            <a href="mailto:info@brandgills.ai">Contact</a>
          </nav>
          <span className="lgp-spacer" />
          <Link href="/register" className="lgp-btn">
            Request an Account
          </Link>
          <Link href="/login" className="lgp-btn primary">
            Sign in
          </Link>
        </div>
        <LegalProgress />
      </header>

      <section className="lgp-hero">
        <div className="lgp-in lgp-hero-in">
          <span className="lgp-tag">Legal</span>
          <h1>
            {meta.title[0]} <em>{meta.title[1]}</em>
          </h1>
          <p className="lgp-sub">{meta.sub}</p>
          <div className="lgp-meta">
            {doc?.updated && (
              <span>
                <Icon name="calendar" size={14} /> Updated <b>{doc.updated}</b>
              </span>
            )}
            {minutes > 0 && (
              <span>
                <Icon name="clock" size={14} /> <b>{minutes} min</b> read
              </span>
            )}
            <span>
              <Icon name="building" size={14} /> BRANDGILLS VENTURES FZE · Ajman Free Zone, UAE
            </span>
          </div>
          <nav className="lgp-tabs" aria-label="Legal documents">
            {(Object.keys(DOCS) as LegalKey[]).map((k) => (
              <Link key={k} href={DOCS[k].href} className={k === docKey ? "on" : undefined} aria-current={k === docKey ? "page" : undefined}>
                {DOCS[k].title.join(" ")}
              </Link>
            ))}
            <a href={`${SITE}/refund-policy/`} className="ext">
              Refund Policy
            </a>
          </nav>
        </div>
      </section>

      <main className="lgp-in lgp-main">
        {doc && sections.length > 0 ? (
          <>
            <div className="lgp-keys-head">
              <span className="lgp-eyebrow">In short</span>
              <span>The main points in plain words. The full text below is what applies.</span>
            </div>
            <div className="lgp-keys">
              {meta.keys.map((k) => (
                <a key={k.head} className="lgp-key" href={`#${findSection(sections, k.section)?.id ?? articleId}`}>
                  <span className="lgp-key-ic">
                    <Icon name={k.icon} size={18} />
                  </span>
                  <b>{k.head}</b>
                  <span>{k.text}</span>
                </a>
              ))}
            </div>

            <div className="lgp-layout">
              <LegalSide
                articleId={articleId}
                items={[...sections, ...(contact ? [{ ...contact, num: null }] : [])].map(({ id, num, title }) => ({ id, num, title }))}
              />
              <article className="lgp-article" id={articleId}>
                {sections.map((s) => (
                  <section key={s.id} id={s.id} className="lgp-sec">
                    <LegalCopyLink id={s.id} />
                    <div className="lgp-sec-body" dangerouslySetInnerHTML={{ __html: s.html }} />
                  </section>
                ))}
                {contact && (
                  <section id={contact.id} className="lgp-contact">
                    <div>
                      <span className="lgp-eyebrow">Contact us</span>
                      <h2>{meta.contactHead}</h2>
                      <p>We’re happy to help. Write to us and we’ll get back to you.</p>
                    </div>
                    <a className="lgp-btn primary" href="mailto:info@brandgills.ai">
                      <Icon name="mail" size={15} /> Email info@brandgills.ai
                    </a>
                    {contactDetails && <div className="lgp-contact-details" dangerouslySetInnerHTML={{ __html: contactDetails }} />}
                  </section>
                )}
              </article>
            </div>
          </>
        ) : (
          <div className="lgp-missing">
            The {meta.title.join(" ")} couldn&apos;t be loaded just now. Read it on{" "}
            <a href={doc?.url ?? `${SITE}/${docKey === "terms" ? "terms-of-service" : "privacy-policy"}/`}>brandgills.ai</a>, or try again in a minute.
          </div>
        )}
      </main>

      <footer className="lgp-foot">
        <div className="lgp-in lgp-foot-in">
          <span>
            © 2026 BRANDGILLS VENTURES FZE · Ajman Free Zone, UAE · <a href="mailto:info@brandgills.ai">info@brandgills.ai</a>
          </span>
          <nav>
            <Link href="/terms">Terms of Service</Link>
            <Link href="/privacy">Privacy Policy</Link>
            <a href={`${SITE}/refund-policy/`}>Refund Policy</a>
          </nav>
        </div>
      </footer>
    </div>
  );
}
