import "../../../../whatsapp-suite.css";
import "../../../../email-suite.css";
import Link from "next/link";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { isAgencyPortal } from "@/lib/portal";
import { toAgencyPath } from "@/lib/portal-path";
import { emailMissingMigration, getEmailContacts } from "@/lib/email-suite/data";
import { Icon } from "@/components/icons/Icon";
import { EmailAudience } from "@/components/email/EmailAudience";

// Brand → AI Content Studio → Emails → Customers: everyone emails can go to (added by
// hand, imported, your creators, Captive Portal…), with tags, filters and Add. The same
// list as Email Marketing → Audience.
export default async function StudioCustomersPage() {
  const [profile, agency, missing] = await Promise.all([getCurrentProfile(), isAgencyPortal(), emailMissingMigration()]);
  const back = agency ? toAgencyPath("/brand/ai-studio/emails") : "/brand/ai-studio/emails";
  return (
    <div className="st-sub">
      <Link href={back} className="st-sub-back">
        <Icon name="chevronLeft" size={15} />
        Emails
      </Link>
      {missing ? (
        <div className="ccal-card">
          <div className="ccal-empty">
            <b>Customers are almost ready</b>
            Email Marketing needs its database update first (migration 0068).
          </div>
        </div>
      ) : (
        <EmailAudience contacts={await getEmailContacts(profile.id)} />
      )}
    </div>
  );
}
