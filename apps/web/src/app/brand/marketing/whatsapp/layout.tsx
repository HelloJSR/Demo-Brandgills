import type { ReactNode } from "react";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { getWaAccount, waMissingMigration } from "@/lib/whatsapp/data";
import { whatsappConnected } from "@/lib/whatsapp/provider";
import Link from "next/link";
import { isAgencyPortal } from "@/lib/portal";
import { toAgencyPath } from "@/lib/portal-path";
import { Icon } from "@/components/icons/Icon";
import { EmptyState } from "@/components/ui/EmptyState";
import { WaSideNav } from "@/components/whatsapp/WaSideNav";
import { WaActivate } from "@/components/whatsapp/WaActivate";
import "../../../whatsapp-suite.css";

// WhatsApp Campaign Suite. BrandGills is the Meta-verified WhatsApp provider:
// a brand switches WhatsApp on here and sends through BrandGills' line,
// with no Meta business account or API setup of its own. Access is decided by
// the Marketing section this sits under (../layout.tsx).
export default function Layout({ children }: { children: ReactNode }) {
  return <Frame>{children}</Frame>;
}

async function Frame({ children }: { children: ReactNode }) {
  const profile = await getCurrentProfile();
  const missing = await waMissingMigration();
  if (missing) {
    return (
      <EmptyState
        icon="chatDouble"
        title="WhatsApp Campaigns is almost ready"
        desc={
          process.env.NODE_ENV === "production"
            ? "We are finishing the setup of this section. Please check back shortly."
            : `The database update for this section has not been applied yet. Run migration ${missing === "0065" ? "0065_whatsapp_suite.sql and then 0066_whatsapp_suite_pro.sql" : "0066_whatsapp_suite_pro.sql"} in Supabase, then reload this page.`
        }
      />
    );
  }
  const account = await getWaAccount(profile.id);
  const agency = await isAgencyPortal();
  const href = (p: string) => (agency ? toAgencyPath(p) : p);
  const live = whatsappConnected();
  const brandName = profile.business_name || profile.full_name || "";

  // Not switched on yet: the menu is there already, and every section asks to switch WhatsApp on first.
  if (!account) {
    return (
      <div className="wa">
        <div className="wa-shell">
          <WaSideNav agency={agency} />
          <div className="wa-main">
            <WaActivate defaultName={brandName} live={live} />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="wa">
      <header className="wa-head">
        <span className="wa-head-ic">
          <Icon name="chatDouble" size={20} />
        </span>
        <div className="wa-head-txt">
          <b>WhatsApp Campaign</b>
          <small className={`wa-head-status ${account.status === "paused" ? "paused" : live ? "live" : "test"}`}>
            <i aria-hidden /> {account.status === "paused" ? "Paused" : live ? "Connected" : "Test mode"} <span>— sending as</span> <em>{account.display_name}</em>
          </small>
        </div>
        <div className="wa-head-actions">
          <Link href={href("/brand/marketing/whatsapp/campaigns?summary=1")} className="btn btn-secondary">
            Campaign Summary
          </Link>
          <Link href={href("/brand/marketing/whatsapp/inbox")} className="btn btn-secondary">
            Open Chat Inbox <Icon name="arrowRight" size={13} />
          </Link>
        </div>
      </header>
      <div className="wa-shell">
        <WaSideNav agency={agency} />
        <div className="wa-main">
          {!live && (
            <p className="wa-banner">
              <Icon name="info" size={14} />
              <span>
                <b>Test mode.</b> BrandGills&apos; WhatsApp line isn&apos;t connected on this server yet. You can set everything up now: messages are saved as queued and go out once the line is connected.
              </span>
            </p>
          )}
          {children}
        </div>
      </div>
    </div>
  );
}
