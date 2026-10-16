import type { ReactNode } from "react";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { getWaAccount, waMissingMigration } from "@/lib/whatsapp/data";
import { whatsappConnected } from "@/lib/whatsapp/provider";
import { Icon } from "@/components/icons/Icon";
import { EmptyState } from "@/components/ui/EmptyState";
import { WaTabs } from "@/components/whatsapp/WaTabs";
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
  const live = whatsappConnected();
  const brandName = profile.business_name || profile.full_name || "";

  if (!account) return <WaActivate defaultName={brandName} live={live} />;

  return (
    <div className="wa">
      <header className="wa-head">
        <span className="wa-head-ic">
          <Icon name="chatDouble" size={20} />
        </span>
        <div className="wa-head-txt">
          <b>WhatsApp Campaigns</b>
          <small>
            Sending as <em>{account.display_name}</em> through BrandGills&apos; {live ? "verified " : ""}WhatsApp line
          </small>
        </div>
        <div className="wa-head-chips">
          <span className="wa-chip verified">
            <Icon name="shield" size={12} /> {live ? "Meta-verified via BrandGills" : "No Meta setup needed"}
          </span>
          {account.status === "paused" ? (
            <span className="wa-chip warn">
              <Icon name="pause" size={11} /> Paused
            </span>
          ) : live ? (
            <span className="wa-chip live">
              <i /> Live
            </span>
          ) : (
            <span className="wa-chip test">
              <Icon name="info" size={12} /> Test mode
            </span>
          )}
        </div>
      </header>
      <WaTabs />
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
  );
}
