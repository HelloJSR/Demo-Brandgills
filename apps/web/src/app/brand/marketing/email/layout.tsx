import type { ReactNode } from "react";
import Link from "next/link";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { emailMissingMigration, getEmailSettings } from "@/lib/email-suite/data";
import { isMarketingEmailLive } from "@/lib/email-suite/dispatch";
import { isAgencyPortal } from "@/lib/portal";
import { toAgencyPath } from "@/lib/portal-path";
import { Icon } from "@/components/icons/Icon";
import { EmptyState } from "@/components/ui/EmptyState";
import { EmailSideNav } from "@/components/email/EmailSideNav";
import "../../../whatsapp-suite.css";
import "../../../email-suite.css";

// Email Marketing: a brand's own audience, templates, campaigns and automations,
// sent through BrandGills' one email connection. Access is decided by the
// Marketing section this sits under (../layout.tsx).
export default function Layout({ children }: { children: ReactNode }) {
  return <Frame>{children}</Frame>;
}

async function Frame({ children }: { children: ReactNode }) {
  const profile = await getCurrentProfile();
  if (await emailMissingMigration()) {
    return (
      <EmptyState
        icon="mail"
        title="Email Marketing is almost ready"
        desc={
          process.env.NODE_ENV === "production"
            ? "We are finishing the setup of this section. Please check back shortly."
            : "The database update for this section has not been applied yet. Run migration 0068_email_suite.sql in Supabase, then reload this page."
        }
      />
    );
  }
  const [settings, agency] = await Promise.all([getEmailSettings(profile.id), isAgencyPortal()]);
  const href = (p: string) => (agency ? toAgencyPath(p) : p);
  const live = isMarketingEmailLive();
  const brandName = profile.business_name || profile.full_name || "Your brand";
  const senderName = settings?.sender_name || brandName;
  const paused = !!settings?.paused;

  return (
    <div className="wa em">
      <header className="wa-head">
        <span className="wa-head-ic">
          <Icon name="mail" size={20} />
        </span>
        <div className="wa-head-txt">
          <b>Email Marketing</b>
          <small className={`wa-head-status ${paused ? "paused" : live ? "live" : "test"}`}>
            <i aria-hidden /> {paused ? "Paused" : live ? "Connected" : "Test mode"} <span>— sending as</span> <em>{senderName}</em>
          </small>
        </div>
        <div className="wa-head-actions">
          <Link href={href("/brand/marketing/email/campaigns")} className="btn btn-secondary">
            Campaign Summary
          </Link>
          <Link href={href("/brand/marketing/email/campaigns/new")} className="btn btn-secondary">
            New Campaign <Icon name="arrowRight" size={13} />
          </Link>
        </div>
      </header>
      <div className="wa-shell">
        <EmailSideNav agency={agency} />
        <div className="wa-main">
          {!live && (
            <p className="wa-banner">
              <Icon name="info" size={14} />
              <span>
                <b>Test mode.</b> BrandGills&apos; email provider isn&apos;t connected on this server yet. You can set everything up now: emails are saved as queued and go out once it is connected.
              </span>
            </p>
          )}
          {children}
        </div>
      </div>
    </div>
  );
}
