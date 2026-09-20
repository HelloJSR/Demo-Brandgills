import { getCurrentProfile } from "@/lib/auth/require-role";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui/PageHeader";
import { Icon } from "@/components/icons/Icon";
import { WhatsAppMarketingPanel } from "@/components/marketing/WhatsAppMarketingPanel";
import { EmailMarketingPanel } from "@/components/marketing/EmailMarketingPanel";

export default async function BrandMarketingPage() {
  const profile = await getCurrentProfile();
  const supabase = await createClient();
  const { count } = await supabase.from("creator_unlocks").select("creator_id", { count: "exact", head: true }).eq("brand_id", profile.id);
  const networkCount = count ?? 0;

  return (
    <div>
      <PageHeader
        title="Marketing Automation Suite"
        sub="Email, WhatsApp and SMS campaigns with audience segments and delivery reports."
      />

      <div className="marketing-section" id="marketing-whatsapp">
        <div className="card mb-16">
          <div className="card-header">
            <h3>WhatsApp Marketing</h3>
            <span className="badge badge-neutral">
              <Icon name="warning" size={11} /> Not Connected
            </span>
          </div>
          <p className="text-sm text-muted mb-16">
            Connect your WhatsApp Business number to send the broadcasts, templates and automatic notifications set up below.
          </p>
          <button type="button" className="btn btn-gold" disabled title="Coming soon — waiting on the WhatsApp Business API">
            <Icon name="link" size={14} /> Connect WhatsApp Business
          </button>
        </div>

        <WhatsAppMarketingPanel networkCount={networkCount} />
      </div>

      <div className="marketing-section mt-16" id="marketing-email">
        <div className="card mb-16">
          <div className="card-header">
            <h3>Email Marketing</h3>
            <span className="badge badge-neutral">
              <Icon name="warning" size={11} /> Not Connected
            </span>
          </div>
          <p className="text-sm text-muted mb-16">
            Connect an email provider to send the broadcasts, templates and automatic notifications set up below.
          </p>
          <button type="button" className="btn btn-gold" disabled title="Coming soon — waiting on an email provider">
            <Icon name="link" size={14} /> Connect Email Provider
          </button>
        </div>

        <EmailMarketingPanel networkCount={networkCount} />
      </div>
    </div>
  );
}
