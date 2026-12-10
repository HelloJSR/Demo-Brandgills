import "../../../../whatsapp-suite.css";
import Link from "next/link";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { isAgencyPortal } from "@/lib/portal";
import { toAgencyPath } from "@/lib/portal-path";
import { AI_MARKETING_LIVE } from "@/lib/ai-marketing";
import { getWaContactSends, getWaContacts, waMissingMigration } from "@/lib/whatsapp/data";
import { Icon } from "@/components/icons/Icon";
import { WaContacts } from "@/components/whatsapp/WaContacts";

// Brand → AI Content Studio → Messaging → Contacts: everyone WhatsApp messages can go to
// (added by hand, imported, from Captive Portal…), with tags, filters and Add. The same
// list as WhatsApp Marketing → Contacts.
export default async function StudioContactsPage() {
  const [profile, agency, missing] = await Promise.all([getCurrentProfile(), isAgencyPortal(), waMissingMigration()]);
  const back = agency ? toAgencyPath("/brand/ai-studio/messaging") : "/brand/ai-studio/messaging";
  const inbox = AI_MARKETING_LIVE ? (agency ? toAgencyPath("/brand/marketing/whatsapp/inbox") : "/brand/marketing/whatsapp/inbox") : null;
  return (
    <div className="st-sub">
      <Link href={back} className="st-sub-back">
        <Icon name="chevronLeft" size={15} />
        Messaging
      </Link>
      {missing ? (
        <div className="ccal-card">
          <div className="ccal-empty">
            <b>Contacts are almost ready</b>
            WhatsApp needs its database update first (migration {missing}).
          </div>
        </div>
      ) : (
        <ContactsList brandId={profile.id} inbox={inbox} />
      )}
    </div>
  );
}

async function ContactsList({ brandId, inbox }: { brandId: string; inbox: string | null }) {
  const [contacts, sends] = await Promise.all([getWaContacts(brandId), getWaContactSends(brandId)]);
  return <WaContacts contacts={contacts} sends={sends} inboxHref={inbox} />;
}
